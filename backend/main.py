import os
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import AwareDatetime, BaseModel, Field, StringConstraints
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from . import ai, db
from .db import Cleaner, Event, Note, Request, Room, Task, now, uid


@asynccontextmanager
async def startup(app):
    db.seed()
    yield


app = FastAPI(lifespan=startup)


def conflict(message):
    raise HTTPException(409, message)


def lock(s, n, version=None):
    room = s.get(Room, n, with_for_update=True)
    if not room:
        raise HTTPException(404, "Room not found.")
    if version is not None and version != room.version:
        conflict("Room changed. Check its latest status.")
    return room


def expired(req):
    return req.status == "processing" and req.created < now() - timedelta(minutes=1)


@app.get("/api/board")
def board():
    today = now().date()
    db.refresh_arrivals(today)
    with Session(db.engine.execution_options(isolation_level="REPEATABLE READ")) as s:
        rooms = {
            r.number: {
                "number": r.number,
                "category": r.category,
                "status": r.status,
                "arrival": r.arrival == today,
                "version": r.version,
                "tasks": [],
                "notes": [],
                "messages": [],
            }
            for r in s.scalars(select(Room).order_by(Room.number))
        }
        for t in s.scalars(select(Task).where(Task.closed == None).order_by(Task.id)):
            rooms[t.room]["tasks"].append(
                {
                    "id": t.id,
                    "kind": t.kind,
                    "description": t.description,
                    "cleaner": t.cleaner,
                }
            )
        for n, desc in s.execute(
            select(Request.room, Note.description)
            .join(Note)
            .join(Room, Room.number == Request.room)
            .where(
                Request.stay == Room.stay,
                (Note.expires == None) | (Note.expires >= today),
            )
        ):
            rooms[n]["notes"].append(desc)
        reviews = []
        for req, stay in s.execute(
            select(Request, Room.stay)
            .join(Room)
            .where((Request.stay == Room.stay) | (Request.status != "done"))
            .order_by(Request.created.desc())
        ):
            current = bool(stay and req.stay == stay)
            if req.status == "review" or expired(req):
                reviews.append(
                    {
                        "id": req.id,
                        "room": req.room,
                        "message": req.message,
                        "reason": req.reason or "Processing interrupted.",
                        "current": current,
                        "previous": bool(req.stay and not current),
                        "received": req.created.astimezone(db.zone).strftime(
                            "%d %b · %H:%M"
                        ),
                    }
                )
            if current:
                rooms[req.room]["messages"].append(
                    {
                        "id": req.id,
                        "text": req.message,
                        "received": req.created.astimezone(db.zone).strftime(
                            "%d %b · %H:%M"
                        ),
                        "status": "review" if expired(req) else req.status,
                        "resolution": req.reason if req.status == "done" else "",
                    }
                )
        return {
            "date": today,
            "rooms": sorted(rooms.values(), key=lambda r: not r["arrival"]),
            "cleaners": [
                {"id": c.id, "name": c.name}
                for c in s.scalars(select(Cleaner).order_by(Cleaner.id))
            ],
            "reviews": reviews[::-1],
        }


def transition(s, r, kind, at):
    unfinished = {}
    for task in s.scalars(
        select(Task).where(Task.room == r.number, Task.closed == None)
    ):
        task.closed = now()
        if task.source:
            name = s.get(Cleaner, task.cleaner).name if task.cleaner else "Unassigned"
            unfinished.setdefault(task.source, []).append(
                f"{task.description} ({name})"
            )
    for source, items in unfinished.items():
        req = s.get(Request, source)
        req.status = "review"
        req.reason = "Unfinished at departure — " + ", ".join(items)
    s.flush()
    r.changed = at
    r.version += 1
    if kind == "checkout":
        r.stay = None
        r.status = "dirty"
        s.add(Task(room=r.number, kind="turnover", description="Clean room"))
    else:
        r.stay = uid()
        r.arrival = None
        r.status = "occupied"


@app.post("/api/rooms/{number}/{action}")
def change(
    number: int, action: Literal["checkout", "demo-checkin"], version: int | None = None
):
    with Session(db.engine) as s, s.begin():
        r = lock(s, number, version)
        if r.status != ("occupied" if action == "checkout" else "ready"):
            conflict("Room status already changed.")
        transition(s, r, action, now())
        return {"status": r.status, "moved": number}


class Assignment(BaseModel):
    cleaner: int


def task_room(s, id, version):
    task = s.get(Task, id)
    if not task:
        raise HTTPException(404, "Task not found.")
    r = lock(s, task.room, version)
    s.refresh(task)
    if task.closed:
        conflict("This task is already closed.")
    r.version += 1
    return task, r


@app.patch("/api/tasks/{id}/assignee")
def assign(id: int, data: Assignment, version: int | None = None):
    with Session(db.engine) as s, s.begin():
        task, _ = task_room(s, id, version)
        if not s.get(Cleaner, data.cleaner):
            raise HTTPException(404, "Cleaner not found.")
        task.cleaner = data.cleaner
        return {"ok": True}


@app.post("/api/tasks/{id}/complete")
def complete(id: int, version: int | None = None):
    with Session(db.engine) as s, s.begin():
        task, r = task_room(s, id, version)
        if task.kind == "turnover":
            if r.status != "dirty":
                conflict("Room is no longer dirty.")
            r.status = "ready"
        task.closed = now()
        return {
            "status": r.status,
            "moved": r.number if task.kind == "turnover" else None,
        }


Line = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)
]


class Submission(BaseModel):
    id: UUID
    room: int
    message: Line
    version: int | None = None


class Resolution(BaseModel):
    tasks: list[Line] = Field(default_factory=list, max_length=12)
    notes: list[Line] = Field(default_factory=list, max_length=12)
    reason: str = Field(default="", max_length=500)


def save(s, req, r, result):
    for desc in result.tasks:
        s.add(Task(room=r.number, source=req.id, kind="guest", description=desc))
    for desc in result.notes:
        s.add(
            Note(
                source=req.id,
                description=desc,
                expires=req.created.astimezone(db.zone).date()
                if "today" in desc.lower()
                else None,
            )
        )
    req.status = "done"
    r.version += 1


@app.post("/api/requests")
def submit(data: Submission):
    id = str(data.id)
    with Session(db.engine) as s, s.begin():
        s.execute(text("select pg_advisory_xact_lock(11281)"))
        prev = s.get(Request, id)
        if prev:
            if prev.message != data.message or prev.room != data.room:
                conflict("Submission ID already used.")
            return {"status": prev.status}
        r = lock(s, data.room, data.version)
        if r.status != "occupied":
            conflict("Choose an occupied room.")

        def count(start):
            return s.scalar(
                select(func.count())
                .select_from(db.SubmissionLog)
                .where(db.SubmissionLog.created >= start)
            )

        if count(now() - timedelta(minutes=1)) >= 20:
            raise HTTPException(429, "Too many messages. Please retry in a minute.")
        capped = count(now().replace(hour=0, minute=0, second=0, microsecond=0)) >= int(
            os.getenv("AI_DAILY_LIMIT", "100")
        )
        s.add(db.SubmissionLog(id=id))
        s.add(
            Request(
                id=id,
                room=r.number,
                stay=r.stay,
                message=data.message,
                status="processing",
            )
        )
    # Never hold a database connection during network inference.
    result, reason = (
        (None, "Daily AI limit reached.") if capped else ai.interpret(data.message)
    )
    with Session(db.engine) as s, s.begin():
        r = lock(s, data.room)
        req = s.get(Request, id, with_for_update=True)
        if req.status == "processing":
            if req.stay != r.stay or not result:
                req.status = "review"
                req.reason = (
                    "Stay ended while processing." if req.stay != r.stay else reason
                )
            else:
                save(s, req, r, result)
        return {"status": req.status}


@app.post("/api/requests/{id}/resolve")
def resolve(id: str, data: Resolution):
    with Session(db.engine) as s, s.begin():
        n = s.scalar(select(Request.room).where(Request.id == id))
        if not n:
            raise HTTPException(404, "Request not found.")
        r = lock(s, n)
        req = s.get(Request, id, with_for_update=True)
        if req.status != "review" and not expired(req):
            conflict("Request is no longer awaiting review.")
        if data.tasks or data.notes:
            if not r.stay or r.stay != req.stay:
                conflict("This stay has ended. Record the outcome instead.")
        elif not data.reason.strip():
            raise HTTPException(422, "Add work or explain why no action is needed.")
        save(s, req, r, data)
        req.reason = data.reason
        return {"status": "done"}


class Booking(BaseModel):
    event_id: Line
    type: Literal["checkin", "checkout"]
    room: int
    occurred_at: AwareDatetime


@app.post("/api/booking-events")
def booking(data: Booking):
    with Session(db.engine) as s, s.begin():
        s.execute(text("select pg_advisory_xact_lock(11282)"))
        previous = s.get(Event, data.event_id)
        if previous:
            if (previous.room, previous.type, previous.occurred_at) != (
                data.room,
                data.type,
                data.occurred_at,
            ):
                conflict("Event ID already used.")
            return {"status": "duplicate"}
        r = lock(s, data.room)
        s.add(Event(**data.model_dump()))
        if r.changed and data.occurred_at <= r.changed:
            if data.occurred_at == r.changed and (r.status == "occupied") != (
                data.type == "checkin"
            ):
                s.add(
                    Request(
                        id=uid(),
                        room=r.number,
                        message="Conflicting booking event: " + data.type,
                        status="review",
                        reason="Check booking history before acting.",
                    )
                )
                return {"status": "review"}
            return {"status": "stale"}
        transition(s, r, data.type, data.occurred_at)
        return {"status": r.status}


dist = Path(__file__).resolve().parents[1] / "frontend/dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True))
