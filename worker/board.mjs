const cleaners = ["Maya Patel", "Noah Davis", "Elena Rossi", "Sam Lee"].map(
  (name, i) => ({ name, id: i + 1 }),
);
const dateFmt = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  dateStyle: "short",
});
const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const day = (ts = Date.now()) => dateFmt.format(ts);
function check(ok, detail = "Please check your entries.", status = 422) {
  if (!ok) throw Object.assign(new Error(detail), { status });
}
function line(x) {
  check(typeof x === "string" && x.trim() && x.trim().length <= 800);
  return x.trim();
}
function lines(xs = []) {
  check(Array.isArray(xs) && xs.length <= 12);
  return xs.map(line);
}
function task(state, r, description, source = null, cleaner = null) {
  r.tasks.push({
    id: ++state.seq,
    description,
    source,
    cleaner,
    kind: source ? "guest" : "turnover",
  });
}
function seed(sql) {
  const state = {
    seq: 0,
    date: day(),
    rooms: Array.from("ordoodrdro", (s, i) => ({
      number: 101 + i,
      status: { o: "occupied", d: "dirty", r: "ready" }[s],
      category: [
        "Deluxe King",
        "Superior Twin",
        "Classic Queen",
        "Junior Suite",
      ][i % 4],
      version: 1,
      arrival: [1, 2, 5].includes(i),
      stay: s === "o" ? crypto.randomUUID() : null,
      changed: 0,
      tasks: [],
      notes: [],
    })),
  };
  for (const [i, c] of [
    [2, null],
    [5, 1],
    [7, 3],
  ])
    task(state, state.rooms[i], "Clean room", null, c);
  for (const [i, message] of [
    [3, "Could you bring extra towels?"],
    [4, "Please skip cleaning today"],
    [9, "Could I have the same as yesterday?"],
  ]) {
    const r = state.rooms[i],
      id = crypto.randomUUID();
    sql(
      "INSERT INTO requests VALUES (?,?,?,?,?,?,?,0)",
      id,
      r.number,
      r.stay,
      message,
      Date.now(),
      i === 9 ? "review" : "done",
      i === 9 ? "The guest hasn't specified what they need." : "",
    );
    if (i === 3) task(state, r, "Extra towels", id);
    if (i === 4)
      r.notes.push({ description: "Skip cleaning today", expires: day() });
  }
  return state;
}
export function init(sql) {
  sql("CREATE TABLE IF NOT EXISTS board(id INTEGER PRIMARY KEY,data TEXT)");
  sql(
    "CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,room INTEGER,kind TEXT,at INTEGER)",
  );
  sql(
    "CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,room INTEGER,stay TEXT,message TEXT,created INTEGER,status TEXT,reason TEXT,guest INTEGER)",
  );
  sql("CREATE INDEX IF NOT EXISTS received ON requests(created)");
  if (!sql("SELECT id FROM board").length)
    sql("INSERT INTO board VALUES(1,?)", JSON.stringify(seed(sql)));
}
function refresh(state) {
  if (state.date === day()) return;
  state.date = day();
  for (const r of state.rooms) {
    r.arrival = false;
    r.notes = r.notes.filter((n) => !n.expires || n.expires >= state.date);
  }
  for (const [status, count] of [
    ["dirty", 2],
    ["ready", 1],
  ]) {
    const group = state.rooms.filter((r) => r.status === status);
    for (let i = 0; i < Math.min(count, group.length); i++)
      group[(i + Number(state.date.slice(-2))) % group.length].arrival = true;
  }
}
function view(sql, state) {
  const rooms = state.rooms.map((r) => ({
    ...r,
    notes: r.notes.map((n) => n.description),
    messages: [],
  }));
  const reviews = [];
  for (const q of sql(
    "SELECT * FROM requests WHERE status!='done' OR stay IN (" +
      rooms.map(() => "?").join(",") +
      ") ORDER BY created",
    ...rooms.map((r) => r.stay),
  )) {
    const { room, id, message, created } = q,
      r = rooms.find((v) => v.number === room);
    const current = !!r.stay && r.stay === q.stay,
      received = timeFmt.format(created);
    const status = expired(q) ? "review" : q.status;
    if (status === "review")
      reviews.push({
        id,
        room,
        message,
        received,
        current,
        previous: !!q.stay && !current,
        reason: q.reason || "Processing interrupted.",
      });
    if (current)
      r.messages.unshift({
        id,
        text: message,
        received,
        status,
        resolution: status === "done" ? q.reason : "",
      });
  }
  return {
    rooms: rooms
      .sort((a, b) => Number(b.arrival) - Number(a.arrival))
      .map(({ stay, changed, tasks, ...room }) => ({
        ...room,
        tasks: tasks.map(({ source, ...task }) => task),
      })),
    reviews,
    cleaners,
    date: state.date,
  };
}
function expired(q) {
  return q.status === "processing" && Date.now() - q.created > 60000;
}
function transition(sql, state, r, kind, at) {
  const handover = new Map();
  for (const t of r.tasks) {
    if (!t.source) continue;
    const name = cleaners.find((c) => c.id === t.cleaner)?.name ?? "Unassigned";
    handover.set(t.source, [
      ...(handover.get(t.source) ?? []),
      t.description + " (" + name + ")",
    ]);
  }
  for (const [id, items] of handover)
    sql(
      "UPDATE requests SET status='review', reason=? WHERE id=?",
      "Unfinished at departure — " + items.join(", "),
      id,
    );
  r.changed = at;
  r.version++;
  r.tasks = [];
  r.notes = [];
  if (kind === "checkout") {
    r.status = "dirty";
    r.stay = null;
    task(state, r, "Clean room");
  } else {
    r.stay = crypto.randomUUID();
    r.status = "occupied";
    r.arrival = false;
  }
  return { status: r.status, moved: r.number };
}
function booking(sql, state, r, b) {
  const id = line(b.event_id),
    kind = b.type,
    at = Date.parse(b.occurred_at);
  check(
    ["checkin", "checkout"].includes(kind) &&
      Number.isFinite(at) &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d.*(?:Z|[+-]\d\d:\d\d)$/.test(b.occurred_at),
    "Use a booking type and timestamp with time zone.",
  );
  const [prev] = sql("SELECT * FROM events WHERE id=?", id);
  if (prev) {
    check(
      prev.room === r.number && prev.kind === kind && prev.at === at,
      "Event ID already used.",
      409,
    );
    return { status: "duplicate" };
  }
  sql("INSERT INTO events VALUES(?,?,?,?)", id, r.number, kind, at);
  if (at === r.changed && (r.status === "occupied") !== (kind === "checkin")) {
    sql(
      "INSERT INTO requests VALUES(?,?,NULL,?,?,'review',?,0)",
      crypto.randomUUID(),
      r.number,
      "Conflicting booking event: " + kind,
      Date.now(),
      "Check booking history before acting.",
    );
    return { status: "review" };
  }
  if (at <= r.changed) return { status: "stale" };
  return transition(sql, state, r, kind, at);
}
function begin(sql, r, b) {
  const message = line(b.message);
  check(
    typeof b.id === "string" &&
      /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(b.id),
    "Supply a request UUID.",
  );
  const [prev] = sql("SELECT * FROM requests WHERE id=?", b.id);
  if (prev) {
    check(
      prev.message === message && prev.room === r.number,
      "Submission ID already used.",
      409,
    );
    return { status: expired(prev) ? "review" : prev.status };
  }
  guard(r, b.version);
  check(r.status === "occupied", "Choose an occupied room.", 409);
  const now = Date.now(),
    start = Date.parse(day(now) + "T00:00:00+05:30");
  const count = (after) =>
    sql(
      "SELECT COUNT(*) AS n FROM requests WHERE guest=1 AND created>=?",
      after,
    )[0].n;
  check(
    count(now - 60000) < 20,
    "Too many messages. Please retry in a minute.",
    429,
  );
  const capped = count(start) >= 100;
  sql(
    "INSERT INTO requests VALUES(?,?,?,?,?,?,?,1)",
    b.id,
    r.number,
    r.stay,
    message,
    now,
    capped ? "review" : "processing",
    capped ? "Daily AI limit reached." : "",
  );
  return capped ? { status: "review" } : { infer: message };
}
function finish(sql, state, id, b, automatic) {
  const [q] = sql("SELECT * FROM requests WHERE id=?", id);
  check(q, "Request not found.", 404);
  const r = state.rooms.find((v) => v.number === q.room),
    current = r.stay && r.stay === q.stay;
  if (automatic) {
    if (q.status !== "processing") return { status: q.status };
    if (
      current &&
      day(q.created) !== day() &&
      b.notes?.some((n) => /\btoday\b/i.test(n))
    )
      b.reason = "The hotel day changed. Confirm the intended date.";
    if (!current || b.reason) {
      sql(
        "UPDATE requests SET status='review',reason=? WHERE id=?",
        current ? b.reason : "Stay ended while processing.",
        id,
      );
      return { status: "review" };
    }
  } else check(q.status === "review" || expired(q), "Already reviewed.", 409);
  const tasks = lines(b.tasks),
    notes = lines(b.notes),
    reason = b.reason ?? "";
  check(typeof reason === "string" && reason.length <= 500);
  if (tasks.length || notes.length)
    check(current, "This stay ended. Record the outcome instead.", 409);
  else check(reason.trim(), "Add work or record an outcome.");
  for (const t of tasks) task(state, r, t, id);
  for (const description of notes)
    r.notes.push({
      description,
      expires: /\btoday\b/i.test(description) ? day() : null,
    });
  sql("UPDATE requests SET status='done',reason=? WHERE id=?", reason, id);
  r.version++;
  return { status: "done" };
}
function guard(r, v) {
  check(
    v == null || Number(v) === r.version,
    "Room changed. Check its latest status.",
    409,
  );
}
function route(sql, state, path, b, version) {
  const room = (n) => {
    const r = state.rooms.find((r) => String(r.number) === String(n));
    check(r, "Room not found.", 404);
    return r;
  };
  if (path === "GET board") return view(sql, state);
  if (path === "POST booking-events")
    return booking(sql, state, room(b.room), b);
  if (path === "POST requests") return begin(sql, room(b.room), b);
  const resolve = path.match(/^(POST|INTERNAL) requests\/([^/]+)\/resolve$/);
  if (resolve)
    return finish(sql, state, resolve[2], b, resolve[1] === "INTERNAL");
  const change = path.match(/^POST rooms\/(\d+)\/(checkout|demo-checkin)$/);
  if (change) {
    const r = room(change[1]);
    guard(r, version);
    check(
      r.status === (change[2] === "checkout" ? "occupied" : "ready"),
      "Room status already changed.",
      409,
    );
    return transition(sql, state, r, change[2], Date.now());
  }
  const action = path.match(/^(PATCH|POST) tasks\/(\d+)\/(assignee|complete)$/);
  check(
    action && (action[1] === "PATCH") === (action[3] === "assignee"),
    "Unknown action.",
    404,
  );
  const r = state.rooms.find((r) =>
    r.tasks.some((t) => t.id === Number(action[2])),
  );
  check(r, "Task already closed or unavailable.", 409);
  guard(r, version);
  const t = r.tasks.find((t) => t.id === Number(action[2]));
  r.version++;
  if (action[3] === "assignee") {
    check(
      cleaners.some((c) => c.id === b.cleaner),
      "Cleaner not found.",
      404,
    );
    t.cleaner = b.cleaner;
    return { ok: true };
  }
  r.tasks = r.tasks.filter((v) => v !== t);
  if (t.kind === "turnover") r.status = "ready";
  return { status: r.status, moved: t.kind === "turnover" ? r.number : null };
}
// Run inside a synchronous SQLite transaction. Only the current shift is in the snapshot.
export function run(sql, path, b = {}, version = null) {
  const [{ data }] = sql("SELECT data FROM board WHERE id=1");
  const state = JSON.parse(data),
    date = state.date;
  refresh(state);
  const result = route(sql, state, path, b, version);
  if (path !== "GET board" || date !== state.date)
    sql("UPDATE board SET data=? WHERE id=1", JSON.stringify(state));
  return result;
}
