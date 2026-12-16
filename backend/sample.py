"""Private, short-lived hotel shifts for the public interview demo."""

import re
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import DateTime, func, select, text
from sqlalchemy.orm import Mapped, Session, mapped_column
from sqlalchemy.schema import CreateSchema, DropSchema
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers
from starlette.responses import JSONResponse

from . import db, dispatch

router = APIRouter()


class Shift(db.Base):
    __tablename__ = "sample_shifts"
    key: Mapped[str] = mapped_column(primary_key=True)
    namespace: Mapped[str] = mapped_column(unique=True)
    expires: Mapped[datetime] = mapped_column(DateTime(timezone=True))


def lookup(key, guest):
    try:
        token = UUID(key)
    except ValueError:
        return None
    with Session(db.engine) as s:
        match = (
            Shift.namespace == "preview_" + token.hex
            if guest
            else Shift.key == str(token)
        )
        return s.scalar(select(Shift.namespace).where(match, Shift.expires > db.now()))


class Scope:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "")
        if (
            scope["type"] != "http"
            or not path.startswith("/api/")
            or path in {"/api/sample", "/api/dispatch/tick"}
        ):
            return await self.app(scope, receive, send)
        headers = Headers(scope=scope)
        guest = path == "/api/guest" or path.startswith("/api/guest/")
        key = (
            headers.get("x-guest-hotel")
            if guest and "x-guest-hotel" in headers
            else headers.get("x-sample")
        )
        if key is None:
            return await self.app(scope, receive, send)
        schema = await run_in_threadpool(
            lookup, key, guest and "x-guest-hotel" in headers
        )
        if not schema:
            return await JSONResponse(
                {
                    "detail": "This sample shift has ended. Reopen the dashboard for a new shift."
                },
                410,
            )(scope, receive, send)
        token = db.sample_schema.set(schema)
        try:
            return await self.app(scope, receive, send)
        finally:
            db.sample_schema.reset(token)


def clear(s, previous=None):
    s.execute(text("select pg_advisory_xact_lock(11286)"))
    condition = Shift.expires <= db.now()
    if previous:
        condition |= Shift.key == str(previous)
    for shift in s.scalars(select(Shift).where(condition)):
        if not re.fullmatch(r"preview_[0-9a-f]{32}", shift.namespace):
            raise RuntimeError("Invalid preview namespace")
        s.execute(DropSchema(shift.namespace, cascade=True, if_exists=True))
        s.delete(shift)
    s.flush()


def cleanup():
    with Session(db.engine) as s, s.begin():
        clear(s)


def dispatch_active_shifts():
    with Session(db.engine) as root:
        names = root.scalars(select(Shift.namespace).where(Shift.expires > db.now())).all()
    for name in names:
        if not re.fullmatch(r"preview_[0-9a-f]{32}", name):
            continue
        with db.engine.begin() as conn:
            # A restart can retire a shift between listing it and checking its queue.
            conn.execute(text("select pg_advisory_xact_lock_shared(11286)"))
            if not conn.scalar(select(Shift.key).where(Shift.namespace == name)):
                continue
            conn.execution_options(schema_translate_map={None: name})
            with Session(conn) as s, s.begin():
                dispatch.sweep_if_due(s)


class Restart(BaseModel):
    previous: UUID | None = None


@router.post("/api/sample")
def start(data: Restart):
    name = "preview_" + uuid4().hex
    key = db.uid()
    expiry = db.now() + timedelta(hours=4)
    with Session(db.engine) as root, root.begin():
        clear(root, data.previous)
        if root.scalar(select(func.count()).select_from(Shift)) >= 48:
            raise HTTPException(503, "All sample shifts are in use. Try again later.")
        root.add(Shift(key=key, namespace=name, expires=expiry))
        root.flush()
        conn = root.connection()
        conn.execute(CreateSchema(name))
        conn.execution_options(schema_translate_map={None: name})
        db.Base.metadata.create_all(
            conn,
            tables=[
                t for t in db.Base.metadata.sorted_tables if t is not Shift.__table__
            ],
            checkfirst=False,
        )
        with Session(conn) as s, s.begin():
            populate(s)
    return {"key": key, "expires": int(expiry.timestamp() * 1000)}


def populate(s):
    now = db.now()
    today = now.date()
    s.add(db.DemoDay(day=today))
    s.add_all(db.Workspace(role=r) for r in ("manager", "supervisor", "reception"))
    names = ["Maya Patel", "Noah Davis", "Elena Rossi", "Sam Lee"] + [
        f"{first} {last}"
        for last in ("Shah", "Reed", "Roy", "Chen")
        for first in (
            "Asha",
            "Luis",
            "Priya",
            "Jules",
            "Ravi",
            "Ana",
            "Iris",
            "Ken",
            "Zara",
        )
    ]
    for i, name in enumerate(names, 1):
        s.add(db.Cleaner(id=i, name=name))
        s.add(db.Workspace(role="cleaner", cleaner=i))
    s.flush()
    for i in range(1, 41):
        state = (
            "On duty"
            if i <= 30
            else "On break"
            if i <= 34
            else "Off duty"
            if i <= 38
            else "Absent"
        )
        s.add(dispatch.Duty(cleaner=i, floor=(i - 1) % 10 + 1, status=state))
    rooms = {}
    for floor in range(1, 11):
        for index in range(1, 51):
            number = floor * 100 + index
            status = (
                "dirty"
                if index in (11, 21, 31, 41)
                else "ready"
                if index % 4 == 0 and index <= 44
                else "occupied"
            )
            arrival = None
            if index in (4, 8, 11) or (index == 21 and floor <= 2):
                arrival = today
            elif status != "occupied" and index < 40:
                arrival = today + timedelta(days=1 + (floor + index) % 6)
            rooms[number] = db.Room(
                number=number,
                category=[
                    "Deluxe King",
                    "Superior Twin",
                    "Classic Queen",
                    "Junior Suite",
                ][(index - 1) % 4],
                status=status,
                arrival=arrival,
                stay=db.uid() if status == "occupied" else None,
            )
    s.add_all(rooms.values())
    s.flush()
    jobs = []
    for n, label, age in [
        (107, "Water bottle", 19),
        (209, "Extra towels", 17),
        (109, "Clean my room", 3),
        (205, "Clean my room", 2),
        (110, "Could I have the same as yesterday?", 4),
        (305, "Could I check out late?", 6),
    ]:
        opened = now - timedelta(minutes=age)
        req = db.Request(
            id=db.uid(),
            room=n,
            stay=rooms[n].stay,
            message=label,
            created=opened,
            status="review" if n == 110 else "done",
            reason="Please clarify the item." if n == 110 else "",
        )
        s.add(req)
        if n not in (110, 305):
            jobs.append(db.Task(room=n, kind="guest", description=label, source=req.id))
        if n == 305:
            approval = db.Escalation(
                source=req.id, reason="Late checkout", created=opened
            )
    s.flush()
    s.add(approval)
    queued = jobs[2:]
    jobs = (
        jobs[:2]
        + [
            db.Task(room=f * 100 + i, kind="turnover", description="Clean room")
            for i in (41, 31, 11, 21)
            for f in range(1, 11)
        ]
        + queued
    )
    for i, job in enumerate(jobs):
        job.cleaner = i % 22 + 1
    history = []
    for day in range(7):
        for i in range(12 + day % 4):
            end = now - timedelta(days=day, minutes=i * 4 + 1)
            history.append(
                db.Task(
                    room=100 * (1 + i % 10) + 12 + 4 * (i // 10),
                    kind="turnover",
                    description="Clean room",
                    cleaner=1 + (i + day * 4) % 30,
                    closed=end,
                )
            )
    s.add_all(jobs + history)
    s.flush()
    for i, job in enumerate(jobs):
        age = [19, 17][i] if i < 2 else 5 + i % 12 if i < 18 else 2 + i % 2
        opened = now - timedelta(minutes=age)
        s.add(
            dispatch.Ticket(
                task=job.id,
                opened=opened,
                offered=opened,
                due=opened + timedelta(minutes=15 if i < 2 else 90),
            )
        )
        if i < 18:
            s.add(db.WorkStarted(task=job.id, at=opened + timedelta(minutes=1)))
        if job.room == 111:
            s.add(db.CleaningPriority(task=job.id))
    for job in history:
        s.add(db.WorkStarted(task=job.id, at=job.closed - timedelta(minutes=22)))
        s.add(db.JobCompletion(task=job.id, role="cleaner"))
