import { useEffect, useState } from "react";
import {
  BedDouble,
  BellRing,
  ChevronRight,
  Clock3,
  ConciergeBell,
  UsersRound,
} from "lucide-react";
import { api, role, Panel } from "./model";
import { LastUpdated, useSnapshot } from "./sync";
import "./operations.css";

type Job = {
  version: number;
  id: number;
  room: number;
  label: string;
  owner: number | null;
  opened: string;
  due: string;
  started: string | null;
  ack: boolean;
};
type Person = {
  id: number;
  name: string;
  floor: number;
  status: string;
  jobs: Job[];
};
type Summary = {
  reviews: number;
  approvals: number;
  readiness: { floor: number; total: number; waiting: number }[];
  total: number;
  arrivals: number;
  floors: number[];
  team: Person[];
  jobs: Job[];
  changes: {
    room: number;
    reason: string;
    previous: number;
    owner: number | null;
    at: string;
  }[];
};
type Inventory = {
  total: number;
  rooms: {
    number: number;
    category: string;
    status: string;
    arrival: boolean;
  }[];
};
const shifts = ["On duty", "On break", "Off duty", "Absent"];
const elapsed = (start: string, now: number) =>
  Math.max(0, Math.floor((now - Date.parse(start)) / 60000));

export function Operations({
  openDesk,
}: {
  openDesk: (room?: number, panel?: Panel) => void;
}) {
  const personal = role === "cleaner";
  const reception = role === "reception";
  const [tab, setTab] = useState(
    personal
      ? "My tasks"
      : reception
        ? "Rooms"
        : role === "supervisor"
          ? "Team"
          : "Overview",
  );
  const [rosterFilter, setRosterFilter] = useState("");
  const [staffSearch, setStaffSearch] = useState("");
  const [floor, setFloor] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [arrival, setArrival] = useState(false);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("All work");
  const [expanded, setExpanded] = useState<number>();
  const [assign, setAssign] = useState<number>();
  const [limit, setLimit] = useState(6);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const { data, refresh, failure, updated } =
    useSnapshot<Summary>("operations");
  const inventory = useSnapshot<Inventory>(
    tab === "Rooms"
      ? "inventory?" +
          new URLSearchParams({
            floor: floor || "0",
            q,
            status,
            arrivals: String(arrival),
            page: String(page),
          })
      : null,
  );
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  async function change(path: string, body: unknown = {}) {
    setBusy(true);
    setError("");
    try {
      await api(path, body);
      await refresh();
      setAssign(undefined);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const people = data?.team ?? [];
  const jobs = data?.jobs ?? [];
  const onDuty = people.filter((p) => p.status === "On duty");
  const late = (j: Job) => Date.parse(j.due) <= now;
  const name = (id: number | null) =>
    people.find((p) => p.id === id)?.name ?? "Unassigned";
  const tabs = personal
    ? ["My tasks"]
    : reception
      ? ["Rooms"]
      : ["Overview", "Rooms", "Team"];
  function duty(p: Person) {
    return (
      <select
        aria-label={"Duty for " + p.name}
        value={p.status}
        disabled={busy}
        onChange={(e) =>
          change("team/" + p.id + "/duty", { status: e.target.value })
        }
      >
        {shifts.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    );
  }
  function jobRow(j: Job) {
    const pct = Math.min(
      100,
      Math.max(
        0,
        ((now - Date.parse(j.opened)) /
          (Date.parse(j.due) - Date.parse(j.opened))) *
          100,
      ),
    );
    return (
      <div key={j.id} className="op-job">
        <div>
          <strong>
            Room {j.room} · {j.label}
          </strong>
          <small>
            {personal ? "" : name(j.owner) + " · "}
            {j.started
              ? people.find((p) => p.id === j.owner)?.status !== "On duty"
                ? "Handoff needed"
                : "In progress"
              : j.ack
                ? "Accepted"
                : "Awaiting acceptance"}
          </small>
        </div>
        <div className={"op-time " + (late(j) ? "late" : "")}>
          <span>
            <Clock3 />
            {elapsed(j.opened, now)}m{" "}
            {String(
              Math.max(0, Math.floor((now - Date.parse(j.opened)) / 1000)) % 60,
            ).padStart(2, "0")}
            s open ·{" "}
            {late(j)
              ? elapsed(j.due, now) + "m overdue"
              : "due " +
                new Date(j.due).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
          </span>
          <i>
            <b style={{ width: pct + "%" }} />
          </i>
        </div>
        {personal ? (
          <div className="op-actions">
            {!j.ack && !j.started && (
              <button
                disabled={busy}
                onClick={() => change("tasks/" + j.id + "/acknowledge")}
              >
                Accept
              </button>
            )}
            <button
              disabled={busy}
              onClick={() =>
                change("tasks/" + j.id + (j.started ? "/complete" : "/start"))
              }
            >
              {j.started ? "Finish" : "Start"}
            </button>
          </div>
        ) : assign === j.id ? (
          <select
            autoFocus
            aria-label="New housekeeper"
            defaultValue=""
            disabled={busy}
            onChange={(e) =>
              change("tasks/" + j.id + "/assignee?version=" + j.version, {
                cleaner: Number(e.target.value),
              })
            }
          >
            <option disabled value="">
              Choose housekeeper
            </option>
            {onDuty
              .filter((p) => p.id !== j.owner)
              .map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name} · {p.jobs.length} tasks
                </option>
              ))}
          </select>
        ) : (
          <button
            onClick={() => {
              if (
                !j.started ||
                window.confirm(
                  "Confirm the current housekeeper has stopped work in room " +
                    j.room +
                    " before transferring this job.",
                )
              )
                setAssign(j.id);
            }}
          >
            {j.owner ? "Reassign" : "Assign"} <ChevronRight />
          </button>
        )}
      </div>
    );
  }
  const sorted = [...jobs].sort(
    (a, b) =>
      Number(!!a.owner) - Number(!!b.owner) ||
      Date.parse(a.due) - Date.parse(b.due),
  );
  const filtered = sorted.filter(
    (j) => filter === "All work" || (filter === "Overdue" ? late(j) : !j.owner),
  );
  return (
    <div className="ops">
      <header>
        <div className="wrap bar">
          <div className="logo">
            <span>
              <ConciergeBell />
            </span>
            Butler
          </div>
          <span className="property">The Grand Hotel</span>
          <div className="space" />
          {role === "manager" && (
            <button onClick={() => openDesk(undefined, { type: "views" })}>
              Roles
            </button>
          )}
          <button onClick={() => openDesk()}>
            More tools <ChevronRight />
          </button>
        </div>
      </header>
      <main className="wrap">
        <div className="op-heading">
          <div>
            <small>
              {personal
                ? "Housekeeping"
                : role === "manager"
                  ? "Manager dashboard"
                  : role === "supervisor"
                    ? "Supervisor dashboard"
                    : "Reception"}
            </small>
            <h1>
              {personal
                ? (people[0]?.name ?? "My shift")
                : "Today’s operations"}
            </h1>
          </div>
          <LastUpdated at={updated} />
        </div>
        <nav>
          {tabs.map((t) => (
            <button
              key={t}
              aria-current={t === tab ? "page" : undefined}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </nav>
        {(failure || error || (inventory.failure && tab === "Rooms")) && (
          <p role="alert">
            {error || failure || inventory.failure}{" "}
            <button
              onClick={() => {
                refresh();
                inventory.refresh();
              }}
            >
              Retry
            </button>
          </p>
        )}
        {!data ? (
          <p>Loading shift…</p>
        ) : (
          <>
            {tab === "Overview" && (
              <>
                <section className="op-metrics">
                  {[
                    [
                      BedDouble,
                      data.arrivals,
                      "Arrivals needing cleaning",
                      () => {
                        setArrival(true);
                        setStatus("dirty");
                        setFloor("");
                        setQ("");
                        setPage(0);
                        setTab("Rooms");
                      },
                    ],
                    [
                      Clock3,
                      jobs.filter(late).length,
                      "Overdue tasks",
                      () => setFilter("Overdue"),
                    ],
                    [
                      BellRing,
                      jobs.filter((j) => !j.owner).length,
                      "Need coverage",
                      () => setFilter("Need coverage"),
                    ],
                    [
                      UsersRound,
                      onDuty.length,
                      "On duty",
                      () => {
                        setRosterFilter("On duty");
                        setStaffSearch("");
                        setTab("Team");
                      },
                    ],
                  ].map(([Icon, n, label, action]) => {
                    const I = Icon as typeof BedDouble;
                    return (
                      <button
                        key={String(label)}
                        onClick={action as () => void}
                      >
                        <I />
                        <strong>{String(n)}</strong>
                        <span>
                          {String(label)} <ChevronRight />
                        </span>
                      </button>
                    );
                  })}
                </section>
                <div className="op-filters">
                  <button
                    onClick={() => openDesk(undefined, { type: "guest" })}
                  >
                    Log guest request
                  </button>
                  {data.reviews > 0 && (
                    <button
                      onClick={() => openDesk(undefined, { type: "queue" })}
                    >
                      {data.reviews} requests to review
                    </button>
                  )}
                  {data.approvals > 0 && (
                    <button
                      onClick={() => openDesk(undefined, { type: "approvals" })}
                    >
                      {data.approvals} awaiting decisions
                    </button>
                  )}
                </div>
                <section className="op-panel">
                  <div className="op-title">
                    <h2>Shift work queue</h2>
                    <select
                      aria-label="Filter work"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      {["All work", "Overdue", "Need coverage"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  {filtered.length ? (
                    filtered.slice(0, limit).map(jobRow)
                  ) : (
                    <p>No tasks in this view.</p>
                  )}
                  {filtered.length > limit && (
                    <button
                      className="op-more"
                      onClick={() => setLimit(limit + 10)}
                    >
                      Show more tasks ({filtered.length - limit})
                    </button>
                  )}
                </section>
                <section className="op-panel">
                  <div className="op-title">
                    <h2>Floor readiness</h2>
                    <small>{data.total} rooms</small>
                  </div>
                  <div className="op-floors">
                    {data.readiness?.map((f) => (
                      <button
                        key={f.floor}
                        onClick={() => {
                          setFloor(String(f.floor));
                          setArrival(!!f.waiting);
                          setStatus(f.waiting ? "dirty" : "");
                          setPage(0);
                          setQ("");
                          setTab("Rooms");
                        }}
                      >
                        <strong>Floor {f.floor}</strong>
                        <small>
                          {f.waiting
                            ? f.waiting + " arrivals need cleaning"
                            : "Arrivals ready"}
                        </small>
                      </button>
                    ))}
                  </div>
                </section>
                <section className="op-panel">
                  <h2>Recent handoffs</h2>
                  {data.changes.length ? (
                    data.changes.map((c, i) => (
                      <p key={i}>
                        Room {c.room} · {c.reason} · {name(c.previous)} →{" "}
                        {name(c.owner)} · {elapsed(c.at, now)} min ago
                      </p>
                    ))
                  ) : (
                    <p>No recent handoffs.</p>
                  )}
                </section>
              </>
            )}
            {tab === "Team" && (
              <section className="op-panel">
                <h2>Shift roster</h2>
                <div className="op-filters">
                  <input
                    placeholder="Find housekeeper"
                    aria-label="Find housekeeper"
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                  />
                  <select
                    aria-label="Filter by duty"
                    value={rosterFilter}
                    onChange={(e) => setRosterFilter(e.target.value)}
                  >
                    <option value="">All shifts</option>
                    {shifts.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                {people
                  .filter(
                    (p) =>
                      (!rosterFilter || p.status === rosterFilter) &&
                      p.name.toLowerCase().includes(staffSearch.toLowerCase()),
                  )
                  .map((p) => (
                    <div key={p.id} className="op-person">
                      <div className="op-title">
                        <button
                          onClick={() =>
                            setExpanded(expanded === p.id ? undefined : p.id)
                          }
                        >
                          {p.name}
                          <ChevronRight />
                        </button>
                        {duty(p)}
                      </div>
                      <small>
                        Floor {p.floor} ·{" "}
                        {p.jobs.find((j) => j.started)
                          ? "Working in " + p.jobs.find((j) => j.started)?.room
                          : "No active task"}{" "}
                        · {p.jobs.filter((j) => !j.started).length} queued
                      </small>
                      {expanded === p.id && p.jobs.map(jobRow)}
                    </div>
                  ))}
              </section>
            )}
            {personal && people[0] && (
              <section className="op-panel">
                <div className="op-title">
                  <h2>My shift</h2>
                  {duty(people[0])}
                </div>
                {["Current task", "Up next"].map((s, i) => (
                  <section key={s}>
                    <h3>{s}</h3>
                    {sorted.filter((j) => (i ? !j.started : !!j.started))
                      .length ? (
                      sorted
                        .filter((j) => (i ? !j.started : !!j.started))
                        .map(jobRow)
                    ) : (
                      <p>No tasks here.</p>
                    )}
                  </section>
                ))}
              </section>
            )}
            {tab === "Rooms" && (
              <section className="op-panel">
                <div className="op-title">
                  <h2>Room directory</h2>
                  <span>{inventory.data?.total ?? "…"} rooms</span>
                </div>
                <div className="op-filters">
                  <input
                    aria-label="Room number"
                    placeholder="Find room number"
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setPage(0);
                    }}
                  />
                  <select
                    aria-label="Floor"
                    value={floor}
                    onChange={(e) => {
                      setFloor(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">All floors</option>
                    {data.floors.map((f) => (
                      <option key={f} value={f}>
                        Floor {f}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Room status"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">All statuses</option>
                    {["dirty", "ready", "occupied"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <label>
                    <input
                      type="checkbox"
                      checked={arrival}
                      onChange={(e) => {
                        setArrival(e.target.checked);
                        setPage(0);
                      }}
                    />{" "}
                    Arrivals today
                  </label>
                </div>
                {inventory.data?.rooms.map((r) => (
                  <button
                    className="op-room"
                    key={r.number}
                    onClick={() =>
                      openDesk(r.number, { type: "detail", room: r.number })
                    }
                  >
                    <strong>Room {r.number}</strong>
                    <span>{r.category}</span>
                    <b>{r.status}</b>
                    {r.arrival && <small>Arrival today</small>}
                    <ChevronRight />
                  </button>
                ))}
                <div className="op-title">
                  <button disabled={!page} onClick={() => setPage(page - 1)}>
                    Previous
                  </button>
                  Page {page + 1}
                  <button
                    disabled={(page + 1) * 20 >= (inventory.data?.total ?? 0)}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
