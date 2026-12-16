"""Shared hotel demo. Only explicitly tagged jobs belong to the simulator."""

import os
from datetime import datetime, timedelta

from sqlalchemy import DateTime, ForeignKey, delete, select, text
from sqlalchemy.orm import Mapped, Session, mapped_column

from . import db, dispatch


class Simulation(db.Base):
    __tablename__ = "demo_simulation"
    id: Mapped[int] = mapped_column(primary_key=True)
    paused: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    checked: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    next_request: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    serial: Mapped[int] = mapped_column(default=0)


class Sample(db.Base):
    __tablename__ = "demo_jobs"
    task: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    delay: Mapped[bool] = mapped_column(default=False)


def enabled():
    return (
        os.getenv("BUTLER_DEMO_SIZE") != "10"
        and os.getenv("BUTLER_SIMULATION", "1") == "1"
    )


def claim(s, task):
    # Caller holds the room row lock. Once claimed, even a reset cannot touch it.
    sample = s.get(Sample, task.id)
    if sample:
        s.delete(sample)


def spawn(s, state, now):
    state.serial += 1
    serial = state.serial
    turnover = serial % 4 == 1
    candidates = select(db.Room).where(
        db.Room.status == ("ready" if turnover else "occupied"),
        db.Room.changed.is_(None),
        db.Room.number.not_in(select(db.Task.room).where(db.Task.closed.is_(None))),
        db.Room.number.not_in(
            select(db.Request.room).where(
                db.Request.status.in_(["waiting", "review", "processing"])
            )
        ),
    )
    if turnover:
        candidates = candidates.where(
            (db.Room.arrival.is_(None)) | (db.Room.arrival < now.date())
        )
    room = s.scalar(
        candidates.order_by((db.Room.number + serial * 137) % 1103)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if not room:
        return
    if turnover:
        room.status = "dirty"
        task = db.Task(room=room.number, kind="turnover", description="Clean room")
    else:
        item = ["Extra pillows", "Extra towels", "Water bottle"][serial % 3]
        request = db.Request(
            id=db.uid(), room=room.number, stay=room.stay, message=item, status="done"
        )
        s.add(request)
        s.flush()
        task = db.Task(
            room=room.number, kind="guest", description=item, source=request.id
        )
    room.version += 1
    s.add(task)
    s.flush()
    s.add(Sample(task=task.id, delay=serial % 12 == 0))
    dispatch.assign_pending(s, [task])


def prune(s):
    # Remove only retired simulator-owned records. Manual work and its history remain.
    rows = s.execute(
        select(db.Task.id, db.Task.source)
        .join(Sample)
        .where(db.Task.closed.is_not(None))
    ).all()
    ids = [key for key, _ in rows]
    if not ids:
        return
    for model in (
        Sample,
        dispatch.Ticket,
        dispatch.Handoff,
        db.WorkStarted,
        db.TaskOrigin,
        db.JobCompletion,
    ):
        s.execute(delete(model).where(model.task.in_(ids)))
    s.execute(delete(db.Task).where(db.Task.id.in_(ids)))
    s.execute(
        delete(db.Request).where(
            db.Request.id.in_([src for _, src in rows if src]),
            ~db.Request.id.in_(
                select(db.Task.source).where(db.Task.source.is_not(None))
            ),
        )
    )


def advance(s, state, now, action):
    # Same lock order as staff actions. Skip rooms currently being edited on a background tick.
    rooms = {
        r.number: r
        for r in s.scalars(
            select(db.Room)
            .where(
                db.Room.number.in_(
                    select(db.Task.room).join(Sample).where(db.Task.closed.is_(None))
                )
            )
            .order_by(db.Room.number)
            .with_for_update(skip_locked=not action)
        )
    }
    s.execute(text("select pg_advisory_xact_lock(11283)"))
    rows = s.execute(
        select(db.Task, Sample, dispatch.Ticket, db.WorkStarted)
        .join(Sample, Sample.task == db.Task.id)
        .join(dispatch.Ticket, dispatch.Ticket.task == db.Task.id)
        .outerjoin(db.WorkStarted, db.WorkStarted.task == db.Task.id)
        .where(db.Task.closed.is_(None))
        .order_by(db.Task.id)
    ).all()
    if action == "pause":
        state.paused = state.paused or now
        return
    if action == "resume" and state.paused:
        delta = now - state.paused
        for _, _, clock, start in rows:
            clock.opened += delta
            clock.due += delta
            clock.offered += delta
            if start:
                start.at += delta
        state.next_request += delta
        state.paused = None
    midnight = state.checked.astimezone(db.zone).date() != now.date()
    reset = action == "reset" or midnight
    busy = set(
        s.scalars(
            select(db.Task.cleaner).join(db.WorkStarted).where(db.Task.closed.is_(None))
        )
    )
    duty = set(
        s.scalars(
            select(dispatch.Duty.cleaner).where(dispatch.Duty.status == "On duty")
        )
    )
    for task, sample, clock, start in rows:
        room = rooms.get(task.room)
        if not room:
            continue
        if reset:
            task.closed = now
            if task.kind == "turnover" and room.status == "dirty":
                room.status = "ready"
            room.version += 1
            continue
        if task.cleaner not in duty:
            if start:
                s.delete(start)
                room.version += 1
            continue
        if sample.delay:
            if not s.scalar(
                select(dispatch.Handoff.id).where(
                    dispatch.Handoff.task == task.id,
                    dispatch.Handoff.reason == "Response overdue",
                )
            ):
                continue
            sample.delay = False
        elapsed = now - clock.offered
        if elapsed < timedelta(seconds=15 + task.id % 31):
            continue
        clock.acknowledged = True
        if not start:
            if task.cleaner in busy or elapsed < timedelta(seconds=55):
                continue
            start = db.WorkStarted(
                task=task.id, at=clock.offered + timedelta(seconds=55)
            )
            s.add(start)
            busy.add(task.cleaner)
            room.version += 1
        duration = (
            480 + task.id % 421 if task.kind == "turnover" else 120 + task.id % 121
        )
        if now - start.at >= timedelta(seconds=duration):
            if task.kind == "turnover" and room.status == "dirty":
                room.status = "ready"
            task.closed = now
            room.version += 1
            s.add(db.JobCompletion(task=task.id, role="simulation"))
    if reset:
        s.flush()
        prune(s)
        state.next_request = state.paused or now
        state.serial = 0
    if not state.paused and duty and now >= state.next_request:
        has_samples = s.scalar(
            select(db.Task.id).join(Sample).where(db.Task.closed.is_(None)).limit(1)
        )
        for _ in range(3 if not has_samples else int(len(rows) < 6)):
            spawn(s, state, now)
        state.next_request = now + timedelta(seconds=100)
    state.checked = now


def retire_legacy_demo(s, now):
    """One-time cutover of the inspected pre-simulator fixture batch only."""
    batch = {
        3: 108,
        4: 104,
        18: 103,
        39: 102,
        52: 109,
        **{52 + i: 100 * i + 11 for i in range(1, 11)},
    }
    stamp = datetime.fromisoformat("2026-12-16T18:23:49+05:30")
    legacy_start = datetime.fromisoformat("2026-12-16T03:55:21.316859+05:30")
    rooms = {
        room.number: room
        for room in s.scalars(
            select(db.Room)
            .where(db.Room.number.in_(batch.values()))
            .order_by(db.Room.number)
            .with_for_update()
        )
    }
    for task, started in s.execute(
        select(db.Task, db.WorkStarted.at)
        .join(dispatch.Ticket, dispatch.Ticket.task == db.Task.id)
        .outerjoin(db.WorkStarted, db.WorkStarted.task == db.Task.id)
        .where(
            db.Task.id.in_(batch),
            db.Task.closed.is_(None),
            dispatch.Ticket.opened >= stamp,
            dispatch.Ticket.opened < stamp + timedelta(seconds=1),
            ~dispatch.Ticket.acknowledged,
            db.Task.id.not_in(select(db.CleaningPriority.task)),
        )
    ):
        if batch[task.id] != task.room:
            continue
        if started and not (
            task.id == 39 and started == legacy_start and task.cleaner == 3
        ):
            continue
        if task.source and (
            s.get(db.GuestReceipt, task.source) or s.get(db.SubmissionLog, task.source)
        ):
            continue
        room = rooms[task.room]
        if task.kind == "turnover" and room.status == "dirty":
            room.status = "ready"
        elif task.id != 4:
            continue
        task.closed = now
        room.version += 1


def tick(action=None):
    if not enabled():
        return
    with Session(db.engine) as s, s.begin():
        if action:
            s.execute(text("select pg_advisory_xact_lock(11285)"))
        elif not s.scalar(text("select pg_try_advisory_xact_lock(11285)")):
            return
        now = db.now()
        state = s.get(Simulation, 1)
        if not state:
            if os.getenv("VERCEL_ENV") == "production":
                retire_legacy_demo(s, now)
            state = Simulation(id=1, checked=now, next_request=now, serial=0)
            s.add(state)
        elif not action and (
            state.paused or now - state.checked < timedelta(seconds=10)
        ):
            return
        advance(s, state, now, action)
