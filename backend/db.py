import os
from datetime import date, datetime
from uuid import uuid4
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from sqlalchemy import DateTime, ForeignKey, Index, create_engine, func, select, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship

load_dotenv()
zone = ZoneInfo(os.getenv("HOTEL_TIMEZONE", "Asia/Kolkata"))
engine = create_engine(
    os.environ["DATABASE_URL"].replace("postgresql://", "postgresql+psycopg://", 1),
    pool_pre_ping=True,
    connect_args={"prepare_threshold": None, "connect_timeout": 10},
)


def now():
    return datetime.now(zone)


def uid():
    return str(uuid4())


class Base(DeclarativeBase):
    pass


class Workspace(Base):
    """Fixed demo identities. The public role selector replaces a login."""

    __tablename__ = "workspaces"
    token: Mapped[str] = mapped_column(primary_key=True, default=uid)
    role: Mapped[str]
    cleaner: Mapped[int | None]


class Room(Base):
    __tablename__ = "rooms"
    number: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    category: Mapped[str]
    status: Mapped[str]
    arrival: Mapped[date | None]
    stay: Mapped[str | None]
    version: Mapped[int] = mapped_column(default=1)
    changed: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StayInfo(Base):
    """Optional display name for the active stay. Checkout removes this row."""

    __tablename__ = "stay_info"
    stay: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    contact: Mapped[str]
    departure: Mapped[date | None]


class CleaningPriority(Base):
    """One manager priority flag per turnover task."""

    __tablename__ = "cleaning_priority"
    task: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)


class WorkStarted(Base):
    __tablename__ = "work_started"
    task: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Cleaner(Base):
    __tablename__ = "cleaners"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]


class Clarification(Base):
    """One follow-up per guest message."""

    __tablename__ = "clarifications"
    source: Mapped[str] = mapped_column(ForeignKey("requests.id"), primary_key=True)
    question: Mapped[str]
    reply: Mapped[str | None]
    replied: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Request(Base):
    __tablename__ = "requests"
    id: Mapped[str] = mapped_column(primary_key=True)
    room: Mapped[int] = mapped_column(ForeignKey("rooms.number"))
    stay: Mapped[str | None]
    clarification: Mapped[Clarification | None] = relationship(lazy="selectin")
    message: Mapped[str]
    status: Mapped[str]
    reason: Mapped[str] = mapped_column(default="")
    created: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class GuestReceipt(Base):
    """Only messages submitted via a stay link are visible through that link."""

    __tablename__ = "guest_receipts"
    source: Mapped[str] = mapped_column(ForeignKey("requests.id"), primary_key=True)


class GuestUpdate(Base):
    """One guest-visible milestone per request, even if it has several tasks."""

    __tablename__ = "guest_updates"
    source: Mapped[str] = mapped_column(
        ForeignKey("guest_receipts.source"), primary_key=True
    )
    status: Mapped[str] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Escalation(Base):
    """A manager decision can stay open independently of delivery and checkout."""

    __tablename__ = "escalations"
    source: Mapped[str] = mapped_column(ForeignKey("requests.id"), primary_key=True)
    reason: Mapped[str]
    decision: Mapped[str | None]
    outcome: Mapped[str | None]
    created: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class TaskOrigin(Base):
    """Optional for older jobs. Processing and cleaner selection are independent."""

    __tablename__ = "task_origins"
    task: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    processed: Mapped[str | None]
    assignment: Mapped[str | None]


class Task(Base):
    __tablename__ = "tasks"
    origin: Mapped[TaskOrigin | None] = relationship(lazy="selectin")
    id: Mapped[int] = mapped_column(primary_key=True)
    room: Mapped[int] = mapped_column(ForeignKey("rooms.number"))
    kind: Mapped[str]
    description: Mapped[str]
    cleaner: Mapped[int | None] = mapped_column(ForeignKey("cleaners.id"))
    source: Mapped[str | None] = mapped_column(ForeignKey("requests.id"))
    closed: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        Index(
            "one_turnover",
            "room",
            unique=True,
            postgresql_where=text("kind='turnover' AND closed IS NULL"),
        ),
    )


class JobCompletion(Base):
    """Only explicit completion counts. Checkout also closes tasks."""

    __tablename__ = "job_completions"
    task: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    role: Mapped[str]


class Note(Base):
    __tablename__ = "notes"
    id: Mapped[int] = mapped_column(primary_key=True)
    source: Mapped[str] = mapped_column(ForeignKey("requests.id"))
    description: Mapped[str]
    expires: Mapped[date | None]


class SubmissionLog(Base):
    """Budget only guest submissions, excluding demo fixtures and booking alerts."""

    __tablename__ = "submission_log"
    id: Mapped[str] = mapped_column(primary_key=True)
    created: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, index=True
    )


class InterpretationUsage(Base):
    __tablename__ = "interpretation_usage"
    id: Mapped[str] = mapped_column(primary_key=True)
    created: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, index=True
    )


class ChatUsage(Base):
    """Keep the public manager chat budget separate from guest requests."""

    __tablename__ = "chat_usage"
    id: Mapped[int] = mapped_column(primary_key=True)
    created: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=now, index=True
    )


class DemoDay(Base):
    __tablename__ = "demo_days"
    day: Mapped[date] = mapped_column(primary_key=True)


def refresh_arrivals(today: date):
    """Simulate the morning arrivals feed once per hotel day, even across workers."""
    with Session(engine) as s, s.begin():
        if s.get(DemoDay, today):
            return
        s.execute(text("select pg_advisory_xact_lock(11280)"))
        if s.get(DemoDay, today):
            return
        s.add(DemoDay(day=today))
        rooms = list(s.scalars(select(Room).order_by(Room.number).with_for_update()))
        if any(r.arrival == today for r in rooms):
            return
        for status, count in (("dirty", 2), ("ready", 1)):
            candidates = [
                r
                for r in rooms
                if r.status == status and (not r.arrival or r.arrival < today)
            ]
            if candidates:
                offset = today.toordinal() % len(candidates)
                for room in (candidates[offset:] + candidates[:offset])[:count]:
                    room.arrival = today


class Event(Base):
    __tablename__ = "events"
    event_id: Mapped[str] = mapped_column(primary_key=True)
    type: Mapped[str]
    room: Mapped[int]
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


def balance(s, task_ids=None):
    # Serialize workload reads across rooms. Never change an existing assignment.
    s.execute(text("select pg_advisory_xact_lock(11283)"))
    pending_query = select(Task).where(Task.closed.is_(None), Task.cleaner.is_(None))
    if task_ids is not None:
        pending_query = pending_query.where(Task.id.in_(task_ids))
    pending = list(s.scalars(pending_query.order_by(Task.id)))
    if not pending:
        return
    # On ties prefer the cleaner whose most recent task is oldest.
    counts = {
        i: (n, last or 0)
        for i, n, last in s.execute(
            select(
                Cleaner.id,
                func.count(Task.id).filter(Task.closed == None),
                func.max(Task.id),
            )
            .outerjoin(Task, Task.cleaner == Cleaner.id)
            .group_by(Cleaner.id)
        )
    }
    from . import dispatch

    scaled = os.getenv("BUTLER_DEMO_SIZE") != "10"
    for task in pending:
        if scaled:
            dispatch.ticket(s, task)
            missed = set(
                s.scalars(
                    select(dispatch.Handoff.previous).where(
                        dispatch.Handoff.task == task.id,
                        dispatch.Handoff.reason == "Response overdue",
                    )
                )
            )
            owner = dispatch.choose(s, task, missed)
            if owner:
                dispatch.move(s, task, owner, "Assigned")
            continue
        if not counts:
            return
        owner = min(counts, key=lambda i: (counts[i], i))
        task.cleaner = owner
        guest_update(s, task.source, "Assigned")
        if task.origin is None:
            task.origin = TaskOrigin()
        task.origin.assignment = "auto"
        counts[owner] = (counts[owner][0] + 1, task.id)


def guest_update(s, source, status):
    if (
        source
        and s.get(GuestReceipt, source)
        and not s.get(GuestUpdate, (source, status))
    ):
        s.add(GuestUpdate(source=source, status=status))


def seed(*, reset_demo=False):
    with Session(engine) as s, s.begin():
        s.execute(text("select pg_advisory_xact_lock(11280)"))
        # Concurrent cold starts must not race to create the schema.
        Base.metadata.create_all(s.connection())
        if reset_demo:
            for table in reversed(Base.metadata.sorted_tables):
                s.execute(table.delete())
        if not s.scalar(select(Workspace).limit(1)):
            s.add_all(
                Workspace(role=name) for name in ("manager", "supervisor", "reception")
            )
            s.add_all(Workspace(role="cleaner", cleaner=i) for i in range(1, 5))
        if s.scalar(select(Room).limit(1)):
            from . import dispatch

            dispatch.expand(s)
            balance(s)
            return
        s.add_all(
            [
                Cleaner(id=i, name=n)
                for i, n in enumerate(
                    ["Maya Patel", "Noah Davis", "Elena Rossi", "Sam Lee"], 1
                )
            ]
        )
        today = now().date()
        s.add(DemoDay(day=today))
        for i, state in enumerate("ordoodrdro", 101):
            s.add(
                Room(
                    number=i,
                    status={"o": "occupied", "d": "dirty", "r": "ready"}[state],
                    category=[
                        "Deluxe King",
                        "Superior Twin",
                        "Classic Queen",
                        "Junior Suite",
                    ][(i - 101) % 4],
                    arrival=today if i in [103, 102, 106] else None,
                    stay=uid() if state == "o" else None,
                )
            )
        s.flush()
        for n, c in [(103, None), (106, 1), (108, 3)]:
            s.add(Task(room=n, kind="turnover", description="Clean room", cleaner=c))
        for n, msg, state in [
            (104, "Could you bring extra towels?", "done"),
            (105, "Please skip cleaning today", "done"),
            (110, "Could I have the same as yesterday?", "review"),
        ]:
            req = Request(
                id=uid(),
                room=n,
                stay=s.get(Room, n).stay,
                message=msg,
                status=state,
                reason="The guest hasn't specified what they need."
                if state == "review"
                else "",
            )
            s.add(req)
            s.flush()
            if n == 104:
                s.add(
                    Task(
                        room=n, kind="guest", description="Extra towels", source=req.id
                    )
                )
            if n == 105:
                s.add(
                    Note(
                        source=req.id, description="Skip cleaning today", expires=today
                    )
                )
        from . import dispatch

        dispatch.expand(s)
        balance(s)
