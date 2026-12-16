"""Property roster, service deadlines and housekeeping dispatch."""

import os
from datetime import datetime, timedelta

from sqlalchemy import DateTime, ForeignKey, select, text
from sqlalchemy.orm import Mapped, mapped_column

from . import db


class Duty(db.Base):
    __tablename__ = "duty"
    cleaner: Mapped[int] = mapped_column(ForeignKey("cleaners.id"), primary_key=True)
    status: Mapped[str] = mapped_column(default="On duty")
    floor: Mapped[int] = mapped_column(default=1)


class Ticket(db.Base):
    __tablename__ = "service_tickets"
    task: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    opened: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    due: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    offered: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Legacy non-null column retained for existing hotel schemas.
    acknowledged: Mapped[bool] = mapped_column(default=False)


class Handoff(db.Base):
    __tablename__ = "dispatch_history"
    id: Mapped[int] = mapped_column(primary_key=True)
    task: Mapped[int] = mapped_column(ForeignKey("tasks.id"), index=True)
    previous: Mapped[int | None]
    owner: Mapped[int | None]
    reason: Mapped[str]
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=db.now)


def cleaning(kind, description):
    return kind == "turnover" or description.casefold() == "clean my room"


def minutes(kind, description):
    return 30 if cleaning(kind, description) else 5


def ticket(s, task):
    return ensure_ticket(s, task, s.get(Ticket, task.id))


def ensure_ticket(s, task, clock):
    if clock is None:
        now = db.now()
        if cleaning(task.kind, task.description):
            target = int(os.getenv("TURNOVER_TARGET_MINUTES", "90"))
        else:
            target = int(os.getenv("GUEST_TARGET_MINUTES", "15"))
        clock = Ticket(
            task=task.id, opened=now, due=now + timedelta(minutes=target), offered=now
        )
        s.add(clock)
    return clock


def move(s, task, owner, reason, clock=None):
    clock = clock or ticket(s, task)
    previous = task.cleaner
    s.add(Handoff(task=task.id, previous=previous, owner=owner, reason=reason))
    task.cleaner = owner
    clock.offered = db.now()
    if task.origin is None:
        task.origin = db.TaskOrigin()
    task.origin.assignment = (
        "reassigned"
        if previous
        else ("manual" if reason == "Staff reassignment" else "auto")
    )
    if owner:
        db.guest_update(s, task.source, "Assigned")


INACTIVE_REASONS = ("Inactive", "Response overdue")


def assignment_state(s, tasks):
    """Read staff and missed starts once per batch, then track changes in memory."""
    roster = {
        d.cleaner: d.floor
        for d in s.scalars(select(Duty).where(Duty.status == "On duty"))
    }
    workload = {owner: 0 for owner in roster}
    missed = {}
    for key, previous in s.execute(
        select(Handoff.task, Handoff.previous)
        .join(db.Task, db.Task.id == Handoff.task)
        .where(db.Task.closed.is_(None), Handoff.reason.in_(INACTIVE_REASONS))
    ):
        missed.setdefault(key, set()).add(previous)
    for task in tasks:
        if task.cleaner in roster:
            workload[task.cleaner] += minutes(task.kind, task.description)
    return roster, workload, missed


def estimates(task, roster, workload, missed):
    effort = minutes(task.kind, task.description)
    return {
        i: workload[i] + effort + 2 * abs(floor - task.room // 100)
        for i, floor in roster.items()
        if i != task.cleaner and i not in missed.get(task.id, ())
    }


def assign_pending(s, pending):
    active = s.scalars(
        select(db.Task).where(db.Task.closed.is_(None), db.Task.cleaner.is_not(None))
    )
    roster, workload, missed = assignment_state(s, active)
    clocks = {
        c.task: c
        for c in s.scalars(
            select(Ticket).where(Ticket.task.in_([t.id for t in pending]))
        )
    }
    for task in pending:
        clock = ensure_ticket(s, task, clocks.get(task.id))
        candidates = estimates(task, roster, workload, missed)
        owner = min(candidates, key=lambda i: (candidates[i], i), default=None)
        if owner is not None:
            move(s, task, owner, "Assigned", clock)
            workload[owner] += minutes(task.kind, task.description)


def inactive_staff(s, active, now):
    """Allow time to start the oldest pending job after finishing other work."""
    window = int(os.getenv("INACTIVE_MINUTES", os.getenv("ACK_MINUTES", "5")))
    cutoff = now - timedelta(minutes=window)
    busy = {task.cleaner for task, _, started in active if started}
    waiting = {
        task.cleaner
        for task, clock, started in active
        if task.cleaner and not started and clock and clock.offered <= cutoff
    }
    idle = waiting - busy
    if not idle:
        return set()
    recent = s.scalars(
        select(db.Task.cleaner)
        .join(db.JobCompletion, db.JobCompletion.task == db.Task.id)
        .where(db.Task.cleaner.in_(idle), db.Task.closed > cutoff)
    )
    return idle - set(recent)


def dispatch(s):
    # Lock rooms first, as the existing staff and booking routes do.
    rooms = list(
        s.scalars(
            select(db.Room)
            .where(
                db.Room.number.in_(select(db.Task.room).where(db.Task.closed.is_(None)))
            )
            .order_by(db.Room.number)
            .with_for_update(skip_locked=True)
        )
    )
    s.execute(text("select pg_advisory_xact_lock(11283)"))
    locked = {room.number: room for room in rooms}
    active = s.execute(
        select(db.Task, Ticket, db.WorkStarted.at)
        .outerjoin(Ticket, Ticket.task == db.Task.id)
        .outerjoin(db.WorkStarted, db.WorkStarted.task == db.Task.id)
        .outerjoin(db.CleaningPriority, db.CleaningPriority.task == db.Task.id)
        .where(db.Task.closed.is_(None))
        .order_by(db.CleaningPriority.task.is_(None), Ticket.due, db.Task.id)
    ).all()
    roster, workload, missed = assignment_state(s, (row[0] for row in active))
    now = db.now()
    inactive = inactive_staff(s, active, now)
    available = {key: floor for key, floor in roster.items() if key not in inactive}
    # Project each queue in priority order. Later tasks cannot delay earlier ones.
    ahead = dict.fromkeys(roster, 0)
    for task, _, started in active:
        if started and task.cleaner in roster:
            effort = minutes(task.kind, task.description)
            elapsed = max(0, int((now - started).total_seconds() / 60))
            remaining = max(1, effort - elapsed)
            ahead[task.cleaner] += remaining
            workload[task.cleaner] += remaining - effort

    for task, clock, started in active:
        if started:
            continue
        owner = task.cleaner
        effort = minutes(task.kind, task.description)
        if task.room not in locked:
            if owner in roster:
                ahead[owner] += effort
            continue
        clock = ensure_ticket(s, task, clock)
        candidates = estimates(task, available, workload, missed)
        replacement = min(candidates, key=lambda i: (candidates[i], i), default=None)
        if owner in available:
            current = ahead[owner] + effort + 2 * abs(roster[owner] - task.room // 100)
            if (
                now + timedelta(minutes=current) <= clock.due
                or replacement is None
                or candidates[replacement] >= current
            ):
                ahead[owner] += effort
                continue
            reason = "Deadline at risk"
        elif owner in roster:
            reason = "Inactive"
        else:
            reason = "Shift coverage"
        if owner in roster:
            workload[owner] -= effort
        if replacement != owner:
            move(s, task, replacement, reason, clock)
            locked[task.room].version += 1
            if replacement:
                workload[replacement] += effort
                ahead[replacement] += effort


def expand(s):
    if s.scalar(select(Duty.cleaner).limit(1)):
        return
    small = os.getenv("BUTLER_DEMO_SIZE") == "10"
    first = [
        "Asha",
        "Luis",
        "Priya",
        "Jules",
        "Ravi",
        "Ana",
        "Iris",
        "Ken",
        "Zara",
        "Leo",
    ]
    surnames = ["Shah", "Reed", "Roy", "Chen"]
    for i in range(1, 5 if small else 41):
        if not s.get(db.Cleaner, i):
            s.add(
                db.Cleaner(
                    id=i, name=f"{first[(i - 5) % 10]} {surnames[(i - 5) // 10]}"
                )
            )
            s.add(db.Workspace(role="cleaner", cleaner=i))
            s.flush()
        s.add(
            Duty(
                cleaner=i,
                floor=(i - 1) % 10 + 1,
                status="On duty"
                if small or i <= 30
                else "On break"
                if i <= 34
                else "Off duty",
            )
        )
    if not small:
        for floor in range(1, 11):
            for index in range(1, 51):
                number = floor * 100 + index
                if floor == 1 and index <= 10:
                    continue
                state = (
                    "dirty"
                    if index == 11
                    else "ready"
                    if index % 4 == 0
                    else "occupied"
                )
                s.add(
                    db.Room(
                        number=number,
                        status=state,
                        category="Classic Queen",
                        stay=db.uid() if state == "occupied" else None,
                        arrival=db.now().date() if index == 11 else None,
                    )
                )
                if state == "dirty":
                    s.flush()
                    s.add(
                        db.Task(room=number, kind="turnover", description="Clean room")
                    )
    s.flush()
    for task in s.scalars(select(db.Task).where(db.Task.closed.is_(None))):
        ticket(s, task)


class LastSweep(db.Base):
    __tablename__ = "dispatch_schedule"
    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


def tick_if_due():
    from sqlalchemy.orm import Session

    with Session(db.hotel()) as s, s.begin():
        sweep_if_due(s)


def sweep_if_due(s):
    if not s.scalar(text("select pg_try_advisory_xact_lock(11284)")):
        return
    stamp = s.get(LastSweep, 1)
    current = db.now()
    if stamp and current - stamp.at < timedelta(seconds=45):
        return
    dispatch(s)
    if stamp:
        stamp.at = current
    else:
        s.add(LastSweep(id=1, at=current))
