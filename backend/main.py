import asyncio
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import AwareDatetime, BaseModel, Field, StringConstraints
from sqlalchemy import String, func, or_, select, text
from sqlalchemy import case as sql_case
from sqlalchemy.orm import Session, contains_eager, joinedload, raiseload

from . import ai, db, dispatch, manager, sample
from .db import Cleaner, Event, Note, Request, Room, Task, now, uid


@asynccontextmanager
async def startup(app):
    db.seed()

    async def monitor():
        while True:
            await asyncio.sleep(30)
            try:
                await asyncio.to_thread(run_dispatch)
            except Exception:
                logging.getLogger(__name__).exception(
                    "Housekeeping dispatch tick failed"
                )

    monitor_task = (
        None
        if os.getenv("VERCEL") or os.getenv("BUTLER_DEMO_SIZE") == "10"
        else asyncio.create_task(monitor())
    )
    try:
        yield
    finally:
        if monitor_task:
            monitor_task.cancel()
            await asyncio.gather(monitor_task, return_exceptions=True)


app = FastAPI(lifespan=startup)
app.add_middleware(sample.Scope)
app.include_router(sample.router)


def team_label(t):
    # Share categories only. Free-text requests can include guest details.
    if t.kind == "turnover":
        return "Room turnover"
    categories = [
        label
        for label, pattern in manager.TOPICS.items()
        if re.search(pattern, t.description, re.IGNORECASE)
    ]
    return ", ".join(categories) or "Guest service"


def work_type(task):
    if task.kind == "turnover":
        return "Turnovers"
    if dispatch.cleaning(task.kind, task.description):
        return "Guest cleaning"
    if any(
        re.search(manager.TOPICS[key], task.description, re.IGNORECASE)
        for key in ("Towels", "Water", "Bedding", "Pillows", "Toiletries")
    ):
        return "Supplies"
    return "Other requests"


def add_team_job(team, t, priority, started):
    owner = team.setdefault(t.cleaner, {"id": None, "name": "Unassigned", "jobs": []})
    owner["jobs"].append(
        {
            "id": t.id,
            "room": t.room,
            "label": team_label(t),
            "started": started,
            "priority": priority is not None,
        }
    )


@app.get("/api/demo/{role}")
def enter(
    role: Literal["manager", "supervisor", "cleaner", "reception"],
    cleaner: int | None = None,
):
    # Public demo only. Each tab uses one opaque workspace token.
    with Session(db.hotel()) as s:
        if role == "cleaner" and cleaner is None:
            cleaners = [
                {"id": c.id, "name": c.name}
                for c in s.scalars(select(Cleaner).order_by(Cleaner.id))
            ]
            team = {c["id"]: {**c, "jobs": []} for c in cleaners}
            for task, priority, started in s.execute(
                select(Task, db.CleaningPriority.task, db.WorkStarted.task)
                .outerjoin(db.CleaningPriority, db.CleaningPriority.task == Task.id)
                .outerjoin(db.WorkStarted, db.WorkStarted.task == Task.id)
                .where(Task.closed.is_(None))
                .order_by(Task.id)
            ):
                add_team_job(team, task, priority, started is not None)
            midnight = datetime.combine(now().date(), time.min, tzinfo=db.zone)
            completed = [
                {
                    "id": task.id,
                    "room": task.room,
                    "label": team_label(task),
                    "owner": team[task.cleaner]["name"]
                    if role == "cleaner"
                    else role.capitalize(),
                    "finished": task.closed.astimezone(db.zone).strftime("%H:%M"),
                }
                for task, role in s.execute(
                    select(Task, db.JobCompletion.role)
                    .join(db.JobCompletion, db.JobCompletion.task == Task.id)
                    .where(
                        Task.closed >= midnight,
                        Task.closed < midnight + timedelta(days=1),
                    )
                    .order_by(Task.closed.desc(), Task.id.desc())
                )
            ]
            return {
                "cleaners": cleaners,
                "duties": {
                    d.cleaner: d.status for d in s.scalars(select(dispatch.Duty))
                },
                "team": list(team.values()),
                "completed": completed,
            }
        w = s.scalar(
            select(db.Workspace).where(
                db.Workspace.role == role, db.Workspace.cleaner == cleaner
            )
        )
        if not w:
            raise HTTPException(404, "Unknown workspace.")
        return {"token": w.token}


def allow(*roles):
    def authorize(x_workspace: str = Header(default="")):
        with Session(db.hotel()) as s:
            w = s.get(db.Workspace, x_workspace)
            if not w or w.role not in ("manager", *roles):
                raise HTTPException(
                    403, "This action is unavailable in this workspace."
                )
            return w

    return Depends(authorize)


def guest_room(s, stay):
    r = s.scalar(select(Room).where(Room.stay == str(stay)))
    if not r:
        raise HTTPException(
            410, "This guest link has expired. Ask reception for a new link."
        )
    return r


@app.get("/api/guest")
def guest(x_stay: Annotated[UUID, Header()]):
    with Session(db.hotel()) as s:
        r = guest_room(s, x_stay)
        history = []
        updates = {}
        for update in s.scalars(
            select(db.GuestUpdate)
            .join(Request, Request.id == db.GuestUpdate.source)
            .where(Request.stay == r.stay)
            .order_by(db.GuestUpdate.at)
        ):
            updates.setdefault(update.source, []).append(
                {
                    "status": update.status,
                    "at": update.at.timestamp(),
                    "time": update.at.astimezone(db.zone).strftime("%d %b · %H:%M"),
                }
            )
        awaiting = set(
            s.scalars(
                select(Task.source)
                .join(Request, Request.id == Task.source)
                .where(
                    Request.stay == r.stay,
                    Task.closed.is_(None),
                    Task.cleaner.is_(None),
                )
            )
        )
        work = {
            source: (total, done, started, finished, due)
            for source, total, done, started, finished, due in s.execute(
                select(
                    Task.source,
                    func.count(Task.id),
                    func.count(Task.closed),
                    func.count(db.WorkStarted.task),
                    func.max(Task.closed),
                    func.min(dispatch.Ticket.due).filter(Task.closed.is_(None)),
                )
                .outerjoin(dispatch.Ticket, dispatch.Ticket.task == Task.id)
                .outerjoin(db.WorkStarted, db.WorkStarted.task == Task.id)
                .join(Request, Task.source == Request.id)
                .where(Request.stay == r.stay)
                .group_by(Task.source)
            )
        }
        for req, case in s.execute(
            select(Request, db.Escalation)
            .join(db.GuestReceipt)
            .outerjoin(db.Escalation)
            .where(Request.stay == r.stay)
            .order_by(Request.created.desc())
        ):
            total, done, started, finished, due = work.get(
                req.id, (0, 0, 0, None, None)
            )
            states = []
            if total:
                states.append(
                    "Completed"
                    if done == total
                    else f"{done} of {total} completed"
                    if done
                    else "In progress"
                    if started
                    else "Finding a housekeeper"
                    if req.id in awaiting
                    else "Assigned"
                )
            if case:
                states.append("Manager reviewed" if case.decision else "With manager")
            if req.status == "review" or expired(req):
                states.append("Under review")
            if req.status == "waiting":
                states.append("Awaiting your reply")
            if not states:
                states.append(
                    "Processing"
                    if req.status == "processing"
                    else "Reviewed"
                    if req.reason
                    else "Instruction recorded"
                )
            milestones = updates.get(req.id, [])
            if total and done == total:
                milestones.append(
                    {
                        "status": "Completed",
                        "at": finished.timestamp(),
                        "time": finished.astimezone(db.zone).strftime("%d %b · %H:%M"),
                    }
                )
            history.append(
                {
                    "updates": milestones,
                    "message": req.message,
                    "id": req.id,
                    "question": req.clarification.question
                    if req.clarification
                    else None,
                    "reply": req.clarification.reply if req.clarification else None,
                    "canReply": req.status == "waiting",
                    "status": " · ".join(states),
                    "createdAt": req.created.timestamp(),
                    "targetTime": due.astimezone(db.zone).strftime("%H:%M")
                    if due
                    else None,
                    "dueAt": due.timestamp() if due else None,
                    "completedAt": finished.timestamp()
                    if total and done == total
                    else None,
                    "time": req.created.astimezone(db.zone).strftime("%d %b · %H:%M"),
                }
            )
        name = s.scalar(select(db.StayInfo.name).where(db.StayInfo.stay == r.stay))
        return {
            "number": r.number,
            "category": r.category,
            "history": history,
            **({"guestName": name} if name else {}),
        }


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
    started = req.clarification.replied if req.clarification else req.created
    return (
        req.status == "processing"
        and started is not None
        and started < now() - timedelta(minutes=1)
    )


def conversation(req):
    if not req.clarification:
        return req.message
    turn = req.clarification
    return f"{req.message}\nButler: {turn.question}\nGuest: {turn.reply or 'Awaiting reply'}"


def task_origin(task, user):
    if user.role not in ("manager", "supervisor") or task.origin is None:
        return {}
    return {
        "origin": {
            "processed": task.origin.processed,
            "assignment": task.origin.assignment,
        }
    }


@app.get("/api/board")
def board(
    user: Annotated[db.Workspace, allow("supervisor", "reception", "cleaner")],
    number: int | None = None,
):
    today = now().date()
    db.refresh_arrivals(today)
    with Session(db.hotel().execution_options(isolation_level="REPEATABLE READ")) as s:

        def scoped(column):
            return column == number if number is not None else True

        records = list(
            s.scalars(select(Room).where(scoped(Room.number)).order_by(Room.number))
        )
        counts = {}
        if number is not None and user.role in ("manager", "supervisor"):
            counts = dict(
                s.execute(
                    select(Task.cleaner, func.count())
                    .where(Task.closed.is_(None))
                    .group_by(Task.cleaner)
                ).all()
            )
        names = {}
        if user.role in ("manager", "reception"):
            names = dict(
                s.execute(
                    select(db.StayInfo.stay, db.StayInfo.name)
                    .join(Room, Room.stay == db.StayInfo.stay)
                    .where(scoped(Room.number))
                ).all()
            )
        rooms = {
            r.number: {
                "number": r.number,
                "category": r.category,
                "status": r.status,
                "arrival": r.arrival == today,
                "arrivalDate": r.arrival if r.arrival and r.arrival >= today else None,
                **({"guestName": names[r.stay]} if r.stay in names else {}),
                "version": r.version,
                "tasks": [],
                "notes": [],
                "messages": [],
                **(
                    {
                        "guestLink": f"/guest/room-{r.number}#{r.stay}"
                        + (
                            "." + db.sample_schema.get()[8:]
                            if db.sample_schema.get()
                            else ""
                        )
                    }
                    if r.stay and user.role in ("manager", "reception")
                    else {}
                ),
            }
            for r in records
        }
        if user.role == "manager":
            for task, cleaner in s.execute(
                select(Task, Cleaner.name)
                .options(joinedload(Task.origin))
                .join(db.JobCompletion, db.JobCompletion.task == Task.id)
                .join(Request, Task.source == Request.id)
                .join(Room, Room.number == Task.room)
                .outerjoin(Cleaner, Cleaner.id == Task.cleaner)
                .where(
                    scoped(Task.room),
                    Request.stay == Room.stay,
                    Task.closed.is_not(None),
                )
                .order_by(Task.closed.desc())
            ):
                rooms[task.room].setdefault("completed", []).append(
                    {
                        "id": task.id,
                        "description": task.description,
                        "cleaner": cleaner,
                        **task_origin(task, user),
                        "time": task.closed.astimezone(db.zone).strftime(
                            "%d %b · %H:%M"
                        ),
                    }
                )
        dispatched = {}
        team = {}
        if user.role == "cleaner":
            team = {
                c.id: {"id": c.id, "name": c.name, "jobs": []}
                for c in s.scalars(select(Cleaner).order_by(Cleaner.id))
            }
        for t, priority, started_at in s.execute(
            select(Task, db.CleaningPriority.task, db.WorkStarted.at)
            .options(joinedload(Task.origin))
            .outerjoin(db.WorkStarted, db.WorkStarted.task == Task.id)
            .outerjoin(db.CleaningPriority)
            .where(scoped(Task.room), Task.closed.is_(None))
            .order_by(Task.id)
        ):
            if t.source:
                dispatched.setdefault(t.source, []).append(t.description)
            if user.role == "cleaner":
                add_team_job(team, t, priority, started_at is not None)
            rooms[t.room]["tasks"].append(
                {
                    "id": t.id,
                    "kind": t.kind,
                    "description": t.description,
                    "cleaner": t.cleaner,
                    "started": started_at,
                    "priority": priority is not None,
                    **task_origin(t, user),
                }
            )
        for n, desc in s.execute(
            select(Request.room, Note.description)
            .join(Note)
            .join(Room, Room.number == Request.room)
            .where(
                scoped(Request.room),
                Request.stay == Room.stay,
                (Note.expires == None) | (Note.expires >= today),
            )
        ):
            rooms[n]["notes"].append(desc)
        reviews = []
        approvals = []
        cases = {}
        if user.role != "cleaner":
            for case, req, stay in s.execute(
                select(db.Escalation, Request, Room.stay)
                .options(joinedload(Request.clarification))
                .join_from(db.Escalation, Request)
                .join_from(Request, Room)
                .where(
                    scoped(Request.room),
                    (db.Escalation.decision == None) | (Request.stay == Room.stay),
                )
                .order_by(db.Escalation.created)
            ):
                cases[req.id] = case
                if not case.decision and user.role != "reception":
                    approvals.append(
                        {
                            "id": req.id,
                            "room": req.room,
                            "message": conversation(req),
                            "reason": case.reason,
                            "assigned": dispatched.get(req.id, []),
                            "previous": bool(req.stay and req.stay != stay),
                            "received": case.created.astimezone(db.zone).strftime(
                                "%d %b · %H:%M"
                            ),
                        }
                    )
        for req, stay in s.execute(
            select(Request, Room.stay)
            .options(joinedload(Request.clarification))
            .join(Room)
            .where(
                scoped(Request.room),
                (Request.stay == Room.stay) | (Request.status != "done"),
            )
            .order_by(Request.created.desc())
        ):
            current = bool(stay and req.stay == stay)
            case = cases.get(req.id)
            decision = (
                (
                    f"{case.decision} · {case.outcome}"
                    if case.decision
                    else "Awaiting manager decision"
                )
                if case
                else ""
            )
            if req.status == "review" or expired(req):
                reviews.append(
                    {
                        "id": req.id,
                        "room": req.room,
                        "message": conversation(req),
                        "reason": req.reason or "Processing interrupted.",
                        "current": current,
                        "decision": decision,
                        "assigned": dispatched.get(req.id, []),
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
                        "text": conversation(req),
                        "received": req.created.astimezone(db.zone).strftime(
                            "%d %b · %H:%M"
                        ),
                        "status": "review" if expired(req) else req.status,
                        "resolution": req.reason if req.status == "done" else "",
                        "decision": decision,
                    }
                )
        if user.role in ("cleaner", "reception"):
            reviews = []
            for room in rooms.values():
                if user.role == "reception":
                    room["outstanding"] = sum(
                        t["kind"] == "guest" for t in room["tasks"]
                    ) + sum(
                        m["status"] != "done"
                        or (m["id"] in cases and not cases[m["id"]].decision)
                        for m in room["messages"]
                    )
                room["messages"] = []
                if user.role == "cleaner":
                    room["tasks"] = [
                        t for t in room["tasks"] if t["cleaner"] == user.cleaner
                    ]
                else:
                    room["notes"] = []
                    room["tasks"] = [
                        t for t in room["tasks"] if t["kind"] == "turnover"
                    ]
        if user.role == "cleaner":
            rooms = {n: r for n, r in rooms.items() if r["tasks"]}
        return {
            "date": today,
            **({"team": list(team.values())} if user.role == "cleaner" else {}),
            "rooms": sorted(rooms.values(), key=lambda r: not r["arrival"]),
            "cleaners": [
                {
                    "id": c.id,
                    "name": c.name,
                    "onDuty": status == "On duty",
                    **(
                        {"openJobs": counts.get(c.id, 0)}
                        if number is not None and user.role in ("manager", "supervisor")
                        else {}
                    ),
                }
                for c, status in s.execute(
                    select(Cleaner, dispatch.Duty.status)
                    .outerjoin(dispatch.Duty)
                    .order_by(Cleaner.id)
                )
                if not user.cleaner or user.cleaner == c.id
            ],
            "reviews": reviews[::-1],
            "approvals": approvals,
        }


def transition(s, r, kind, at):
    info = s.get(db.StayInfo, r.stay) if r.stay else None
    if info:
        s.delete(info)
    if r.stay:
        for req in s.scalars(
            select(Request)
            .where(Request.stay == r.stay, Request.status == "waiting")
            .with_for_update()
        ):
            req.status = "review"
            req.reason = "Stay ended before the guest replied."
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
        db.balance(s)
    else:
        r.stay = uid()
        r.arrival = None
        r.status = "occupied"


class ArrivalUpdate(BaseModel, extra="forbid", strict=True):
    arrival: bool
    version: int
    day: Annotated[date, Field(strict=False)] | None = None


@app.patch("/api/rooms/{number}/arrival", dependencies=[allow("reception")])
def update_arrival(number: int, data: ArrivalUpdate):
    with Session(db.hotel()) as s, s.begin():
        r = lock(s, number, data.version)
        if r.status not in ("dirty", "ready"):
            conflict("Only dirty or ready rooms can have an expected arrival.")
        today = now().date()
        if data.day and (not data.arrival or data.day < today):
            raise HTTPException(422, "Choose today or a future date.")
        target = (data.day or today) if data.arrival else None
        if r.arrival != target:
            r.arrival = target
            r.version += 1
        return {"arrival": data.arrival}


class CheckIn(BaseModel, extra="forbid"):
    guestName: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True,
            min_length=1,
            max_length=60,
            pattern=r"^[^\p{C}\p{Zl}\p{Zp}]+$",
        ),
    ]


@app.post("/api/rooms/{number}/{action}", dependencies=[allow("reception")])
def change(
    number: int,
    action: Literal["checkout", "demo-checkin"],
    data: CheckIn | None = None,
    version: int | None = None,
):
    with Session(db.hotel()) as s, s.begin():
        r = lock(s, number, version)
        if r.status != ("occupied" if action == "checkout" else "ready"):
            conflict("Room status already changed.")
        if data and action != "demo-checkin":
            raise HTTPException(422, "Guest names are only accepted at check-in.")
        transition(s, r, action, now())
        if data:
            s.add(db.StayInfo(stay=r.stay, name=data.guestName, contact=""))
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


@app.patch("/api/tasks/{id}/assignee", dependencies=[allow("supervisor")])
def assign(id: int, data: Assignment, version: int | None = None):
    with Session(db.hotel()) as s, s.begin():
        task, _ = task_room(s, id, version)
        if not s.get(Cleaner, data.cleaner):
            raise HTTPException(404, "Cleaner not found.")
        s.execute(text("select pg_advisory_xact_lock(11283)"))
        duty = s.get(dispatch.Duty, data.cleaner)
        if duty and duty.status != "On duty":
            conflict("Choose an on-duty housekeeper.")
        if task.cleaner != data.cleaner:
            dispatch.move(s, task, data.cleaner, "Staff reassignment")
            progress = s.get(db.WorkStarted, task.id)
            if progress:
                s.delete(progress)
        task.cleaner = data.cleaner
        db.guest_update(s, task.source, "Assigned")
        return {"ok": True}


@app.post("/api/tasks/{id}/start")
def start_task(
    id: int, user: Annotated[db.Workspace, allow("cleaner")], version: int | None = None
):
    with Session(db.hotel()) as s, s.begin():
        task, _ = task_room(s, id, version)
        if not task.cleaner or (
            user.role == "cleaner" and user.cleaner != task.cleaner
        ):
            raise HTTPException(403, "Only start work assigned to you.")
        if s.get(db.WorkStarted, id):
            conflict("This task is already in progress.")
        s.execute(text("select pg_advisory_xact_lock(11283)"))
        duty = s.get(dispatch.Duty, task.cleaner)
        if duty and duty.status != "On duty":
            conflict("Start your shift first.")
        if s.scalar(
            select(Task.id)
            .join(db.WorkStarted)
            .where(Task.cleaner == task.cleaner, Task.closed.is_(None))
            .limit(1)
        ):
            conflict("Finish your current task before starting another.")
        dispatch.ticket(s, task).acknowledged = True
        s.add(db.WorkStarted(task=id))
        db.guest_update(s, task.source, "In progress")
        return {"status": "started"}


@app.post("/api/tasks/{id}/complete")
def complete(
    id: int,
    user: Annotated[db.Workspace, allow("cleaner", "supervisor")],
    version: int | None = None,
):
    with Session(db.hotel()) as s, s.begin():
        task, r = task_room(s, id, version)
        if user.role == "cleaner" and task.cleaner != user.cleaner:
            raise HTTPException(403, "Only complete work assigned to you.")
        if task.kind == "turnover":
            if r.status != "dirty":
                conflict("Room is no longer dirty.")
            r.status = "ready"
        task.closed = now()
        s.add(db.JobCompletion(task=task.id, role=user.role))
        return {
            "status": r.status,
            "moved": r.number if task.kind == "turnover" else None,
        }


@app.get("/api/history")
def job_history(
    user: Annotated[db.Workspace, allow("cleaner", "supervisor")],
    day: date | None = None,
    cleaner: int | None = None,
    days: Annotated[int, Query(ge=1, le=7)] = 1,
):
    if user.role == "cleaner":
        if cleaner is not None and cleaner != user.cleaner:
            raise HTTPException(403, "Only your own history is available.")
        cleaner = user.cleaner
    day = day or now().date()
    start = datetime.combine(day - timedelta(days=days - 1), time.min, tzinfo=db.zone)
    query = (
        select(
            Task,
            db.JobCompletion.role,
            db.WorkStarted.at,
            Cleaner.name,
            Request.created,
            dispatch.Ticket.opened,
        )
        .outerjoin(Request, Request.id == Task.source)
        .outerjoin(dispatch.Ticket, dispatch.Ticket.task == Task.id)
        .join(db.JobCompletion, db.JobCompletion.task == Task.id)
        .outerjoin(db.WorkStarted, db.WorkStarted.task == Task.id)
        .outerjoin(Cleaner, Cleaner.id == Task.cleaner)
        .where(Task.closed >= start, Task.closed < start + timedelta(days=days))
        .order_by(Task.closed.desc(), Task.id.desc())
    )
    if cleaner is not None:
        query = query.where(Task.cleaner == cleaner)
    with Session(db.hotel()) as s:
        return {
            "timezone": str(db.zone),
            "jobs": [
                {
                    "id": task.id,
                    "room": task.room,
                    "description": task.description,
                    "assignee": name,
                    **task_origin(task, user),
                    "completedBy": name if role == "cleaner" else role.capitalize(),
                    "started": began.astimezone(db.zone).strftime("%d %b %H:%M")
                    if began
                    else None,
                    "finished": task.closed.astimezone(db.zone).strftime("%H:%M"),
                    "date": task.closed.astimezone(db.zone).date(),
                    "waitSeconds": max(
                        0, int((task.closed - (received or opened)).total_seconds())
                    )
                    if received or opened
                    else None,
                    "seconds": int((task.closed - began).total_seconds())
                    if began
                    else None,
                }
                for task, role, began, name, received, opened in s.execute(query)
            ],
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


def save(s, req, r, result, *, processed: Literal["ai", "staff", "standard"]):
    for desc in result.tasks:
        s.add(
            Task(
                room=r.number,
                source=req.id,
                kind="guest",
                description=desc,
                origin=db.TaskOrigin(processed=processed),
            )
        )
    if result.tasks:
        db.balance(s)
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


class GuestReply(BaseModel, extra="forbid"):
    message: Line


class GuestMessage(GuestReply):
    id: UUID


@app.post("/api/guest", status_code=202)
def guest_request(
    data: GuestMessage, x_stay: Annotated[UUID, Header()], background: BackgroundTasks
):
    with Session(db.hotel()) as s:
        number = guest_room(s, x_stay).number
    return submit(Submission(**data.model_dump(), room=number), str(x_stay), background)


@app.post("/api/requests", dependencies=[allow("reception")])
def staff_request(data: Submission, background: BackgroundTasks, defer: bool = False):
    return submit(data, background=background if defer else None)


def reserve_submission(s, id):
    def count(start):
        return s.scalar(
            select(func.count())
            .select_from(db.SubmissionLog)
            .where(db.SubmissionLog.created >= start)
        )

    if count(now() - timedelta(minutes=1)) >= 20:
        raise HTTPException(429, "Too many messages. Please retry in a minute.")
    s.add(db.SubmissionLog(id=id))


def reserve_interpretation(key):
    with Session(db.engine) as s, s.begin():
        s.execute(text("select pg_advisory_xact_lock(11281)"))
        midnight = now().replace(hour=0, minute=0, second=0, microsecond=0)
        used = s.scalar(
            select(func.count())
            .select_from(db.InterpretationUsage)
            .where(db.InterpretationUsage.created >= midnight)
        )
        if used >= int(os.getenv("AI_DAILY_LIMIT", "100")) or s.get(
            db.InterpretationUsage, key
        ):
            return False
        s.add(db.InterpretationUsage(id=key))
        return True


def submit(
    data: Submission, stay: str | None = None, background: BackgroundTasks | None = None
):
    id = str(data.id)
    with Session(db.hotel()) as s, s.begin():
        s.execute(text("select pg_advisory_xact_lock(11281)"))
        prev = s.get(Request, id)
        if prev:
            if (
                prev.message != data.message
                or prev.room != data.room
                or (stay and prev.stay != stay)
            ):
                conflict("Submission ID already used.")
            return {"status": prev.status, "escalated": bool(s.get(db.Escalation, id))}
        r = lock(s, data.room, data.version)
        if stay and stay != r.stay:
            raise HTTPException(410, "This guest link has expired.")
        if r.status != "occupied":
            conflict("Choose an occupied room.")

        reserve_submission(s, id)
        request = Request(
            id=id, room=r.number, stay=r.stay, message=data.message, status="processing"
        )
        s.add(request)
        if stay:
            s.flush()
            s.add(db.GuestReceipt(source=id))
        standard = ai.standard_request(data.message)
        if standard:
            s.flush()
            save(s, request, r, standard, processed="standard")
            return {"status": "done", "escalated": False}
    # Confirm only after commit. Retries above never enqueue the same work twice.
    if background is not None:
        background.add_task(
            process_message, id, data.room, data.message, ask_guest=stay is not None
        )
        return {"status": "processing"}
    return process_message(id, data.room, data.message, ask_guest=False)


@app.post("/api/guest/{source}/reply", status_code=202)
def reply(
    source: UUID,
    data: GuestReply,
    x_stay: Annotated[UUID, Header()],
    background: BackgroundTasks,
):
    id = str(source)
    with Session(db.hotel()) as s, s.begin():
        s.execute(text("select pg_advisory_xact_lock(11281)"))
        room = guest_room(s, x_stay)
        number = room.number
        req = s.scalar(
            select(Request)
            .join(db.GuestReceipt)
            .where(Request.id == id, Request.stay == str(x_stay))
            .with_for_update()
        )
        if not req or not req.clarification:
            raise HTTPException(404, "Question not found for this stay.")
        turn = req.clarification
        if turn.reply is not None:
            if turn.reply != data.message:
                conflict("Already answered. Refresh your requests.")
            return {"status": req.status, "escalated": bool(s.get(db.Escalation, id))}
        if req.status != "waiting":
            conflict("This question is closed.")
        reserve_submission(s, "reply:" + id)
        message = ai.clarified_message(req.message, data.message)
        context = {
            "original": req.message,
            "question": turn.question,
            "reply": data.message,
        }
        turn.reply = data.message
        turn.replied = now()
        req.status = "processing"
    background.add_task(
        process_message, id, number, message, ask_guest=False, context=context
    )
    return {"status": "processing"}


def process_message(id, number, message, *, ask_guest, context=None):
    # Never hold a database connection during network inference.
    routine, followup, approval = ai.route(message)
    if (
        ask_guest
        and not approval
        and ai.UNCLEAR_REFERENCE.search(message)
        and not ai.COMPLAINT.search(message)
    ):
        routine, followup = message, ""
    result, reason = None, ""
    standard = ai.standard_request(routine) if routine and not context else None
    if standard:
        result = standard
    elif routine:
        if reserve_interpretation(("reply:" if context else "") + id):
            result, reason = ai.interpret(
                routine,
                ask_guest=ask_guest and not approval and not followup,
                context=context,
            )
        else:
            reason = "Daily AI limit reached."
    with Session(db.hotel()) as s, s.begin():
        r = lock(s, number)
        req = s.get(Request, id, with_for_update=True)
        if req.status == "processing":
            if approval:
                s.add(db.Escalation(source=id, reason=approval))
                db.guest_update(s, id, "With manager")
            if req.stay != r.stay:
                req.status = "review"
                req.reason = "Stay ended while processing."
            elif ask_guest and reason in ai.QUESTIONS.values():
                req.status = "waiting"
                req.clarification = db.Clarification(question=reason)
                r.version += 1
            else:
                if result:
                    save(s, req, r, result, processed="standard" if standard else "ai")
                else:
                    r.version += 1
                req.status = "review" if followup or reason else "done"
                if req.status == "review":
                    db.guest_update(s, id, "Under review")
                req.reason = " ".join(filter(None, [followup, reason]))
        return {"status": req.status, "escalated": bool(s.get(db.Escalation, id))}


class Escalate(BaseModel):
    reason: Line


@app.post("/api/requests/{id}/escalate", dependencies=[allow("supervisor")])
def escalate(id: str, data: Escalate):
    with Session(db.hotel()) as s, s.begin():
        req = s.get(Request, id, with_for_update=True)
        if not req:
            raise HTTPException(404, "Request not found.")
        if (req.status != "review" and not expired(req)) or s.get(db.Escalation, id):
            conflict("This request is no longer available for escalation.")
        s.add(db.Escalation(source=id, reason=data.reason))
        db.guest_update(s, id, "With manager")
        req.status = "done"
        req.reason = "Escalated · " + data.reason
        return {"status": "escalated"}


class Decision(BaseModel):
    decision: Literal["Approved", "Declined"]
    outcome: Line


@app.post("/api/requests/{id}/decision", dependencies=[allow()])
def decide(id: str, data: Decision):
    with Session(db.hotel()) as s, s.begin():
        case = s.get(db.Escalation, id, with_for_update=True)
        if not case:
            raise HTTPException(404, "Escalation not found.")
        if case.decision:
            conflict("A manager already decided this request.")
        case.decision = data.decision
        db.guest_update(s, id, "Manager reviewed")
        case.outcome = data.outcome
        return {"status": case.decision}


@app.post("/api/requests/{id}/resolve", dependencies=[allow("supervisor")])
def resolve(id: str, data: Resolution):
    with Session(db.hotel()) as s, s.begin():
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
        save(s, req, r, data, processed="staff")
        req.reason = data.reason
        return {"status": "done"}


class Booking(BaseModel):
    event_id: Line
    type: Literal["checkin", "checkout"]
    room: int
    occurred_at: AwareDatetime


@app.post("/api/booking-events", dependencies=[allow()])
def booking(data: Booking):
    with Session(db.hotel()) as s, s.begin():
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


RequestState = Literal[
    "",
    "Unresolved",
    "Needs review",
    "Awaiting guest",
    "Awaiting approval",
    "Processing",
    "In progress",
    "Pending work",
    "Resolved",
]
RequestSource = Literal["", "Guest link", "Staff", "Demo"]


def request_records(
    room: int | None = None,
    day: date | None = None,
    *,
    status: RequestState = "",
    source: RequestSource = "",
    q: str = "",
    page: int | None = None,
    bucket: str = "",
    counts: dict | None = None,
):
    # One row per message, even when it generated several tasks.
    work = (
        select(
            Task.source,
            func.bool_or(db.WorkStarted.task.is_not(None)).label("started"),
            func.min(dispatch.Ticket.due).label("due"),
            func.count().label("total"),
        )
        .outerjoin(db.WorkStarted, db.WorkStarted.task == Task.id)
        .outerjoin(dispatch.Ticket, dispatch.Ticket.task == Task.id)
        .where(Task.closed.is_(None), Task.source.is_not(None))
        .group_by(Task.source)
        .subquery()
    )
    receipt = db.GuestReceipt.source
    logged = db.SubmissionLog.id
    cutoff = now() - timedelta(minutes=1)
    stalled = (Request.status == "processing") & (
        func.coalesce(db.Clarification.replied, Request.created) < cutoff
    )
    states = {
        "Needs review": (Request.status == "review") | stalled,
        "Awaiting guest": Request.status == "waiting",
        "Processing": (Request.status == "processing") & ~stalled,
        "Awaiting approval": db.Escalation.source.is_not(None)
        & db.Escalation.decision.is_(None),
        "In progress": work.c.started.is_(True),
        "Pending work": work.c.started.is_(False),
    }
    sources = {
        "Guest link": receipt.is_not(None),
        "Staff": receipt.is_(None) & logged.is_not(None),
        "Demo": receipt.is_(None) & logged.is_(None),
    }
    category = sql_case(
        (work.c.due <= now(), "late"),
        (or_(states["Needs review"], states["Awaiting approval"]), "review"),
        (work.c.started.is_not(None), "work"),
        (or_(states["Awaiting guest"], states["Processing"]), "waiting"),
        else_="closed",
    )
    stmt = (
        select(
            Request,
            Room.stay,
            receipt,
            logged,
            db.Escalation,
            category,
            work.c.due,
            work.c.total,
            *states.values(),
        )
        .join(Room, Room.number == Request.room)
        .outerjoin(db.Clarification, db.Clarification.source == Request.id)
        .options(contains_eager(Request.clarification))
        .outerjoin(db.GuestReceipt, receipt == Request.id)
        .outerjoin(db.SubmissionLog, logged == Request.id)
        .outerjoin(db.Escalation, db.Escalation.source == Request.id)
        .outerjoin(work, work.c.source == Request.id)
        .where(Request.stay.is_not(None))
        .order_by(Request.created.desc(), Request.id)
    )
    if source:
        stmt = stmt.where(sources[source])
    if status in ("Unresolved", "Resolved"):
        pending = or_(*states.values())
        stmt = stmt.where(pending if status == "Unresolved" else ~pending)
    elif status:
        stmt = stmt.where(states[status])
    if q.strip():
        stmt = stmt.where(
            Request.message.icontains(q.strip(), autoescape=True)
            | db.Clarification.reply.icontains(q.strip(), autoescape=True)
        )
    if room is not None:
        stmt = stmt.where(Request.room == room)
    if day:
        start = datetime.combine(day, time.min, tzinfo=db.zone)
        stmt = stmt.where(
            Request.created >= start, Request.created < start + timedelta(days=1)
        )
    with Session(db.hotel()) as s:
        if counts is not None:
            grouped = (
                stmt.order_by(None)
                .with_only_columns(category.label("bucket"), maintain_column_froms=True)
                .subquery()
            )
            counts.update(
                dict(
                    s.execute(
                        select(grouped.c.bucket, func.count()).group_by(
                            grouped.c.bucket
                        )
                    ).all()
                )
            )
        if bucket:
            if bucket == "open":
                stmt = stmt.where(category != "closed")
            elif bucket != "all":
                stmt = stmt.where(category == bucket)
            stmt = stmt.order_by(None).order_by(
                sql_case(
                    (category == "late", 0),
                    (category == "review", 1),
                    (category == "work", 2),
                    (category == "waiting", 3),
                    else_=4,
                ),
                work.c.due.asc().nulls_last(),
                Request.created.desc(),
                Request.id,
            )
        if page is not None:
            stmt = stmt.offset(page * 20).limit(21)
        for req, stay, guest, submission, case, group, due, total, *flags in s.execute(
            stmt
        ):
            labels = [name for name, match in zip(states, flags, strict=True) if match]
            yield {
                "id": req.id,
                "room": req.room,
                "current": stay == req.stay,
                "message": req.message,
                "question": req.clarification.question if req.clarification else None,
                "reply": req.clarification.reply if req.clarification else None,
                "received": req.created.astimezone(db.zone).strftime("%Y-%m-%d %H:%M"),
                "receivedAt": req.created.timestamp(),
                "dueAt": due.timestamp() if due else None,
                "openTasks": total or 0,
                "bucket": group,
                "source": "Guest link" if guest else "Staff" if submission else "Demo",
                "states": labels or ["Resolved"],
                "outcome": f"{case.decision} - {case.outcome}"
                if case and case.decision
                else "",
            }


@app.get("/api/manager/requests", dependencies=[allow()])
def request_history(
    room: int | None = None,
    day: date | None = None,
    page: Annotated[int, Query(ge=0, le=100000)] = 0,
    status: RequestState = "",
    source: RequestSource = "",
    q: Annotated[str, Query(max_length=100)] = "",
    bucket: Literal[
        "", "all", "open", "review", "late", "work", "waiting", "closed"
    ] = "",
):
    counts = {}
    rows = list(
        request_records(
            room,
            day,
            status=status,
            source=source,
            q=q,
            page=page,
            bucket=bucket,
            counts=counts if bucket else None,
        )
    )
    return {
        "requests": rows[:20],
        "hasMore": len(rows) > 20,
        "timezone": str(db.zone),
        "counts": counts,
    }


class CleaningTarget(BaseModel, extra="forbid", strict=True):
    room: int
    task: int
    version: int


class Dispatch(BaseModel, extra="forbid"):
    targets: list[CleaningTarget] = Field(min_length=1, max_length=10)


@app.post("/api/manager/dispatch", dependencies=[allow()])
def prioritize_jobs(data: Dispatch):
    # Lock in room order. A stale batch must never change a later stay or partial list.
    with Session(db.hotel()) as s, s.begin():
        jobs = []
        for target in sorted(data.targets, key=lambda t: t.room):
            r = lock(s, target.room, target.version)
            task = s.get(Task, target.task)
            if (
                r.status != "dirty"
                or not task
                or task.room != r.number
                or task.kind != "turnover"
                or task.closed
                or s.get(db.WorkStarted, task.id)
                or s.get(db.CleaningPriority, task.id)
            ):
                conflict("This cleaning list changed.")
            s.add(db.CleaningPriority(task=task.id))
            r.version += 1
            jobs.append(task)
        if any(t.cleaner is None for t in jobs):
            db.balance(s, [t.id for t in jobs])
        names = {c.id: c.name for c in s.scalars(select(Cleaner))}
        if any(t.cleaner not in names for t in jobs):
            conflict("No housekeeper is available. Check the board.")
        return {
            "assignments": [{"room": t.room, "cleaner": names[t.cleaner]} for t in jobs]
        }


@app.post("/api/manager/chat")
def manager_chat(chat: manager.Chat, user: Annotated[db.Workspace, allow()]):
    at = now()
    with Session(db.engine) as s, s.begin():
        s.execute(text("select pg_advisory_xact_lock(11284)"))

        def usage(since):
            return s.scalar(
                select(func.count())
                .select_from(db.ChatUsage)
                .where(db.ChatUsage.created >= since)
            )

        if usage(at - timedelta(minutes=1)) >= 10:
            raise HTTPException(429, "Chat is busy. Try again in a minute.")
        if usage(at.replace(hour=0, minute=0, second=0, microsecond=0)) >= int(
            os.getenv("CHAT_DAILY_LIMIT", "100")
        ):
            raise HTTPException(
                429,
                "Today's chat limit has been reached. The room board is still available.",
            )
        s.add(db.ChatUsage())

    try:
        query = manager.classify(chat)
    except ai.PROVIDER_ERRORS:
        raise HTTPException(
            503,
            "I couldn't interpret that question. Try again or check the room board.",
        ) from None

    if query.topic in ("requests", "frequent"):
        day = (
            at.date() - timedelta(days=int(query.yesterday))
            if query.today or query.yesterday
            else None
        )
        records = list(request_records(query.room, day))
        return {
            "answer": manager.request_answer(query, records),
            "view": "Requests",
            "time": now().strftime("%H:%M"),
        }

    snapshot = board(user)
    if query.topic == "workload":
        with Session(db.hotel()) as s:
            working = set(
                s.scalars(
                    select(dispatch.Duty.cleaner).where(
                        dispatch.Duty.status == "On duty"
                    )
                )
            )
        snapshot["cleaners"] = [c for c in snapshot["cleaners"] if c["id"] in working]
        if not working:
            return {
                "answer": "Nobody is on duty. Open Team to update coverage.",
                "time": now().strftime("%H:%M"),
            }
    jobs = []
    if query.topic == "completed":
        day = snapshot["date"] - timedelta(days=int(query.yesterday))
        jobs = job_history(user, day)["jobs"]
    return {
        "answer": manager.answer(query, snapshot, jobs),
        "view": {
            "rooms": "Rooms",
            "workload": "Team",
            "completed": "Reports",
            "tasks": "Activity",
        }.get(query.topic),
        "roomStatus": query.status if query.topic == "rooms" else None,
        "targets": manager.cleaning_targets(query, snapshot),
        "time": now().strftime("%H:%M"),
    }


class DutyChange(BaseModel):
    status: Literal["On duty", "On break", "Off duty", "Absent"]


@app.post("/api/team/{cleaner}/duty")
def duty_change(
    cleaner: int,
    data: DutyChange,
    user: Annotated[db.Workspace, allow("supervisor", "cleaner")],
):
    if user.role == "cleaner" and user.cleaner != cleaner:
        raise HTTPException(403, "Choose your own shift.")
    with Session(db.hotel()) as s, s.begin():
        s.execute(text("select pg_advisory_xact_lock(11283)"))
        duty = s.get(dispatch.Duty, cleaner)
        if not duty:
            raise HTTPException(404, "Unknown housekeeper.")
        duty.status = data.status
        dispatch.dispatch(s)
    return {"ok": True}


@app.post("/api/tasks/{id}/acknowledge")
def acknowledge(id: int, user: Annotated[db.Workspace, allow("cleaner")]):
    with Session(db.hotel()) as s, s.begin():
        task, _ = task_room(s, id, None)
        if not task.cleaner or (
            user.role == "cleaner" and user.cleaner != task.cleaner
        ):
            raise HTTPException(403, "This assignment has changed.")
        dispatch.ticket(s, task).acknowledged = True
    return {"ok": True}


@app.get("/api/dispatch/tick")
def dispatch_tick(authorization: str = Header(default="")):
    secret = os.getenv("CRON_SECRET")
    if not secret or not secrets.compare_digest(authorization, "Bearer " + secret):
        raise HTTPException(403, "Scheduler authentication required.")
    run_dispatch()
    sample.cleanup()
    return {"ok": True}


def run_dispatch():
    with Session(db.hotel()) as s, s.begin():
        dispatch.dispatch(s)


@app.get("/api/operations")
def operations(
    user: Annotated[db.Workspace, allow("supervisor", "reception", "cleaner")],
    background: BackgroundTasks,
    activity: bool = False,
    compact: bool = False,
):
    db.refresh_arrivals(now().date())
    if os.getenv("VERCEL") or db.sample_schema.get():
        # The scheduled sweep remains the fallback when the dashboard is closed.
        background.add_task(dispatch.tick_if_due)
    with Session(db.hotel().execution_options(isolation_level="REPEATABLE READ")) as s:
        today = now().date()
        rooms = s.execute(
            select(Room.number, Room.status, Room.arrival, Room.version, Room.category)
        ).all()
        people = s.execute(select(Cleaner, dispatch.Duty).join(dispatch.Duty)).all()
        team = {
            c.id: {
                "id": c.id,
                "name": c.name,
                "floor": d.floor,
                "status": d.status,
                **({} if compact else {"jobs": []}),
            }
            for c, d in people
        }
        jobs = []
        work = (
            select(
                Task,
                dispatch.Ticket,
                db.WorkStarted.at,
                Room.version,
                db.CleaningPriority.task,
                Request.created,
            )
            .outerjoin(Request, Request.id == Task.source)
            .options(raiseload(Task.origin))
            .outerjoin(db.CleaningPriority, db.CleaningPriority.task == Task.id)
            .join(Room, Room.number == Task.room)
            .outerjoin(dispatch.Ticket, dispatch.Ticket.task == Task.id)
            .outerjoin(db.WorkStarted, db.WorkStarted.task == Task.id)
            .where(Task.closed.is_(None))
            .order_by(Task.id)
        )
        instructions = {}
        if user.role == "cleaner":
            work = work.where(Task.cleaner == user.cleaner)
            assigned_rooms = select(Task.room).where(
                Task.closed.is_(None), Task.cleaner == user.cleaner
            )
            for number, description in s.execute(
                select(Request.room, Note.description)
                .join(Note)
                .join(Room, Room.number == Request.room)
                .where(
                    Request.room.in_(assigned_rooms),
                    Request.stay == Room.stay,
                    (Note.expires.is_(None)) | (Note.expires >= today),
                )
            ):
                instructions.setdefault(number, []).append(description)
        for task, clock, started, version, priority, received in s.execute(work):
            job = {
                "id": task.id,
                "room": task.room,
                "turnover": task.kind == "turnover",
                "workType": work_type(task),
                "label": task.description
                if user.role != "reception"
                else team_label(task),
                "owner": task.cleaner,
                "started": started,
                "version": version,
                "priority": priority is not None,
                "instructions": instructions.get(task.room, []),
                "respondBy": clock.offered + dispatch.response_window()
                if clock and task.cleaner and not (clock.acknowledged or started)
                else None,
                "opened": received or (clock.opened if clock else None),
                "due": clock.due if clock else None,
                "ack": bool(clock and clock.acknowledged),
            }
            jobs.append(job)
            if not compact and task.cleaner in team:
                team[task.cleaner]["jobs"].append(job)
        # Cancelled work (including retired fixtures) should not flag staff.
        tracked = Task.closed.is_(None) | Task.id.in_(select(db.JobCompletion.task))
        changes = (
            []
            if user.role in ("cleaner", "reception")
            else [
                {
                    "room": room,
                    "reason": h.reason,
                    "previous": h.previous,
                    "owner": h.owner,
                    "at": h.at,
                }
                for h, room in s.execute(
                    select(dispatch.Handoff, Task.room)
                    .join(Task, Task.id == dispatch.Handoff.task)
                    .where(dispatch.Handoff.previous.is_not(None), tracked)
                    .order_by(dispatch.Handoff.id.desc())
                    .limit(12)
                )
            ]
        )
        completed = []
        completed_today = 0
        incoming = []
        if activity and user.role in ("manager", "supervisor"):
            incoming = [
                {"id": key, "room": room, "message": message[:100], "at": created}
                for key, room, message, created in s.execute(
                    select(Request.id, Request.room, Request.message, Request.created)
                    .join(Room, Room.number == Request.room)
                    .where(Request.stay == Room.stay)
                    .order_by(Request.created.desc(), Request.id.desc())
                    .limit(6)
                )
            ]
            midnight = datetime.combine(today, time.min, tzinfo=db.zone)
            completed_today = s.scalar(
                select(func.count())
                .select_from(Task)
                .join(db.JobCompletion)
                .where(
                    Task.closed >= midnight, Task.closed < midnight + timedelta(days=1)
                )
            )
            completed = [
                {
                    "id": t.id,
                    "room": t.room,
                    "label": team_label(t),
                    "at": t.closed,
                    "by": team[t.cleaner]["name"]
                    if role == "cleaner" and t.cleaner in team
                    else role.capitalize(),
                }
                for t, role in s.execute(
                    select(Task, db.JobCompletion.role)
                    .options(raiseload(Task.origin))
                    .join(db.JobCompletion, db.JobCompletion.task == Task.id)
                    .where(Task.closed >= midnight)
                    .order_by(Task.closed.desc(), Task.id.desc())
                    .limit(12)
                )
            ]
        if user.role in ("manager", "supervisor"):
            midnight = datetime.combine(today, time.min, tzinfo=db.zone)
            history = dispatch.Handoff
            for previous, count in s.execute(
                select(history.previous, func.count())
                .join(Task, Task.id == history.task)
                .where(
                    history.reason == "Response overdue",
                    history.at >= midnight,
                    tracked,
                )
                .group_by(history.previous)
            ):
                if previous in team:
                    team[previous]["timeouts"] = count
        scheduled = {}
        by_floor = {}
        statuses = {"dirty": 0, "ready": 0, "occupied": 0}
        occupied = {}
        # Group common labels once so room search needs no additional network call.
        directory = {}
        for number, status, arrival, version, category in rooms:
            if user.role != "cleaner":
                if arrival and arrival >= today:
                    scheduled[number] = arrival
                directory.setdefault((category, status, arrival == today), []).append(
                    number
                )
            if status == "occupied" and user.role in ("manager", "reception"):
                occupied[number] = version
            floor = number // 100
            counts = by_floor.setdefault(
                floor, {"floor": floor, "total": 0, "arriving": 0, "waiting": 0}
            )
            counts["total"] += 1
            statuses[status] = statuses.get(status, 0) + 1
            if arrival == today:
                counts["arriving"] += 1
                counts["waiting"] += int(status == "dirty")
        floors = sorted(by_floor)
        return {
            "reviews": s.scalar(
                select(func.count())
                .select_from(Request)
                .outerjoin(db.Clarification)
                .where(
                    (Request.status == "review")
                    | (
                        (Request.status == "processing")
                        & (
                            func.coalesce(db.Clarification.replied, Request.created)
                            < now() - timedelta(minutes=1)
                        )
                    )
                )
            )
            if user.role in ("manager", "supervisor")
            else 0,
            "approvals": s.scalar(
                select(func.count())
                .select_from(db.Escalation)
                .where(db.Escalation.decision.is_(None))
            )
            if user.role in ("manager", "supervisor")
            else 0,
            "completed": completed,
            "completedToday": completed_today,
            "timezone": str(db.zone),
            "date": today,
            "incoming": incoming,
            "scheduled": scheduled,
            "readiness": [by_floor[f] for f in floors],
            "statuses": statuses,
            "occupied": occupied,
            "directory": [
                {
                    "category": category,
                    "status": status,
                    "arrival": arrival,
                    "numbers": numbers,
                }
                for (category, status, arrival), numbers in directory.items()
            ],
            "total": len(rooms),
            "floors": floors,
            "arrivals": sum(row["waiting"] for row in by_floor.values()),
            "team": [
                p
                for p in team.values()
                if user.role != "cleaner" or p["id"] == user.cleaner
            ],
            "jobs": jobs,
            "changes": changes,
        }


@app.get("/api/inventory")
def inventory(
    user: Annotated[db.Workspace, allow("supervisor", "reception")],
    q: str = "",
    floor: int = 0,
    status: str = "",
    arrivals: bool = False,
    page: int = 0,
):
    with Session(db.hotel()) as s:
        query = select(Room)
        if q:
            query = query.where(Room.number.cast(String).contains(q))
        if floor:
            query = query.where(Room.number.between(floor * 100, floor * 100 + 99))
        if status:
            query = query.where(Room.status == status)
        if arrivals:
            query = query.where(Room.arrival == now().date())
        total = s.scalar(select(func.count()).select_from(query.subquery()))
        rooms = list(
            s.scalars(query.order_by(Room.number).offset(max(page, 0) * 20).limit(20))
        )
        cleaning = dict(
            s.execute(
                select(Task.room, db.WorkStarted.at)
                .outerjoin(db.WorkStarted)
                .where(
                    Task.room.in_([r.number for r in rooms]),
                    Task.kind == "turnover",
                    Task.closed.is_(None),
                )
            ).all()
        )
        return {
            "total": total,
            "rooms": [
                {
                    "number": r.number,
                    "status": r.status,
                    "category": r.category,
                    "arrival": r.arrival == now().date(),
                    "cleaning": cleaning.get(r.number) is not None,
                }
                for r in rooms
            ],
        }


dist = Path(__file__).resolve().parents[1] / "frontend/dist"
if dist.exists():

    @app.get("/guest/room-{number}", include_in_schema=False)
    def guest_room_page(number: int):
        return FileResponse(dist / "index.html")

    @app.get("/housekeeping/{profile}", include_in_schema=False)
    @app.get("/cleaner/{profile}", include_in_schema=False)
    def cleaner_profile(profile: str):
        return FileResponse(dist / "index.html")

    @app.get("/{workspace}", include_in_schema=False)
    def workspace(
        workspace: Literal[
            "housekeeping",
            "cleaner",
            "guest",
            "supervisor",
            "reception",
            "manager",
            "explanation",
        ],
    ):
        return FileResponse(dist / "index.html")

    app.mount("/", StaticFiles(directory=dist, html=True))
