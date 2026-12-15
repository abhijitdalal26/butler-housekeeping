from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend import ai, db, main


@pytest.fixture
def client(monkeypatch):
    schema = "test_" + uuid4().hex
    engine = db.engine
    with engine.begin() as con:
        con.execute(text(f"CREATE SCHEMA {schema}"))
    local = engine.execution_options(schema_translate_map={None: schema})
    monkeypatch.setattr(db, "engine", local)
    monkeypatch.setenv("AI_API_KEY", "")
    try:
        with TestClient(main.app) as c:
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
        "message": "Extra towels and skip cleaning today",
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
