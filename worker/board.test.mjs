import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { init, run } from "./board.mjs";
import { validate, interpret } from "./ai.mjs";

function hotel() {
  const db = new DatabaseSync(":memory:");
  const sql = (statement, ...args) => db.prepare(statement).all(...args);
  init(sql);
  const call = (...args) => run(sql, ...args);
  const board = () => call("GET board");
  const room = (n) => board().rooms.find((r) => r.number === n);
  return { call, board, room, sql };
}
test("Butler booking feed handles duplicate and late events", () => {
  const { call, room } = hotel();
  const send = (event_id, type, room, time) =>
    call("POST booking-events", {
      event_id,
      type,
      room,
      occurred_at: "2027-01-10T" + time + ":00:00Z",
    }).status;
  assert.equal(send("e1", "checkout", "101", "10"), "dirty");
  assert.equal(send("e1", "checkout", "101", "10"), "duplicate");
  assert.equal(send("e2", "checkin", "102", "14"), "occupied");
  assert.equal(send("e3", "checkout", "102", "09"), "stale");
  assert.equal(room(101).status, "dirty");
  assert.deepEqual(
    room(101).tasks.map((t) => t.kind),
    ["turnover"],
  );
  assert.equal(room(102).status, "occupied");
  assert.throws(() => send("e1", "checkout", "102", "10"), /ID already used/);
});
test("arrivals lead, assignment persists and stale completion is rejected", () => {
  const { board, room, call, sql } = hotel();
  assert.equal(board().rooms.length, 10);
  assert.deepEqual(
    board()
      .rooms.slice(0, 3)
      .map((r) => r.number),
    [102, 103, 106],
  );
  const r = room(103),
    url = "tasks/" + r.tasks[0].id;
  call("PATCH " + url + "/assignee", { cleaner: 2 }, r.version);
  init(sql);
  assert.equal(room(103).tasks[0].cleaner, 2);
  assert.throws(
    () => call("POST " + url + "/complete", {}, r.version),
    /Room changed/,
  );
  call("POST " + url + "/complete", {}, room(103).version);
  assert.equal(room(103).status, "ready");
});
test("deduplicated request, checkout handover, next guest isolation", () => {
  const { board, room, call } = hotel();
  const id = crypto.randomUUID(),
    message = "two towels and soap",
    req = { id, message, room: 101 };
  assert.equal(call("POST requests", req).infer, message);
  assert.equal(call("POST requests", req).status, "processing");
  const path = "requests/" + id + "/resolve";
  call("INTERNAL " + path, { tasks: ["two towels", "soap"], notes: [] });
  assert.equal(call("POST requests", req).status, "done");
  const [first, last] = room(101).tasks;
  call("POST tasks/" + first.id + "/complete");
  assert.equal(room(101).status, "occupied");
  call("PATCH tasks/" + last.id + "/assignee", { cleaner: 2 });
  call("POST rooms/101/checkout");
  const q = board().reviews.find((v) => v.id === id);
  assert.match(q.reason, /soap \(Noah Davis\)/);
  assert.doesNotMatch(q.reason, /towels/);
  call("POST tasks/" + room(101).tasks[0].id + "/complete");
  call("POST rooms/101/demo-checkin");
  assert.throws(() => call("POST " + path, { tasks: ["soap"] }), /stay ended/);
  assert.deepEqual(room(101).messages, []);
  call("POST " + path, { reason: "Guest departed." });
  assert.ok(!board().reviews.some((v) => v.id === id));
});
test("provider failure preserves original for manual resolution", async () => {
  const { board, room, call } = hotel();
  const id = crypto.randomUUID(),
    message = "Towels please",
    path = "requests/" + id + "/resolve";
  call("POST requests", { id, message, room: 101 });
  call("INTERNAL " + path, await interpret(message, {}));
  assert.equal(board().reviews.find((v) => v.id === id).message, message);
  call("POST " + path, { tasks: ["Towels"] });
  assert.equal(room(101).tasks[0].description, "Towels");
});
test("review omitted clauses, inventions and negative tasks", () => {
  const message = "Can I have extra towels, and please skip cleaning today.";
  const parse = (tasks, notes = []) =>
    validate(message, { tasks, notes, review: false });
  assert.equal(parse(["extra towels"]), null);
  assert.equal(parse(["sheets"], ["skip cleaning today"]), null);
  assert.equal(parse(["extra towels", "skip cleaning today"]), null);
  assert.deepEqual(parse(["extra towels"], ["skip cleaning today"]), {
    tasks: ["extra towels"],
    notes: ["skip cleaning today"],
  });
});
