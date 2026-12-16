from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend import ai, db, main


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("BUTLER_DEMO_SIZE", "10")
    schema = "test_" + uuid4().hex
    engine = db.engine
    with engine.begin() as con:
        con.execute(text(f"CREATE SCHEMA {schema}"))
    local = engine.execution_options(schema_translate_map={None: schema})
    monkeypatch.setattr(db, "engine", local)
    monkeypatch.setenv("AI_API_KEY", "")
    try:
        with TestClient(main.app) as c:
            c.headers["X-Workspace"] = c.get("/api/demo/manager").json()["token"]
            yield c
    finally:
        with engine.begin() as con:
            con.execute(text(f"DROP SCHEMA {schema} CASCADE"))


def room(c, n=101):
    rooms = c.get("/api/board").json()["rooms"]
    assert len(rooms) == 10
    return next(r for r in rooms if r["number"] == n)


def test_turnover(client):
    c = client
    url = "/api/rooms/101/checkout"
    assert c.post(url).is_success
    assert c.post(url).status_code == 409
    r = room(c)
    assert r["status"] == "dirty" and len(r["tasks"]) == 1
    url = f"/api/tasks/{r['tasks'][0]['id']}"
    assert c.patch(url + "/assignee", json={"cleaner": 1}).is_success
    assert room(c)["tasks"][0]["cleaner"] == 1
    assert c.post(url + "/complete").is_success
    assert c.post(url + "/complete").status_code == 409
    assert room(c)["status"] == "ready"
    assert c.post("/api/rooms/101/demo-checkin").is_success
    assert room(c)["status"] == "occupied"


def test_events(client):
    for id, kind, n, hour in [
        (1, "checkout", 101, 10),
        (1, "checkout", 101, 10),
        (2, "checkin", 102, 14),
        (3, "checkout", 102, 9),
    ]:
        assert client.post(
            "/api/booking-events",
            json={
                "event_id": f"e{id}",
                "type": kind,
                "room": str(n),
                "occurred_at": f"2027-01-10T{hour:02}:00:00Z",
            },
        ).is_success
    first = room(client)
    assert first["status"] == "dirty"
    assert [task["kind"] for task in first["tasks"]] == ["turnover"]
    assert room(client, 102)["status"] == "occupied"
    assert room(client, 102)["tasks"] == []


def test_priority_moves_later_room_ahead_of_lower_numbers(client):
    assert client.post("/api/rooms/101/checkout").is_success
    rooms = client.get("/api/board").json()["rooms"]
    assert [r["number"] for r in rooms if r["status"] == "dirty"] == [
        103,
        106,
        101,
        108,
    ]


def test_shift_handover_only_lists_unfinished_items(client, monkeypatch):
    data = {**request(), "message": "2 towels and a pillow"}
    monkeypatch.setattr(
        ai,
        "extract",
        lambda _: {"tasks": ["2 towels", "a pillow"], "notes": [], "review": False},
    )
    assert client.post("/api/requests", json=data).json()["status"] == "done"
    first, second = room(client)["tasks"]
    assert client.post(f"/api/tasks/{first['id']}/complete").is_success
    assert client.patch(
        f"/api/tasks/{second['id']}/assignee", json={"cleaner": 2}
    ).is_success
    assert client.post("/api/rooms/101/checkout").is_success
    clean = room(client)["tasks"][0]
    assert client.post(f"/api/tasks/{clean['id']}/complete").is_success
    assert client.post("/api/rooms/101/demo-checkin").is_success
    q = next(
        q for q in client.get("/api/board").json()["reviews"] if q["id"] == data["id"]
    )
    assert not q["current"] and q["message"] == data["message"]
    assert (
        "a pillow" in q["reason"]
        and "Noah Davis" in q["reason"]
        and "towels" not in q["reason"]
    )
    assert not room(client)["messages"] and not room(client)["tasks"]
    assert (
        client.post(
            f"/api/requests/{q['id']}/resolve", json={"tasks": ["a pillow"]}
        ).status_code
        == 409
    )
    assert client.post(
        f"/api/requests/{q['id']}/resolve", json={"reason": "Guest departed."}
    ).is_success


def test_stale_assignment_cannot_mark_ready(client):
    r = room(client, 103)
    base = f"/api/tasks/{r['tasks'][0]['id']}"
    assert client.patch(base + "/assignee", json={"cleaner": 2}).is_success
    assert (
        client.post(base + "/complete", params={"version": r["version"]}).status_code
        == 409
    )
    assert room(client, 103)["status"] == "dirty"


def test_conflicting_id_is_not_a_retry(client):
    event = {
        "event_id": "e1",
        "type": "checkout",
        "room": "101",
        "occurred_at": "2027-01-10T10:00:00Z",
    }
    assert client.post("/api/booking-events", json=event).is_success
    assert (
        client.post("/api/booking-events", json={**event, "room": "104"}).status_code
        == 409
    )
    assert room(client, 104)["status"] == "occupied"


def request():
    return {
        "room": 101,
        "message": "Hello, could we have Extra towels and also skip cleaning today",
        "id": str(uuid4()),
    }


@pytest.mark.parametrize("failure", ["missing", "timeout", "malformed", "checkout"])
def test_review(client, monkeypatch, failure):
    data = request()

    def provider(message):
        if failure == "timeout":
            raise TimeoutError()
        if failure == "checkout":
            client.post("/api/rooms/101/checkout")
        if failure == "malformed":
            return {}
        return extraction()

    if failure != "missing":
        monkeypatch.setattr(ai, "extract", provider)
    for _ in range(2):
        assert client.post("/api/requests", json=data).json()["status"] == "review"
    assert (
        len(
            [
                r
                for r in client.get("/api/board").json()["reviews"]
                if r["id"] == data["id"]
            ]
        )
        == 1
    )
    url = "/api/requests/" + data["id"] + "/resolve"
    if failure == "checkout":
        assert client.post(url, json={"tasks": ["Deliver towels"]}).status_code == 409
        return
    assert client.post(url, json={"tasks": ["Deliver towels"]}).is_success
    assert client.post(url, json={"tasks": ["Deliver towels"]}).status_code == 409
    assert len(room(client)["tasks"]) == 1


def extraction():
    return {
        "tasks": ["Extra towels"],
        "notes": ["skip cleaning today"],
        "review": False,
    }


def test_budget_ignores_seed_data(client, monkeypatch):
    monkeypatch.setenv("AI_DAILY_LIMIT", "1")
    monkeypatch.setattr(ai, "extract", lambda message: extraction())
    for status in ["done", "review"]:
        assert client.post("/api/requests", json=request()).json()["status"] == status


def test_history_distinguishes_repeated_messages(client):
    first, second = request(), request()
    for data in (first, second):
        assert client.post("/api/requests", json=data).json()["status"] == "review"
    assert client.post(
        "/api/requests/" + second["id"] + "/resolve", json={"reason": "Duplicate"}
    ).is_success
    latest, previous = room(client)["messages"]
    assert latest["resolution"] == "Duplicate" and latest["status"] == "done"
    assert previous["text"] == first["message"] and previous["status"] == "review"
    assert previous["received"] and not previous["resolution"]


def test_stale_stay(client):
    version = room(client)["version"]
    assert client.post("/api/rooms/101/checkout").is_success
    t = room(client)["tasks"][0]["id"]
    assert client.post(f"/api/tasks/{t}/complete").is_success
    assert client.post("/api/rooms/101/demo-checkin").is_success
    assert (
        client.post("/api/requests", json={**request(), "version": version}).status_code
        == 409
    )


def test_priority(client):
    rooms = client.get("/api/board").json()["rooms"]
    assert [r["number"] for r in rooms if r["status"] == "dirty"] == [103, 106, 108]
    assert [r["number"] for r in rooms if r["arrival"]] == [102, 103, 106]


def test_daily_demo_keeps_work_and_expires_instructions(client, monkeypatch):
    from datetime import timedelta

    before = room(client, 106)
    tomorrow = db.now() + timedelta(days=1)
    monkeypatch.setattr(main, "now", lambda: tomorrow)
    rooms = client.get("/api/board").json()["rooms"]
    arrivals = [r for r in rooms if r["arrival"]]
    assert len(arrivals) == 3 and all(r["status"] != "occupied" for r in arrivals)
    assert room(client, 106)["tasks"] == before["tasks"]
    assert not room(client, 105)["notes"]
    ready = next(r for r in arrivals if r["status"] == "ready")
    assert client.post(f"/api/rooms/{ready['number']}/demo-checkin").is_success
    assert not room(client, ready["number"])["arrival"]
    assert sum(r["arrival"] for r in client.get("/api/board").json()["rooms"]) == 2


def test_extract(client, monkeypatch):
    monkeypatch.setattr(ai, "extract", lambda message: extraction())
    assert client.post("/api/requests", json=request()).json()["status"] == "done"
    r = room(client)
    assert r["notes"] == ["skip cleaning today"]
    assert client.post(f"/api/tasks/{r['tasks'][0]['id']}/complete").is_success
    assert room(client)["status"] == "occupied"


def test_reset_only_in_isolated_test_schema(client):
    assert client.post("/api/rooms/101/checkout").is_success
    db.seed(reset_demo=True)
    client.headers["X-Workspace"] = client.get("/api/demo/manager").json()["token"]
    assert room(client)["status"] == "occupied"
    assert room(client)["tasks"] == []


def test_simultaneous_checkout(client):
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=2) as workers:
        responses = list(
            workers.map(lambda _: client.post("/api/rooms/101/checkout"), range(2))
        )
    assert sorted(r.status_code for r in responses) == [200, 409]
    assert len(room(client)["tasks"]) == 1


def identity(client, role):
    return {"X-Workspace": client.get("/api/demo/" + role).json()["token"]}


def test_four_role_handoff(client, monkeypatch):
    monkeypatch.setattr(ai, "extract", lambda _: extraction())
    supervisor = identity(client, "supervisor")
    desk = identity(client, "reception")
    cleaner = identity(client, "cleaner?cleaner=2")
    other = identity(client, "cleaner?cleaner=1")

    def view(headers):
        return client.get("/api/board", headers=headers).json()

    def get101(headers):
        return next(r for r in view(headers)["rooms"] if r["number"] == 101)

    stay = get101(desk)["guestLink"].split("#")[1]
    guest = {"X-Stay": stay, "X-Workspace": ""}
    assert client.get("/api/guest", headers=guest).json() == {
        "number": 101,
        "category": "Deluxe King",
        "history": [],
    }
    assert client.get("/api/board", headers=guest).status_code == 403
    data = request()
    assert client.post("/api/guest", headers=guest, json=data).status_code == 422
    del data["room"]
    for status in ("processing", "done"):
        response = client.post("/api/guest", headers=guest, json=data)
        assert response.status_code == 202 and response.json()["status"] == status
    assert "guestLink" not in get101(supervisor)
    assert get101(desk)["outstanding"] == 1 and not get101(desk)["messages"]
    assert (
        client.get("/api/guest", headers=guest).json()["history"][0]["status"]
        == "Assigned"
    )
    assert all(t["cleaner"] == 2 for r in view(cleaner)["rooms"] for t in r["tasks"])

    def assign_and_finish():
        (task,) = get101(supervisor)["tasks"]
        url = f"/api/tasks/{task['id']}"
        assert client.patch(
            url + "/assignee", headers=supervisor, json={"cleaner": 2}
        ).is_success
        assert client.post(url + "/complete", headers=other).status_code == 403
        r = get101(cleaner)
        assert (
            not r["messages"] and "guestLink" not in r and not view(cleaner)["reviews"]
        )
        if task["kind"] == "guest":
            assert r["notes"] == ["skip cleaning today"]
        assert client.post(url + "/start", headers=cleaner).is_success
        if task["kind"] == "guest":
            assert (
                client.get("/api/guest", headers=guest).json()["history"][0]["status"]
                == "In progress"
            )
        assert client.post(url + "/complete", headers=cleaner).is_success

    assign_and_finish()
    assert get101(desk)["status"] == "occupied"
    record = client.get("/api/guest", headers=guest).json()["history"][0]
    assert record["status"] == "Completed"
    assert record["completedAt"] >= record["createdAt"]
    assert [u["status"] for u in record["updates"]] == [
        "Assigned",
        "In progress",
        "Completed",
    ]
    assert client.post("/api/rooms/101/checkout", headers=desk).is_success
    assert get101(supervisor)["status"] == "dirty"
    assign_and_finish()
    assert get101(desk)["status"] == "ready"
    assert client.post("/api/rooms/101/demo-checkin", headers=desk).is_success
    assert client.get("/api/guest", headers=guest).status_code == 410
    assert client.post("/api/guest", headers=guest, json=data).status_code == 410
    assert get101(desk)["guestLink"] != "/guest/room-101#" + stay
    new = {"X-Stay": get101(desk)["guestLink"].split("#")[1]}
    assert not client.get("/api/guest", headers=new).json()["history"]


@pytest.mark.parametrize(
    "role", ["supervisor", "reception", "cleaner?cleaner=1", "anonymous"]
)
def test_workspace_boundaries(client, role):
    headers = identity(client, role) if role != "anonymous" else {"X-Workspace": ""}
    task = room(client, 103)["tasks"][0]["id"]
    if role != "reception":
        assert (
            client.post("/api/rooms/101/checkout", headers=headers).status_code == 403
        )
        assert (
            client.post("/api/requests", headers=headers, json=request()).status_code
            == 403
        )
    if role != "supervisor":
        assert (
            client.patch(
                f"/api/tasks/{task}/assignee", headers=headers, json={"cleaner": 2}
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/requests/example/resolve",
                headers=headers,
                json={"reason": "test"},
            ).status_code
            == 403
        )
        assert (
            client.post(f"/api/tasks/{task}/complete", headers=headers).status_code
            == 403
        )
    assert (
        client.post("/api/booking-events", headers=headers, json={}).status_code == 403
    )


def test_balance_parallel_and_manual_override(client, monkeypatch):
    from collections import Counter
    from concurrent.futures import ThreadPoolExecutor

    def workloads():
        return Counter(
            t["cleaner"]
            for r in client.get("/api/board").json()["rooms"]
            for t in r["tasks"]
        )

    assert workloads() == {1: 1, 2: 1, 3: 1, 4: 1}
    monkeypatch.setattr(ai, "extract", lambda _: extraction())
    with ThreadPoolExecutor(4) as pool:
        replies = list(
            pool.map(
                lambda n: client.post("/api/requests", json={**request(), "room": n}),
                [101, 104, 105, 110],
            )
        )
    assert all(r.is_success for r in replies)
    assert workloads() == {1: 2, 2: 2, 3: 2, 4: 2}
    task = room(client)["tasks"][0]
    owner = task["cleaner"]
    other = 1 + owner % 4
    assert client.patch(
        f"/api/tasks/{task['id']}/assignee", json={"cleaner": other}
    ).is_success
    assert client.post("/api/requests", json=request()).is_success
    assert [t["cleaner"] for t in room(client)["tasks"]] == [other, owner]
    assert client.post("/api/rooms/101/checkout").is_success
    assert room(client)["tasks"][0]["cleaner"] in range(1, 5)


def test_mixed_complaint_and_refund(client, monkeypatch):
    def extract(msg):
        assert msg == "fresh towels"
        return {"tasks": [msg], "notes": [], "review": False}

    monkeypatch.setattr(ai, "extract", extract)
    data = {
        **request(),
        "message": "My room was not cleaned yesterday. I want a refund and fresh towels.",
    }
    for _ in range(2):
        assert client.post("/api/requests", json=data).json() == {
            "status": "review",
            "escalated": True,
        }
    board = client.get("/api/board").json()
    (case,) = board["approvals"]
    assert case["assigned"] == ["fresh towels"] and case["message"] == data["message"]
    assert any(q["id"] == data["id"] for q in board["reviews"])
    assert len(room(client)["tasks"]) == 1
    base = "/api/requests/" + data["id"]
    assert client.post(
        base + "/resolve",
        headers=identity(client, "supervisor"),
        json={"reason": "Called guest"},
    ).is_success
    assert client.get("/api/board").json()["approvals"]
    assert client.post("/api/rooms/101/checkout").is_success
    assert client.get("/api/board").json()["approvals"][0]["previous"]
    assert client.post(
        base + "/decision", json={"decision": "Approved", "outcome": "Send to finance."}
    ).is_success
    assert any(
        q["id"] == data["id"] for q in client.get("/api/board").json()["reviews"]
    )


def test_escalation_permissions_and_decision(client):
    data = {**request(), "message": "The usual, please."}
    assert client.post("/api/requests", json=data).json()["status"] == "review"
    base = "/api/requests/" + data["id"]
    note = {"reason": "Needs a policy exception"}
    decision = {"decision": "Declined", "outcome": "Outside hotel policy"}
    supervisor = identity(client, "supervisor")
    for role in ("reception", "cleaner?cleaner=2"):
        assert (
            client.post(
                base + "/escalate", headers=identity(client, role), json=note
            ).status_code
            == 403
        )
    assert client.post(base + "/escalate", headers=supervisor, json=note).is_success
    assert (
        client.post(base + "/escalate", headers=supervisor, json=note).status_code
        == 409
    )
    assert (
        client.post(base + "/resolve", headers=supervisor, json=note).status_code == 409
    )
    for role in ("supervisor", "reception", "cleaner?cleaner=2"):
        headers = identity(client, role)
        assert (
            client.post(base + "/decision", headers=headers, json=decision).status_code
            == 403
        )
        if role != "supervisor":
            assert not client.get("/api/board", headers=headers).json()["approvals"]
    assert (
        client.post(base + "/decision", json={**decision, "outcome": "  "}).status_code
        == 422
    )
    assert client.post(base + "/decision", json=decision).is_success
    assert client.post(base + "/decision", json=decision).status_code == 409
    assert not client.get("/api/board").json()["approvals"]
    assert "Declined" in room(client)["messages"][0]["decision"]


def test_financial_request_never_becomes_task(client, monkeypatch):
    monkeypatch.setattr(ai, "extract", lambda _: pytest.fail("No automatic action"))
    for msg in [
        "Refund my stay",
        "Only send towels if my refund is approved",
        "Give me a free upgrade",
    ]:
        assert client.post("/api/requests", json={**request(), "message": msg}).json()[
            "escalated"
        ]
    assert not room(client)["tasks"]
    assert len(client.get("/api/board").json()["approvals"]) == 3


def test_guest_milestones_survive_fast_multi_task_updates(client, monkeypatch):
    monkeypatch.setattr(
        ai, "extract", lambda _: dict(tasks=["Towels", "water"], notes=[], review=False)
    )
    headers = {"X-Stay": room(client)["guestLink"].split("#")[1]}
    payload = {"id": str(uuid4()), "message": "Towels and water"}
    assert client.post("/api/guest", json=payload, headers=headers).status_code == 202

    def updates():
        return client.get("/api/guest", headers=headers).json()["history"][0]["updates"]

    tasks = room(client)["tasks"]
    assert len(tasks) == 2
    for task in tasks:
        url = f"/api/tasks/{task['id']}"
        assert client.post(url + "/start").is_success
        assert [u["status"] for u in updates()] == ["Assigned", "In progress"]
        assert client.post(url + "/complete").is_success
    log = updates()
    assert log == updates()
    assert [u["status"] for u in log] == ["Assigned", "In progress", "Completed"]
    assert log == sorted(log, key=lambda u: u["at"])


def test_manual_arrival(client, monkeypatch):
    desk = identity(client, "reception")
    url = "/api/rooms/108/arrival"
    before = room(client, 108)
    assert before["status"] == "dirty" and not before["arrival"]
    mark = {"arrival": True, "version": before["version"]}
    for role in ("supervisor", "cleaner?cleaner=1"):
        assert (
            client.patch(url, headers=identity(client, role), json=mark).status_code
            == 403
        )
    assert client.patch(url, headers=desk, json=mark).is_success
    marked = room(client, 108)
    assert marked["arrival"] and marked["tasks"] == before["tasks"]
    assert client.patch(url, json=mark).status_code == 409
    monkeypatch.setattr(
        ai,
        "structured",
        lambda *_: {"topic": "rooms", "status": "dirty", "arrivals": True},
    )

    def arrivals():
        reply = client.post("/api/manager/chat", json={"question": "Arrivals today?"})
        return [target["room"] for target in reply.json()["targets"]]

    assert 108 in arrivals()
    assert client.patch(
        url, json={"arrival": False, "version": marked["version"]}
    ).is_success
    assert 108 not in arrivals()
    assert client.patch(
        url, json={"arrival": True, "version": room(client, 108)["version"]}
    ).is_success
    task = before["tasks"][0]["id"]
    assert client.post(f"/api/tasks/{task}/complete").is_success
    ready = room(client, 108)
    assert ready["status"] == "ready" and ready["arrival"]
    assert client.post("/api/rooms/108/demo-checkin", headers=desk).is_success
    occupied = room(client, 108)
    assert not occupied["arrival"]
    assert (
        client.patch(
            url, json={"arrival": True, "version": occupied["version"]}
        ).status_code
        == 409
    )


def test_arrival_checkin_and_expiry(client):
    desk = identity(client, "reception")
    incoming = room(client, 102)
    assert incoming["arrival"] and "reservation" not in incoming
    url = "/api/rooms/102/demo-checkin?version=" + str(incoming["version"])
    assert client.post(url, headers=desk).is_success
    assert client.post(url, headers=desk).status_code == 409
    current = room(client, 102)
    assert current["status"] == "occupied" and not current["arrival"]
    assert "reservation" not in current
    stay = current["guestLink"].split("#")[1]
    assert client.post("/api/rooms/102/checkout", headers=desk).is_success
    assert client.get("/api/guest", headers={"X-Stay": stay}).status_code == 410


def test_progress_and_reassignment(client):
    task = room(client, 104)["tasks"][0]
    owner = task["cleaner"]
    other = 1 if owner != 1 else 2
    worker = identity(client, f"cleaner?cleaner={owner}")
    wrong = identity(client, f"cleaner?cleaner={other}")
    url = f"/api/tasks/{task['id']}"

    def team_job():
        team = client.get("/api/board", headers=wrong).json()["team"]
        assert client.get("/api/demo/cleaner").json()["team"] == team
        for person in team:
            for job in person["jobs"]:
                if job["id"] == task["id"]:
                    assert set(job) == {"id", "room", "label", "started", "priority"}
                    return person["id"], job["started"]

    assert team_job() == (owner, False)
    assert client.post(url + "/start", headers=wrong).status_code == 403
    assert client.post(url + "/start", headers=worker).is_success
    assert team_job() == (owner, True)
    assert client.post(url + "/start", headers=worker).status_code == 409
    assert room(client, 104)["tasks"][0]["started"]
    assert client.patch(url + "/assignee", json={"cleaner": other}).is_success
    assert room(client, 104)["tasks"][0]["started"] is None
    assert team_job() == (other, False)
    assert client.post(url + "/start", headers=wrong).is_success
    assert client.post(url + "/complete", headers=wrong).is_success
    assert team_job() is None
    done = client.get("/api/demo/cleaner").json()["completed"]
    (entry,) = [job for job in done if job["id"] == task["id"]]
    assert set(entry) == {"id", "room", "label", "owner", "finished"}
    assert (
        entry["owner"]
        == client.get("/api/board", headers=wrong).json()["cleaners"][0]["name"]
    )
    assert (
        entry["finished"]
        == client.get("/api/history", headers=wrong).json()["jobs"][0]["finished"]
    )
    assert room(client, 104)["completed"][0]["id"] == task["id"]
    assert client.post(url + "/start", headers=wrong).status_code == 409
    assert client.post("/api/rooms/104/checkout").is_success
    assert "completed" not in room(client, 104)


def test_history_scope_filters_and_checkout(client):
    supervisor = identity(client, "supervisor")
    worker = identity(client, "cleaner?cleaner=1")
    other = identity(client, "cleaner?cleaner=2")
    history = "/api/history"
    assert client.get(history, headers=identity(client, "reception")).status_code == 403
    assert client.get(history, headers={"X-Workspace": ""}).status_code == 403
    assert client.get(history + "?cleaner=2", headers=worker).status_code == 403
    # A checkout abandons a guest delivery. It never becomes a completion.
    assert client.post("/api/rooms/104/checkout").is_success
    assert client.get(history).json()["jobs"] == []
    task = room(client, 104)["tasks"][0]
    url = f"/api/tasks/{task['id']}"
    assert client.patch(
        url + "/assignee", headers=supervisor, json={"cleaner": 1}
    ).is_success
    assert client.post(url + "/start", headers=worker).is_success
    assert client.post(url + "/complete", headers=worker).is_success
    assert client.post(url + "/complete", headers=worker).status_code == 409
    assert client.post("/api/rooms/104/demo-checkin").is_success
    assert room(client, 104).get("completed", []) == []
    today = db.now().date().isoformat()
    data = client.get(
        history + "?day=" + today + "&cleaner=1", headers=supervisor
    ).json()
    assert data == client.get(history).json()
    personal = client.get(history, headers=worker).json()
    assert personal["jobs"] == [
        {k: v for k, v in job.items() if k != "origin"} for job in data["jobs"]
    ]
    assert data["jobs"][0]["origin"]["processed"] is None
    (job,) = data["jobs"]
    assert (
        job["id"] == task["id"]
        and job["completedBy"] == job["assignee"] == "Maya Patel"
    )
    assert job["started"] and job["seconds"] >= 0
    assert client.get(history, headers=other).json()["jobs"] == []
    assert client.get(history + "?cleaner=2").json()["jobs"] == []
    assert client.get(history + "?day=2000-01-01").json()["jobs"] == []


def test_history_midnight_and_staff_completion(client, monkeypatch):
    from datetime import datetime

    task = room(client, 106)["tasks"][0]
    monkeypatch.setattr(main, "now", lambda: datetime(2026, 5, 3, 0, 1, tzinfo=db.zone))
    assert client.post(
        f"/api/tasks/{task['id']}/complete", headers=identity(client, "supervisor")
    ).is_success
    assert not client.get("/api/history?day=2026-05-02").json()["jobs"]
    (job,) = client.get("/api/history?day=2026-05-03").json()["jobs"]
    assert job["completedBy"] == "Supervisor" and job["assignee"] == "Maya Patel"
    assert job["finished"] == "00:01" and job["seconds"] is None


def test_chat_manager_only_and_no_guest_data(client, monkeypatch):
    url = "/api/manager/chat"
    data = {"question": "Which rooms should be cleaned next?"}
    for role in ("supervisor", "reception", "cleaner?cleaner=1"):
        assert (
            client.post(url, headers=identity(client, role), json=data).status_code
            == 403
        )
    assert client.post(url, headers={"X-Workspace": ""}, json=data).status_code == 403
    assert client.post(url, json={"question": " "}).status_code == 422
    assert (
        client.post(
            url, json={"question": "test", "previous": ["a", "b", "c"]}
        ).status_code
        == 422
    )

    def classify(message, prompt, schema):
        import json

        assert json.loads(message) == {**data, "previous": []}
        return dict(
            topic="rooms",
            room=None,
            cleaner=None,
            status="dirty",
            arrivals=None,
            yesterday=None,
        )

    monkeypatch.setattr(ai, "structured", classify)
    before = client.get("/api/board").json()
    result = client.post(url, json=data)
    assert (
        result.json()["answer"]
        == "Rooms 103, 106, and 108 need cleaning.\nRooms 103 and 106 have guests arriving today, so I’d prioritize them."
    )
    assert before == client.get("/api/board").json()
    assert "guestLink" not in result.text


def test_chat_answers_and_limits(client, monkeypatch):
    url = "/api/manager/chat"

    def ask(topic, **changes):
        query = dict(
            topic=topic,
            room=None,
            cleaner=None,
            status=None,
            arrivals=False,
            yesterday=False,
        )
        query.update(changes)
        monkeypatch.setattr(ai, "structured", lambda *_: query)
        return client.post(
            url, json={"question": "Test", "previous": ["rooms"]}
        ).json()["answer"]

    assert "Maya Patel" in ask("workload")
    assert "110" in ask("review")
    assert "Extra towels" in ask("tasks", room=104)
    assert "1 room with an arrival today" in ask("rooms", arrivals=True, status="ready")
    assert "I can help" in ask("unsupported")
    task = room(client, 104)["tasks"][0]
    assert client.post(f"/api/tasks/{task['id']}/complete").is_success
    assert "Extra towels" in ask("completed")
    assert "find any" in ask("completed", yesterday=True)
    monkeypatch.setenv("CHAT_DAILY_LIMIT", "7")
    assert client.post(url, json={"question": "Another?"}).status_code == 429
    assert client.get("/api/board").is_success


def test_chat_unavailable(client, monkeypatch):
    url = "/api/manager/chat"
    assert client.post(url, json={"question": "summary"}).status_code == 503
    monkeypatch.setattr(ai, "structured", lambda *_: {"topic": "delete"})
    assert client.post(url, json={"question": "delete everything"}).status_code == 503
    assert len(client.get("/api/board").json()["rooms"]) == 10


def test_manager_request_history(client, monkeypatch):
    url = "/api/manager/requests"
    for role in ("supervisor", "reception", "cleaner?cleaner=1"):
        assert client.get(url, headers=identity(client, role)).status_code == 403
    stay = room(client)["guestLink"].split("#")[1]
    guest = {"X-Stay": stay, "X-Workspace": ""}
    assert client.get(url, headers=guest).status_code == 403
    monkeypatch.setattr(ai, "extract", lambda _: extraction())
    data = request()
    del data["room"]
    for _ in range(2):
        assert client.post("/api/guest", headers=guest, json=data).is_success

    def rows(**params):
        response = client.get(url, params={"room": 101, **params})
        assert stay not in response.text
        return response.json()["requests"]

    assert not rows(day="2000-01-01")
    (row,) = rows(day=db.now().date())
    assert row["message"] == data["message"] and row["source"] == "Guest link"
    assert row["states"] == ["Pending work"] and row["current"]
    task = room(client)["tasks"][0]
    path = f"/api/tasks/{task['id']}"
    assert client.post(path + "/start").is_success
    assert rows()[0]["states"] == ["In progress"]
    assert client.post(path + "/complete").is_success
    assert rows()[0]["states"] == ["Resolved"]
    assert client.post("/api/requests", json=request()).is_success
    assert rows()[0]["source"] == "Staff"
    assert client.post("/api/rooms/101/checkout").is_success
    old, done = rows()
    assert not old["current"] and old["states"] == ["Needs review"]
    assert not done["current"] and done["states"] == ["Resolved"]
    base = f"/api/requests/{old['id']}"
    assert client.post(base + "/escalate", json={"reason": "Please advise"}).is_success
    assert rows()[0]["states"] == ["Awaiting approval"]
    assert client.post(
        base + "/decision", json={"decision": "Approved", "outcome": "Follow up"}
    ).is_success
    assert rows()[0]["states"] == ["Resolved"] and "Approved" in rows()[0]["outcome"]


def test_request_reports(client, monkeypatch):
    def ask(**filters):
        def classify(message, *_):
            assert "extra towels" not in message
            return {"topic": "requests", **filters}

        monkeypatch.setattr(ai, "structured", classify)
        return client.post("/api/manager/chat", json={"question": "History?"}).json()[
            "answer"
        ]

    assert "Could you bring extra towels?" in ask(room=104)
    assert "3 requests" in ask(today=True)
    assert "find any" in ask(yesterday=True)
    result = ask(unresolved=True)
    assert "Room 105" not in result and "Room 110" in result and "Room 104" in result
    assert "Towels" in ask(topic="frequent")


@pytest.mark.parametrize(
    "answer,expected",
    [
        ("Two extra towels", "done"),
        ("Same as yesterday", "review"),
        ("Late checkout", "done"),
        ("I'm not sure", "review"),
    ],
)
def test_guest_clarifies_once(client, monkeypatch, answer, expected):
    def extract(message, context=None):
        clear = message == "Two extra towels"
        return {
            "review": not clear,
            "tasks": [message] if clear else [],
            "notes": [],
            "clarification": "none" if clear else "service",
        }

    monkeypatch.setattr(ai, "extract", extract)

    def guest(n):
        return {"X-Stay": room(client, n)["guestLink"].split("#")[1], "X-Workspace": ""}

    headers = guest(101)
    source = str(uuid4())
    data = {"message": "Can I have the usual?", "id": source}
    url = f"/api/guest/{source}/reply"
    for status in ("processing", "waiting"):
        response = client.post("/api/guest", headers=headers, json=data)
        assert response.status_code == 202 and response.json()["status"] == status

    def history():
        return client.get("/api/guest", headers=headers).json()["history"]

    (item,) = history()
    assert item["canReply"] and item["question"] == ai.QUESTIONS["service"]
    assert not room(client)["tasks"]
    assert not any(
        r["id"] == source for r in client.get("/api/board").json()["reviews"]
    )

    def record():
        return client.get("/api/manager/requests?room=101").json()["requests"][0]

    assert record()["states"] == ["Awaiting guest"]
    assert (
        client.post(url, headers=guest(104), json={"message": answer}).status_code
        == 404
    )
    assert client.post(url, headers=headers, json={"message": " "}).status_code == 422
    for status in ("processing", expected):
        assert (
            client.post(url, headers=headers, json={"message": answer}).json()["status"]
            == status
        )
    assert (
        client.post(url, headers=headers, json={"message": "Other"}).status_code == 409
    )
    (item,) = history()
    assert (
        not item["canReply"]
        and item["reply"] == answer
        and item["message"] == data["message"]
    )
    assert record()["reply"] == answer
    if expected == "review":
        reviews = client.get(
            "/api/board", headers=identity(client, "supervisor")
        ).json()["reviews"]
        (review,) = [r for r in reviews if r["id"] == source]
        assert answer in review["message"] and data["message"] in review["message"]
        assert not room(client)["tasks"]
    elif answer == "Late checkout":
        assert item["status"] == "With manager" and record()["states"] == [
            "Awaiting approval"
        ]
    else:
        (task,) = room(client)["tasks"]
        assert task["description"] == answer and task["cleaner"]
        assert item["status"] == "Assigned"


def test_cleaning_time_reply_uses_whole_exchange(client, monkeypatch):
    import json

    original = "can you clean my room at 5?"
    answer = "i want it as 5 AM"
    calls = []

    def provider(message, prompt, schema):
        calls.append(message)
        if message == original:
            return {"review": True, "tasks": [], "notes": [], "clarification": "time"}
        return {
            "review": False,
            "tasks": ["clean my room at 5 AM"],
            "notes": [],
            "clarification": "none",
        }

    monkeypatch.setattr(ai, "structured", provider)
    headers = {"X-Stay": room(client)["guestLink"].split("#")[1]}
    key = str(uuid4())
    assert (
        client.post(
            "/api/guest", headers=headers, json={"id": key, "message": original}
        ).status_code
        == 202
    )
    assert (
        client.post(
            f"/api/guest/{key}/reply", headers=headers, json={"message": answer}
        ).status_code
        == 202
    )
    assert len(calls) == 2
    assert json.loads(calls[1]) == {
        "original": original,
        "question": ai.QUESTIONS["time"],
        "reply": answer,
        "candidate": "can you clean my room at 5 AM?",
    }
    (job,) = room(client)["tasks"]
    assert job["description"] == "clean my room at 5 AM" and job["cleaner"]
    assert not any(r["id"] == key for r in client.get("/api/board").json()["reviews"])


def test_guest_saved_before_ai_and_retry_is_safe(client, monkeypatch):
    from fastapi import BackgroundTasks

    key = room(client)["guestLink"].split("#")[1]
    headers = {"X-Stay": key}
    data = {"id": str(uuid4()), "message": "Two towels after dinner"}
    queued = []
    monkeypatch.setattr(
        BackgroundTasks,
        "add_task",
        lambda self, fn, *a, **kw: queued.append((fn, a, kw)),
    )
    for _ in range(2):
        assert client.post("/api/guest", headers=headers, json=data).status_code == 202

    def status():
        return client.get("/api/guest", headers=headers).json()["history"][0]["status"]

    assert status() == "Processing"
    (job,) = queued
    fn, args, kwargs = job
    fn(*args, **kwargs)  # The test provider has no key.
    assert status() == "Under review"
    assert not room(client)["tasks"]


def test_unanswered_guest_checkout(client, monkeypatch):
    monkeypatch.setattr(
        ai,
        "extract",
        lambda _: {"review": True, "tasks": [], "notes": [], "clarification": "time"},
    )
    headers = {"X-Stay": room(client)["guestLink"].split("#")[1]}
    data = {"id": str(uuid4()), "message": "Towels at 5"}
    assert (
        client.post("/api/guest", headers=headers, json=data).json()["status"]
        == "processing"
    )
    assert client.post("/api/rooms/101/checkout").is_success
    assert (
        client.post(
            f"/api/guest/{data['id']}/reply",
            headers=headers,
            json={"message": "Towels at 5 PM"},
        ).status_code
        == 410
    )
    (row,) = client.get("/api/manager/requests?room=101").json()["requests"]
    assert row["states"] == ["Needs review"] and not row["current"]
    assert row["question"] == ai.QUESTIONS["time"]


def test_task_badges(client, monkeypatch):
    supervisor = identity(client, "supervisor")
    assert (
        "origin" not in room(client, 104)["tasks"][0]
        or room(client, 104)["tasks"][0]["origin"]["processed"] is None
    )
    monkeypatch.setattr(ai, "extract", lambda _: extraction())
    assert client.post("/api/requests", json=request()).json()["status"] == "done"

    def check(processed, assignment):
        for headers in (supervisor, {}):
            rooms = client.get("/api/board", headers=headers).json()["rooms"]
            (task,) = next(r for r in rooms if r["number"] == 101)["tasks"]
            assert task["origin"] == {"processed": processed, "assignment": assignment}
        return task

    task = check("ai", "auto")
    path = f"/api/tasks/{task['id']}"
    owner = task["cleaner"]
    assert client.patch(path + "/assignee", json={"cleaner": owner}).is_success
    check("ai", "auto")
    assert client.patch(
        path + "/assignee", headers=supervisor, json={"cleaner": owner % 4 + 1}
    ).is_success
    changed = check("ai", "reassigned")
    assert client.post(path + "/complete").is_success
    assert (
        client.get("/api/history", headers=supervisor).json()["jobs"][0]["origin"]
        == changed["origin"]
    )
    assert room(client)["completed"][0]["origin"] == changed["origin"]
    data = {**request(), "message": "The usual please"}
    assert client.post("/api/requests", json=data).json()["status"] == "review"
    assert client.post(
        f"/api/requests/{data['id']}/resolve",
        headers=supervisor,
        json={"tasks": ["Fresh towels"]},
    ).is_success
    check("staff", "auto")


def test_name_is_scoped_to_current_stay(client):
    desk = identity(client, "reception")
    url = "/api/rooms/102/demo-checkin"
    for name in ("   ", "x" * 61, "Asha\nOther"):
        assert (
            client.post(url, headers=desk, json={"guestName": name}).status_code == 422
        )
    assert client.post(url, headers=desk, json={"guestName": "  Asha  "}).is_success
    info = room(client, 102)
    assert info["guestName"] == "Asha" and "Asha" not in info["guestLink"]
    assert info["guestLink"].startswith("/guest/room-102#")
    stay = info["guestLink"].split("#")[1]
    assert "Asha" in client.get("/api/board", headers=desk).text
    for role in ("supervisor", "cleaner?cleaner=1"):
        assert (
            "Asha" not in client.get("/api/board", headers=identity(client, role)).text
        )
    assert (
        client.get("/api/guest", headers={"X-Stay": stay}).json()["guestName"] == "Asha"
    )
    other = room(client)["guestLink"].split("#")[1]
    assert "Asha" not in client.get("/api/guest", headers={"X-Stay": other}).text
    assert client.post("/api/rooms/102/checkout").is_success
    with main.Session(db.engine) as s:
        assert s.get(db.StayInfo, stay) is None
    assert client.get("/api/guest", headers={"X-Stay": stay}).status_code == 410
    task = room(client, 102)["tasks"][0]
    assert client.post(f"/api/tasks/{task['id']}/complete").is_success
    assert client.post(url, json={"guestName": "Meera"}).is_success
    assert room(client, 102)["guestName"] == "Meera"
    assert "Asha" not in client.get("/api/board").text


def test_dispatch_pending_cleaning(client, monkeypatch):
    def ask(**filters):
        monkeypatch.setattr(
            ai,
            "structured",
            lambda *_: {"topic": "rooms", "status": "dirty", **filters},
        )
        return client.post(
            "/api/manager/chat", json={"question": "What should we clean next?"}
        ).json()["targets"]

    url = "/api/manager/dispatch"
    targets = ask()
    assert sorted(t["room"] for t in targets) == [103, 106, 108]
    assert ask(room=101) == []
    assert ask(topic="unsupported") == []
    assert len(ask(arrivals=True)) == 2
    first = ask(room=103)
    assert len(first) == 1
    for role in ("reception", "supervisor", "cleaner?cleaner=1"):
        assert (
            client.post(
                url, headers=identity(client, role), json={"targets": first}
            ).status_code
            == 403
        )
    assert client.post(url, json={"targets": first}).is_success
    assert client.post(url, json={"targets": first}).status_code == 409
    r = room(client, 103)
    assert r["status"] == "dirty" and len(r["tasks"]) == 1 and r["tasks"][0]["priority"]
    remaining = ask()
    assert len(remaining) == 2
    assert client.post(url, json={"targets": remaining}).is_success
    assert ask() == []
    assert client.get("/api/history").json()["jobs"] == []
    assert client.post(f"/api/tasks/{first[0]['task']}/complete").is_success
    assert room(client, 103)["status"] == "ready"


def test_dispatch_rejects_stale_batch_and_guest_tasks(client):
    def target(n):
        r = room(client, n)
        return {"room": n, "task": r["tasks"][0]["id"], "version": r["version"]}

    url = "/api/manager/dispatch"
    a, b = target(103), target(108)
    assert client.post(f"/api/tasks/{b['task']}/start").is_success
    for bad in (b, target(108), target(104), a):
        assert client.post(url, json={"targets": [a, bad]}).status_code == 409
        assert not room(client, 103)["tasks"][0]["priority"]
    with main.Session(db.engine) as s, s.begin():
        s.get(db.Task, a["task"]).cleaner = None
    assert client.post(url, json={"targets": [a]}).is_success
    assert room(client, 103)["tasks"][0]["cleaner"]


def test_shift_dispatch_and_inventory(client):
    from datetime import timedelta

    from sqlalchemy.orm import Session

    from backend import dispatch

    summary = client.get("/api/operations").json()
    job = next(job for job in summary["jobs"] if job["owner"])
    owner, key = job["owner"], job["id"]
    with Session(db.engine) as s, s.begin():
        clock = dispatch.ticket(s, s.get(db.Task, key))
        due = clock.due
        clock.offered = db.now() - timedelta(minutes=20)
        dispatch.dispatch(s)
    moved = next(
        j for j in client.get("/api/operations").json()["jobs"] if j["id"] == key
    )
    assert moved["owner"] != owner and moved["owner"]
    assert moved["due"] == due.isoformat()
    assert (
        client.post(
            f"/api/tasks/{key}/start",
            headers=identity(client, f"cleaner?cleaner={owner}"),
        ).status_code
        == 403
    )
    assert client.post(f"/api/tasks/{key}/start").is_success
    assert client.post(
        f"/api/team/{moved['owner']}/duty", json={"status": "Off duty"}
    ).is_success
    after = client.get("/api/operations").json()
    assert next(j for j in after["jobs"] if j["id"] == key)["owner"] == moved["owner"]
    assert after["changes"]
    assert next(p for p in after["team"] if p["id"] == owner)["timeouts"] == 1
    assert client.get("/api/inventory?q=103").json()["total"] == 1
    assert (
        client.post(
            f"/api/team/{owner}/duty",
            headers=identity(client, "reception"),
            json={"status": "Absent"},
        ).status_code
        == 403
    )


def test_standard_requests_bypass_model_and_budget(client, monkeypatch):
    monkeypatch.setattr(
        ai, "structured", lambda *_: pytest.fail("Unexpected model call")
    )
    monkeypatch.setenv("AI_DAILY_LIMIT", "0")
    headers = {"X-Stay": room(client)["guestLink"].split("#")[1]}
    data = {
        "id": str(uuid4()),
        "message": "Please bring two bottles of water and extra towels, and skip cleaning today.",
    }
    for _ in range(2):
        assert client.post("/api/guest", json=data, headers=headers).is_success
    current = room(client)
    assert [j["description"] for j in current["tasks"]] == [
        "two bottles of water",
        "extra towels",
    ]
    assert all(j["origin"]["processed"] == "standard" for j in current["tasks"])
    assert "skip cleaning today" in current["notes"]
    assert (
        client.post(
            "/api/requests", json={**request(), "message": "Water bottle"}
        ).json()["status"]
        == "done"
    )
    assert client.post(
        "/api/manager/chat", json={"question": "Which rooms need cleaning?"}
    ).is_success
    for msg in [
        "No towels",
        "Towels or soap",
        "Water at 5",
        "Two towels if possible",
        "Towels for room 412",
    ]:
        assert ai.standard_request(msg) is None


def test_guest_shortcuts_keep_room_occupied(client, monkeypatch):
    monkeypatch.setattr(ai, "structured", lambda *_: pytest.fail("Unexpected AI call"))
    headers = {"X-Stay": room(client)["guestLink"].split("#")[1]}
    data = {
        "id": str(uuid4()),
        "message": "Water bottle, and extra towels, and clean my room, and two pillows",
    }
    assert (
        client.post("/api/guest", json=data, headers=headers).json()["status"] == "done"
    )
    tasks = room(client)["tasks"]
    assert [t["description"] for t in tasks] == [
        "Water bottle",
        "extra towels",
        "Clean my room",
        "two pillows",
    ]
    for task in tasks:
        assert task["kind"] == "guest" and task["cleaner"]
        assert client.post(f"/api/tasks/{task['id']}/complete").is_success
    assert room(client)["status"] == "occupied"
    assert (
        client.get("/api/guest", headers=headers).json()["history"][0]["status"]
        == "Completed"
    )
    for msg in (
        "Clean my room at 5",
        "Don't clean my room",
        "Clean my room and skip cleaning today",
    ):
        assert ai.standard_request(msg) is None


def test_room_detail_scope_and_workload(client):
    board = client.get("/api/board").json()
    detail = client.get("/api/board?number=104").json()
    assert detail["rooms"] == [r for r in board["rooms"] if r["number"] == 104]
    assert all(r["room"] == 104 for r in detail["reviews"] + detail["approvals"])
    for c in detail["cleaners"]:
        assert c["openJobs"] == sum(
            t["cleaner"] == c["id"] for r in board["rooms"] for t in r["tasks"]
        )
    assert client.get("/api/board?number=9999").json()["rooms"] == []
    task = room(client, 103)["tasks"][0]
    assert client.post(f"/api/tasks/{task['id']}/start").is_success
    assert client.get("/api/inventory?q=103").json()["rooms"][0]["cleaning"]


def test_batch_assignment_and_floor_totals(client, monkeypatch):
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from backend import dispatch

    summary = client.get("/api/operations").json()
    assert sum(summary["statuses"].values()) == summary["total"] == 10
    assert sum(f["waiting"] for f in summary["readiness"]) == summary["arrivals"]
    assert all(0 <= f["waiting"] <= f["arriving"] <= f["total"] for f in summary["readiness"])

    monkeypatch.setenv("BUTLER_DEMO_SIZE", "500")
    with Session(db.engine) as s, s.begin():
        duties = list(s.scalars(select(dispatch.Duty).order_by(dispatch.Duty.cleaner)))
        for i, d in enumerate(duties):
            d.status = "On duty" if i < 2 else "Off duty"
            d.floor = 1
        for task in s.scalars(select(db.Task)):
            task.cleaner = None
        batch = [db.Task(room=101, kind="guest", description="Extra towels") for _ in range(6)]
        s.add_all(batch)
        s.flush()
        s.add(dispatch.Handoff(task=batch[0].id, previous=duties[0].cleaner, owner=None, reason="Response overdue"))
        db.balance(s, [t.id for t in batch])
        owners = [t.cleaner for t in batch]
        assert owners[0] == duties[1].cleaner
        assert owners.count(duties[0].cleaner) == owners.count(duties[1].cleaner) == 3


def test_activity_feed_access(client):
    summary = client.get("/api/operations").json()
    assert summary["incoming"] == []
    url = "/api/operations?activity=true"
    assert client.get(url).json()["incoming"]
    assert client.get(url, headers=identity(client,"supervisor")).json()["incoming"]
    for role in ("reception","cleaner?cleaner=1"):
        feed = client.get(url, headers=identity(client, role)).json()
        assert feed["incoming"] == feed["completed"] == []


def test_staff_quick_log(client, monkeypatch):
    occupied = client.get("/api/operations").json()["occupied"]
    assert "101" in occupied and "103" not in occupied
    assert not client.get("/api/operations", headers=identity(client,"supervisor")).json()["occupied"]
    url = "/api/requests?defer=true"
    calls = []
    monkeypatch.setattr(main, "process_message", lambda *args, **kwargs: calls.append(kwargs))
    body = {"id":str(uuid4()), "room":101, "version":occupied["101"], "message":"Extra towels"}
    assert client.post(url, json=body).json()["status"] == "done"
    assert client.post(url, json=body).json()["status"] == "done"
    assert not calls
    body["id"] = str(uuid4())
    assert client.post(url, json=body).status_code == 409
    body.update(version=room(client)["version"],message="Can you help me with something unusual?")
    assert client.post(url, json=body).json()["status"] == "processing"
    assert calls == [{"ask_guest":False}]


def test_manager_inbox_pages_and_filters(client):
    from sqlalchemy.orm import Session

    url = "/api/manager/requests"
    with Session(db.engine) as s, s.begin():
        stay = s.get(db.Room,101).stay
        for i in range(25):
            s.add(db.Request(id=str(uuid4()), room=101, stay=stay, status="review" if i%2 else "done", message=f"Order {i} 100%"))
    def records(**filters):
        return client.get(url, params={"room":101,**filters}).json()
    first, second = records(), records(page=1)
    assert first["hasMore"] and not second["hasMore"]
    assert len(first["requests"]) == 20
    assert len({r["id"] for r in first["requests"] + second["requests"]}) == 25
    assert len(records(status="Needs review", q="ORDER", source="Demo")["requests"]) == 12
    assert len(records(status="Resolved", q="%")["requests"]) == 13
    assert not records(source="Staff")["requests"]
    assert not records(q="_")["requests"]
    assert client.get(url,params={"page":-1}).status_code == 422


def test_directory_matches_inventory(client):
    data = client.get("/api/operations").json()
    rooms = {n:(group["status"],group["category"],group["arrival"]) for group in data["directory"] for n in group["numbers"]}
    inventory = client.get("/api/inventory").json()["rooms"]
    assert rooms == {r["number"]:(r["status"],r["category"],r["arrival"]) for r in inventory}
    assert not client.get("/api/operations", headers=identity(client,"cleaner?cleaner=1")).json()["directory"]


def test_chat_large_room_list():
    from backend.manager import room_list
    assert room_list(range(101, 601)) == "500 rooms (including 101, 102, 103)"


def test_compact_operations_preserves_assignments_and_role_scope(client):
    for headers in ({}, identity(client, "cleaner?cleaner=1")):
        normal = client.get("/api/operations", headers=headers).json()
        compact = client.get("/api/operations?compact=true", headers=headers).json()
        assert compact["jobs"] == normal["jobs"]
        for person in normal["team"]:
            assert person.pop("jobs") == [
                job for job in compact["jobs"] if job["owner"] == person["id"]
            ]
        assert compact["team"] == normal["team"]


def test_simulation_preserves_manual_work(client, monkeypatch):
    from datetime import timedelta
    from backend import simulation
    from sqlalchemy.orm import Session
    from sqlalchemy import select

    monkeypatch.setenv("BUTLER_DEMO_SIZE", "500")
    base = "/api/manager/simulation/"
    assert (
        client.post(base + "reset", headers=identity(client, "supervisor")).status_code
        == 403
    )
    initial = db.now()

    def advance(seconds):
        monkeypatch.setattr(db, "now", lambda: initial + timedelta(seconds=seconds))
        simulation.tick()
        return client.get("/api/operations").json()["jobs"]

    jobs = advance(0)
    samples = [j for j in jobs if j["simulated"]]
    assert len(samples) == 3
    key = samples[0]["id"]
    assert client.post(f"/api/tasks/{key}/start").is_success
    assert client.post(base + "pause").is_success
    later = advance(3600)
    assert not any(j["started"] for j in later if j["simulated"])
    assert client.post(base + "resume").is_success
    assert not any(j["started"] for j in advance(3611) if j["simulated"])
    assert any(j["started"] for j in advance(3670) if j["simulated"])
    advance(4700)
    assert client.post(base + "pause").is_success
    assert client.post(base + "reset").is_success
    remaining = advance(4800)
    assert not any(j["simulated"] for j in remaining)
    assert any(j["id"] == key and j["started"] for j in remaining)
    assert client.post(base + "resume").is_success
    assert len([j for j in advance(4801) if j["simulated"]]) == 3
    tomorrow = advance(90000)
    assert any(j["id"] == key and j["started"] for j in tomorrow)
    assert len([j for j in tomorrow if j["simulated"]]) == 3
    assert client.post(f"/api/tasks/{key}/complete").is_success
    with Session(db.engine) as s:
        assert (
            s.scalar(select(db.JobCompletion.role).where(db.JobCompletion.task == key))
            == "manager"
        )


def test_simulation_claim_and_completion(client, monkeypatch):
    from datetime import timedelta
    from backend import simulation

    monkeypatch.setenv("BUTLER_DEMO_SIZE", "500")
    initial = db.now()

    def advance(seconds):
        monkeypatch.setattr(db, "now", lambda: initial + timedelta(seconds=seconds))
        simulation.tick()
        return [
            j for j in client.get("/api/operations").json()["jobs"] if j["simulated"]
        ]

    first = advance(0)
    assert len(advance(0)) == len(first) == 3
    assert all(j["ack"] and not j["started"] for j in advance(50))
    assert client.post("/api/tasks/" + str(first[-1]["id"]) + "/acknowledge").is_success
    assert len(advance(62)) == 2
    assert all(j["started"] for j in advance(85))
    assert first[1]["id"] not in {j["id"] for j in advance(310)}
    assert first[0]["id"] not in {j["id"] for j in advance(1000)}
    report = client.get("/api/history").json()["jobs"]
    assert any(j["completedBy"] == "Simulation" for j in report)
    assert client.post("/api/manager/simulation/reset").is_success
    assert any(
        j["id"] == first[-1]["id"] and not j["simulated"]
        for j in client.get("/api/operations").json()["jobs"]
    )


def test_legacy_cleanup_is_scoped(client, monkeypatch):
    from datetime import datetime
    from backend import simulation, dispatch
    from sqlalchemy.orm import Session

    monkeypatch.setenv("BUTLER_DEMO_SIZE", "500")
    monkeypatch.setenv("VERCEL_ENV", "production")
    with Session(db.engine) as s, s.begin():
        task = s.get(db.Task, 3)
        dispatch.ticket(s, task).opened = datetime.fromisoformat(
            "2026-12-16T18:23:49.882345+05:30"
        )
        clock = dispatch.ticket(s, s.get(db.Task, 4))
        clock.opened = datetime.fromisoformat("2026-12-16T18:23:49.889928+05:30")
        clock.acknowledged = True
    simulation.tick("pause")
    with Session(db.engine) as s:
        assert s.get(db.Task, 3).closed
        assert s.get(db.Room, 108).status == "ready"
        assert not s.get(db.Task, 4).closed
        assert not s.get(db.JobCompletion, 3)
    with Session(db.engine) as s, s.begin():
        s.add(dispatch.Handoff(task=3, previous=1, owner=2, reason="Response overdue"))
    snapshot = client.get("/api/operations").json()
    assert not snapshot["changes"]
    assert not any(p.get("timeouts") for p in snapshot["team"])


def test_delayed_demo_handoff_and_pause(client, monkeypatch):
    from datetime import timedelta
    from backend import simulation, dispatch
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    monkeypatch.setenv("BUTLER_DEMO_SIZE", "500")
    simulation.tick()
    with Session(db.engine) as s, s.begin():
        sample = s.scalar(select(simulation.Sample))
        sample.delay = True
        task = sample.task
        owner = s.get(db.Task, task).cleaner
    simulation.tick("pause")
    initial = db.now()
    monkeypatch.setattr(db, "now", lambda: initial + timedelta(minutes=6))
    main.run_dispatch()
    with Session(db.engine) as s:
        assert s.get(db.Task, task).cleaner == owner
    simulation.tick("resume")
    monkeypatch.setattr(db, "now", lambda: initial + timedelta(minutes=12))
    main.run_dispatch()
    with Session(db.engine) as s:
        assert s.get(db.Task, task).cleaner != owner
        assert s.scalar(
            select(dispatch.Handoff.id).where(
                dispatch.Handoff.task == task,
                dispatch.Handoff.reason == "Response overdue",
            )
        )
