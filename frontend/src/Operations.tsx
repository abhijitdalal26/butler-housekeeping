import { Restart } from "./shift";
import { ManagerChat } from "./ManagerChat";
import { JobHistory } from "./history";
import { RequestList } from "./RequestHistory";
import { Panels } from "./forms";
import { ShiftChart } from "./ShiftCharts";
import { useEffect, useMemo, useState } from "react";
import {
  BedDouble,
  LayoutDashboard,
  Inbox,
  BellRing,
  ChevronRight,
  Clock3,
  ConciergeBell,
  UsersRound,
  Plus,
  Search,
  CheckCircle2,
  ArrowUpRight,
} from "lucide-react";
import {
  api,
  role,
  Panel,
  initials,
  employeeNumber,
  matchesEmployee,
  staffAvailability as availability,
} from "./model";
import { LastUpdated, useSnapshot } from "./sync";
import "./operations.css";
import { RoomGrid, RushActions, QuickCounts } from "./Rush";
import {
  Workflow,
  ChevronsUpDown,
  LayoutGrid,
  List,
  CalendarCheck,
} from "lucide-react";

type Job = {
  workType: string;
  turnover: boolean;
  instructions: string[];
  respondBy: string | null;
  priority: boolean;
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
  timeouts?: number;
  floor: number;
  status: string;
  jobs: Job[];
};
type Summary = {
  directory: {
    category: string;
    status: string;
    arrival: boolean;
    numbers: number[];
  }[];
  scheduled: Record<number, string>;
  date: string;
  occupied: Record<string, number>;
  incoming: { id: string; room: number; message: string; at: string }[];
  completedToday: number;
  timezone: string;
  completed: {
    id: number;
    room: number;
    label: string;
    at: string;
    by: string;
  }[];
  reviews: number;
  approvals: number;
  statuses: Record<string, number>;
  readiness: {
    floor: number;
    total: number;
    arriving: number;
    waiting: number;
  }[];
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
function staffSummary(p: Person) {
  const working = p.jobs.find((j) => j.started);
  const queued = p.jobs.filter((j) => !j.started);
  if (working)
    return (
      working.label +
      " in room " +
      working.room +
      (queued.length ? " · " + queued.length + " queued" : "")
    );
  if (queued.length)
    return (
      queued.length +
      " waiting · " +
      queued[0].label +
      " in room " +
      queued[0].room
    );
  return availability(p);
}
const labels: Record<string, string> = {
  Turnovers: "After checkout",
  "Guest cleaning": "Guest room cleaning",
  Supplies: "Item delivery",
  "Need coverage": "Needs a housekeeper",
};
const workTypes = ["Turnovers", "Guest cleaning", "Supplies", "Other requests"];
const workFilters = [
  "All work",
  "Guest requests",
  ...workTypes,
  "Unassigned",
  "Queued",
  "In progress",
  "Overdue",
  "Next 15 min",
  "Later",
  "Need coverage",
];
const shifts = ["On duty", "On break", "Off duty", "Absent"];
const elapsed = (start: string, now: number) =>
  Math.max(0, Math.floor((now - Date.parse(start)) / 60000));

export function Operations({
  openDesk,
  active,
  message,
}: {
  message: string;
  active: boolean;
  openDesk: (room: number | undefined, panel: Panel) => void;
}) {
  const personal = role === "cleaner";
  const reception = role === "reception";
  const manager = role === "manager";
  const supervisor = role === "supervisor";
  const tabs = personal
    ? ["My tasks", "History"]
    : reception
      ? ["Rooms"]
      : supervisor
        ? ["Team", "Activity", "Rooms", "Reports"]
        : ["Overview", "Rooms", "Requests", "Team", "Reports"];
  function currentTab() {
    const target = new URLSearchParams(location.search).get("tab");
    if (manager && target === "activity") return "Activity";
    return tabs.find((t) => t.toLowerCase() === target) ?? tabs[0];
  }
  const [tab, selectTab] = useState(currentTab);
  const [archive, setArchive] = useState(false);
  const [revision, bumpRevision] = useState(0);
  function setTab(next: string) {
    if (next === tab) return;
    history.pushState(
      null,
      "",
      location.pathname + "?tab=" + next.toLowerCase(),
    );
    setArchive(false);
    selectTab(next);
    setAssign(undefined);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    function back() {
      selectTab(currentTab());
      setAssign(undefined);
      setLogging(false);
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const [rosterFilter, setRosterFilter] = useState("");
  const [workSearch, setWorkSearch] = useState("");
  const [staffSearch, setStaffSearch] = useState("");
  const [floor, setFloor] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [quickRoom, setQuickRoom] = useState("");
  const [arrivalDay, setArrivalDay] = useState("");
  const [arrival, setArrival] = useState(false);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("All work");
  const [expanded, setExpanded] = useState<number>();
  const [assign, setAssign] = useState<number>();
  const [following, setFollowing] = useState<number>();
  useEffect(() => setFollowing(undefined), [tab]);
  const [limit, setLimit] = useState(6);
  const [logging, setLogging] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [now, setNow] = useState(Date.now());
  const [grid, setGrid] = useState(true);
  const pageSize = grid ? 50 : 20;
  const {
    data: snapshot,
    refresh,
    failure,
    updated,
  } = useSnapshot<Omit<Summary, "team"> & { team: Omit<Person, "jobs">[] }>(
    // Keep the small activity feed in the same snapshot so staff can
    // switch views even if the next network refresh stalls.
    active
      ? personal || reception
        ? "operations?compact=true"
        : "operations?activity=true&compact=true"
      : null,
  );
  const data = useMemo(() => {
    if (!snapshot) return;
    const assigned = new Map<number, Job[]>();
    for (const job of snapshot.jobs) {
      if (job.owner === null) continue;
      const list = assigned.get(job.owner) ?? [];
      list.push(job);
      assigned.set(job.owner, list);
    }
    return {
      ...snapshot,
      team: snapshot.team.map((p) => ({
        ...p,
        jobs: assigned.get(p.id) ?? [],
      })),
    };
  }, [snapshot]);
  useEffect(() => {
    setNow(Date.now());
  }, [snapshot, tab]);
  const results = useMemo(() => {
    if (!data || tab !== "Rooms") return;
    const cleaning = new Set(
      data.jobs.filter((j) => j.turnover && j.started).map((j) => j.room),
    );
    const directory = floor
      ? data.directory.map((group) => ({
          ...group,
          numbers: group.numbers.filter(
            (number) => Math.floor(number / 100) === Number(floor),
          ),
        }))
      : data.directory;
    const counts: Record<string, number> = { dirty: 0, ready: 0, occupied: 0 };
    for (const group of directory) {
      counts[group.status] += group.numbers.length;
    }
    const matches = directory
      .filter((group) => !status || group.status === status)
      .flatMap(({ numbers, ...group }) =>
        numbers
          .filter(
            (number) =>
              String(number).includes(q.trim()) &&
              (!arrival ||
                data.scheduled[number] === (arrivalDay || data.date)),
          )
          .map((number) => ({
            ...group,
            number,
            cleaning: cleaning.has(number),
          })),
      )
      .sort((a, b) => a.number - b.number);
    return {
      counts,
      total: matches.length,
      rooms: matches.slice(page * pageSize, (page + 1) * pageSize),
    };
  }, [data, tab, status, arrival, arrivalDay, floor, q, page, pageSize]);
  useEffect(() => {
    if (
      !active ||
      (tab === "Team" && expanded === undefined) ||
      tab === "Rooms" ||
      tab === "Requests" ||
      tab === "Reports" ||
      tab === "History" ||
      logging
    )
      return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active, tab, logging, expanded]);
  useEffect(() => {
    if (message) setConfirmation(message);
  }, [message]);
  useEffect(() => {
    if (!confirmation) return;
    const id = setTimeout(() => setConfirmation(""), 4200);
    return () => clearTimeout(id);
  }, [confirmation]);
  function resetRooms() {
    setFloor("");
    setQ("");
    setPage(0);
    setStatus("");
    setArrival(false);
    setArrivalDay("");
  }
  async function change(path: string, body: unknown = {}) {
    setBusy(true);
    setError("");
    try {
      await api(path, body);
      await refresh();
      setAssign(undefined);
      const action = path.split("?")[0].split("/").pop();
      const notices: Record<string, string> = {
        dispatch: "Cleaning marked as priority",
        duty: "Duty status updated",
        assignee: "Assignment updated",
        start: "Task started",
        complete: "Task completed",
        acknowledge: "Task accepted",
      };
      setConfirmation(notices[action ?? ""] ?? "Saved");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not confirm the change. Check the latest status.",
      );
    } finally {
      setBusy(false);
    }
  }
  const people = data?.team ?? [];
  const jobs = data?.jobs ?? [];
  const late = (j: Job) => Date.parse(j.due) <= now;
  const followUp = (p: Person) => !!p.timeouts || p.jobs.some(late);
  const matchedStaff = people.filter(
    (p) =>
      (!rosterFilter ||
        (rosterFilter === "Follow up"
          ? followUp(p)
          : rosterFilter === "Missed response"
            ? !!p.timeouts
            : p.status === rosterFilter || availability(p) === rosterFilter)) &&
      matchesEmployee(p, staffSearch),
  );
  const onDuty = people.filter((p) => p.status === "On duty");
  const staff = new Map(people.map((p) => [p.id, p]));
  const needsHelp = (j: Job) =>
    !j.owner || (!!j.started && staff.get(j.owner)?.status !== "On duty");
  const name = (id: number | null) =>
    id ? (staff.get(id)?.name ?? "Unknown") : "Unassigned";
  function duty(p: Person) {
    const queued = p.jobs.filter((job) => !job.started).length;
    const activeJob = p.jobs.find((job) => job.started);
    return (
      <select
        data-duty={p.status}
        aria-label={"Duty for " + p.name}
        value={p.status}
        disabled={busy}
        onChange={(e) => {
          const status = e.target.value;
          if (p.status === "On duty" && status !== "On duty" && p.jobs.length) {
            const details = [`Set ${p.name} to ${status}?`];
            if (queued) {
              details.push(
                `${queued} queued ${queued === 1 ? "task" : "tasks"} will go to available staff or wait for coverage.`,
              );
            }
            if (activeJob) {
              details.push(
                `Room ${activeJob.room} is in progress. A supervisor must confirm the handoff.`,
              );
            }
            if (!window.confirm(details.join("\n\n"))) return;
          }
          change("team/" + p.id + "/duty", { status });
        }}
      >
        {shifts.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    );
  }
  function jobRow(j: Job) {
    const stalled = supervisor && !!j.started && late(j);
    const checking = stalled && following === j.id && assign !== j.id;
    const remaining = j.respondBy
      ? Math.ceil((Date.parse(j.respondBy) - now) / 60000)
      : null;
    const response =
      remaining === null
        ? "Awaiting acceptance"
        : remaining <= 0
          ? "Response overdue"
          : personal
            ? "Accept within " + remaining + " min"
            : "Awaiting acceptance · " + remaining + " min left";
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
      <div
        key={j.id}
        className={
          "op-job " + (late(j) ? "is-late" : needsHelp(j) ? "is-open" : "")
        }
      >
        <div>
          {personal ? (
            <strong>
              Room {j.room} · {j.label}
            </strong>
          ) : (
            <button
              className="op-link"
              onClick={() => openDesk(j.room, { type: "detail", room: j.room })}
            >
              <span className="op-number">Room {j.room}</span> {j.label}{" "}
              <ArrowUpRight />
            </button>
          )}
          <small>
            {j.priority && "Priority · "}
            {personal ? "" : name(j.owner) + " · "}
            {!j.owner
              ? "No housekeeper assigned"
              : j.started
                ? staff.get(j.owner)?.status !== "On duty"
                  ? "Housekeeper off duty · Needs coverage"
                  : elapsed(j.started, now) === 0
                    ? "Just started"
                    : `In progress for ${elapsed(j.started, now)} min`
                : j.ack
                  ? "Accepted"
                  : response}
          </small>
          {personal &&
            j.instructions.map((note, i) => (
              <small className="op-instruction" key={i}>
                Guest note · {note}
              </small>
            ))}
        </div>
        <div className={"op-time " + (late(j) ? "late" : "")}>
          <span>
            <Clock3 />
            {j.turnover ? "Open" : "Guest waiting"} {elapsed(j.opened, now)}m{" "}
            {String(
              Math.max(0, Math.floor((now - Date.parse(j.opened)) / 1000)) % 60,
            ).padStart(2, "0")}
            s ·{" "}
            {late(j)
              ? elapsed(j.due, now)
                ? elapsed(j.due, now) + "m overdue"
                : "Just overdue"
              : "due " +
                new Date(j.due).toLocaleTimeString([], {
                  timeZone: data?.timezone,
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
            {people[0]?.status !== "On duty" && !j.started ? (
              <button
                disabled={busy}
                onClick={() =>
                  change("team/" + people[0].id + "/duty", {
                    status: "On duty",
                  })
                }
              >
                Start shift
              </button>
            ) : (
              <>
                {!j.ack && !j.started && (
                  <button
                    disabled={busy}
                    onClick={() => change("tasks/" + j.id + "/acknowledge")}
                  >
                    Accept
                  </button>
                )}
                <button
                  disabled={
                    busy || (!j.started && jobs.some((job) => !!job.started))
                  }
                  onClick={() =>
                    change(
                      "tasks/" + j.id + (j.started ? "/complete" : "/start"),
                    )
                  }
                >
                  {j.started ? "Finish" : "Start"}
                </button>
              </>
            )}
          </div>
        ) : manager ? null : assign === j.id ? (
          <div className="op-actions">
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
                .sort(
                  (a, b) =>
                    Number(availability(a) === "Working") -
                      Number(availability(b) === "Working") ||
                    a.jobs.length - b.jobs.length ||
                    Math.abs(a.floor - Math.floor(j.room / 100)) -
                      Math.abs(b.floor - Math.floor(j.room / 100)),
                )
                .map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name} · {employeeNumber(p.id)} · {availability(p)} ·
                    Floor {p.floor} · {p.jobs.length}{" "}
                    {p.jobs.length === 1 ? "task" : "tasks"}
                  </option>
                ))}
            </select>
            <button onClick={() => setAssign(undefined)}>Cancel</button>
          </div>
        ) : stalled && !checking ? (
          <button onClick={() => setFollowing(j.id)}>Follow up</button>
        ) : !onDuty.some((p) => p.id !== j.owner) ? (
          <button
            onClick={() => {
              setTab("Team");
              setRosterFilter("");
              setStaffSearch("");
            }}
          >
            Update staffing
          </button>
        ) : (
          <div className="op-actions">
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
              {j.started ? "Transfer" : j.owner ? "Reassign" : "Assign"}{" "}
              <ChevronRight />
            </button>
          </div>
        )}
        {checking && (
          <div className="op-decisions task-follow-up">
            <span>
              Check with {name(j.owner)} about room {j.room}. Transfer only
              after they have stopped work.
            </span>
            <button onClick={() => setFollowing(undefined)}>Keep assigned</button>
          </div>
        )}
      </div>
    );
  }
  function showQueue(filter: string) {
    setWorkSearch("");
    setTab("Activity");
    setFilter(filter);
    setLimit(6);
  }
  // The order only changes when data changes or a deadline passes.
  const overdueCount = jobs.filter(late).length;
  const sorted = useMemo(
    () =>
      [...(data?.jobs ?? [])].sort(
        (a, b) =>
          Number(needsHelp(b)) - Number(needsHelp(a)) ||
          Number(late(b)) - Number(late(a)) ||
          Number(b.priority) - Number(a.priority) ||
          Date.parse(a.due) - Date.parse(b.due),
      ),
    [data, overdueCount],
  );
  const stage = (j: Job) =>
    j.started ? "In progress" : j.owner ? "Queued" : "Unassigned";
  const filtered = sorted.filter((j) => {
    if (tab === "Overview") return late(j) || needsHelp(j);
    if (tab !== "Activity") return true;
    const match =
      filter === "All work" ||
      filter === stage(j) ||
      (filter === "Overdue" && late(j)) ||
      (filter === "Next 15 min" &&
        !late(j) &&
        Date.parse(j.due) <= now + 900000) ||
      (filter === "Later" && Date.parse(j.due) > now + 900000) ||
      (filter === "Need coverage" && needsHelp(j)) ||
      (filter === "Guest requests" && !j.turnover) ||
      filter === j.workType;
    return (
      match &&
      [j.room, j.label, name(j.owner), j.owner && employeeNumber(j.owner)]
        .join(" ")
        .toLowerCase()
        .includes(workSearch.trim().toLowerCase())
    );
  });
  const countStaff = (label: string) =>
    people.filter((p) => availability(p) === label).length;
  const timedOut = people.filter((p) => p.timeouts).length;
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
            <>
              <a
                className="how-link desktop-how"
                href="/explanation"
                target="_blank"
                rel="noopener"
              >
                <Workflow />
                How it works
              </a>
              <button
                className="switch-role"
                aria-haspopup="dialog"
                onClick={() => openDesk(undefined, { type: "views" })}
              >
                <UsersRound /> Switch role <ChevronsUpDown />
              </button>
            </>
          )}
          {role === "manager" ? (
            <ManagerChat
              navigate={(view, roomStatus) => {
                if (view === "Rooms") {
                  resetRooms();
                  setStatus(roomStatus ?? "");
                }
                if (view === "Team") {
                  setStaffSearch("");
                  setRosterFilter("On duty");
                }
                if (view === "Activity") showQueue("All work");
                else setTab(view);
              }}
              jobs={failure ? undefined : data?.jobs}
              refresh={refresh}
            />
          ) : personal ? (
            <a href="/housekeeping">
              Team & profiles <ChevronRight />
            </a>
          ) : (
            <a href="/">
              Manager dashboard <ChevronRight />
            </a>
          )}
        </div>
      </header>
      <main className="wrap">
        <div className="op-heading">
          <div>
            <small>
              {personal
                ? "Housekeeping " +
                  (people[0] ? employeeNumber(people[0].id) : "")
                : role === "manager"
                  ? "Manager dashboard"
                  : role === "supervisor"
                    ? "Supervisor dashboard"
                    : "Reception"}
            </small>
            {role === "manager" && (
              <a
                className="how-link phone-how"
                href="/explanation"
                target="_blank"
                rel="noopener"
              >
                <Workflow />
                How it works
              </a>
            )}
            <h1>
              {personal
                ? (people[0]?.name ?? "My shift")
                : tab === "Overview"
                  ? "Today’s operations"
                  : ((
                      {
                        Activity: manager ? "Service status" : "Task activity",
                        Requests: "Request inbox",
                        Reports: "Completion reports",
                        Team: manager
                          ? "Staff availability"
                          : "Housekeeping team",
                        Rooms: "Rooms & arrivals",
                      } as Record<string, string>
                    )[tab] ?? tab)}
            </h1>
          </div>
          <div className="op-tools">
            {role === "manager" && tab === "Overview" && <Restart />}
            {tab !== "Requests" && <LastUpdated at={updated} />}
            {(role === "manager" || reception) && (
              <button
                className="primary"
                disabled={!data}
                onClick={() => {
                  setRequestError("");
                  setLogging(true);
                }}
              >
                <Plus />
                Log guest request
              </button>
            )}
          </div>
        </div>
        {logging && data && (
          <Panels
            panel={{ type: "guest" }}
            occupied={Object.entries(data.occupied).map(
              ([number, version]) => ({ number: Number(number), version }),
            )}
            open={() => setLogging(false)}
            busy={busy}
            error={requestError}
            run={async (_, body, message) => {
              if (busy) return false;
              setBusy(true);
              setRequestError("");
              try {
                const result = await api("requests?defer=true", body);
                setLogging(false);
                bumpRevision((n) => n + 1);
                setConfirmation(
                  message +
                    (result.status === "processing" ? " · Processing" : ""),
                );
                void refresh();
                return true;
              } catch (err) {
                setRequestError(
                  err instanceof Error
                    ? err.message
                    : "Could not confirm the request. Retry to check.",
                );
                void refresh();
                return false;
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
        {tabs.length > 1 && (
          <nav aria-label="Operations">
            {tabs.map((t) => (
              <button
                key={t}
                aria-current={
                  t === tab ||
                  (manager && tab === "Activity" && t === "Overview")
                    ? "page"
                    : undefined
                }
                onClick={() => {
                  if (t === tab) return;
                  if (t === "Rooms") resetRooms();
                  if (t === "Team") {
                    setRosterFilter("");
                    setStaffSearch("");
                  }
                  if (t === "Activity" || t === "Overview") {
                    setWorkSearch("");
                    setFilter("All work");
                    setLimit(6);
                  }
                  setAssign(undefined);
                  setTab(t);
                }}
              >
                {t === "Overview" ? (
                  <LayoutDashboard />
                ) : t === "Activity" ? (
                  <Inbox />
                ) : t === "Requests" ? (
                  <BellRing />
                ) : t === "Reports" || t === "History" ? (
                  <Clock3 />
                ) : t === "Rooms" ? (
                  <BedDouble />
                ) : (
                  <UsersRound />
                )}{" "}
                {manager && t === "Team" ? "Staffing" : t}
              </button>
            ))}
            {!personal &&
              tab !== "Rooms" &&
              tab !== "Requests" &&
              tab !== "Reports" && (
                <form
                  className="op-find"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (quickRoom)
                      openDesk(Number(quickRoom), {
                        type: "detail",
                        room: Number(quickRoom),
                      });
                  }}
                >
                  <Search />
                  <input
                    aria-label="Go to room"
                    placeholder="Room number"
                    inputMode="numeric"
                    pattern="[0-9]{3,4}"
                    value={quickRoom}
                    onChange={(e) =>
                      setQuickRoom(
                        e.target.value.replace(/[^0-9]/g, "").slice(0, 4),
                      )
                    }
                  />
                  <button disabled={quickRoom.length < 3}>Open room</button>
                </form>
              )}
          </nav>
        )}
        {busy && !logging && (
          <div role="status" className="toast">
            Saving changes…
          </div>
        )}
        {confirmation && !busy && (
          <div role="status" className="toast">
            <CheckCircle2 />
            {confirmation}
          </div>
        )}
        {(failure || error) && (
          <p role="alert" className="operation-error">
            {error || failure}{" "}
            <button
              onClick={() => {
                setError("");
                void refresh();
              }}
            >
              Refresh data
            </button>
          </p>
        )}
        {tab === "Requests" && role === "manager" && (
          <RequestList
            archive={archive}
            active={active}
            revision={revision}
            openDesk={openDesk}
          />
        )}
        {!data ? (
          tab !== "Requests" && <p>Loading shift…</p>
        ) : (
          <>
            {(tab === "Reports" || tab === "History") && (
              <section className="op-panel report-panel">
                <div className="op-title">
                  <h2>{personal ? "My completed tasks" : "Completed tasks"}</h2>
                  {role === "manager" && (
                    <button
                      className="op-more"
                      onClick={() => {
                        setTab("Requests");
                        setArchive(true);
                      }}
                    >
                      Guest request history <ChevronRight />
                    </button>
                  )}
                </div>
                <p className="op-caption">
                  {personal
                    ? "Choose a date to see the work you finished."
                    : "See who finished each task, when it was completed and how long it took."}
                </p>
                <JobHistory board={{ date: data.date, cleaners: people }} />
              </section>
            )}
            {supervisor && (tab === "Team" || tab === "Activity") && (
              <div className="op-decisions">
                <Inbox />
                <strong>Shift queue</strong>
                <button onClick={() => openDesk(undefined, { type: "queue" })}>
                  Review requests ({data.reviews})
                </button>
                <button onClick={() => showQueue("Overdue")}>
                  Overdue ({overdueCount})
                </button>
                <button onClick={() => showQueue("Need coverage")}>
                  Needs coverage ({jobs.filter(needsHelp).length})
                </button>
              </div>
            )}
            {tab === "Overview" && (
              <>
                {(data.approvals > 0 || timedOut > 0) && (
                  <div className="op-decisions">
                    <Inbox />
                    <strong>Needs your attention</strong>
                    {data.approvals > 0 && (
                      <button
                        onClick={() =>
                          openDesk(undefined, { type: "approvals" })
                        }
                      >
                        Pending approvals ({data.approvals})
                      </button>
                    )}
                    {timedOut > 0 && (
                      <button
                        onClick={() => {
                          setRosterFilter("Missed response");
                          setStaffSearch("");
                          setTab("Team");
                        }}
                      >
                        Staff who missed a response today ({timedOut})
                      </button>
                    )}
                  </div>
                )}
                <section className="op-metrics">
                  {(
                    [
                      [
                        BedDouble,
                        data.arrivals,
                        "Arrivals needing cleaning",
                        () => {
                          setArrivalDay("");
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
                        () => showQueue("Overdue"),
                      ],
                      [
                        BellRing,
                        jobs.filter(needsHelp).length,
                        "Needs a housekeeper",
                        () => showQueue("Need coverage"),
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
                    ] as const
                  ).map(([Icon, n, label, action]) => {
                    return (
                      <button
                        key={label}
                        data-alert={
                          n > 0 && (Icon === Clock3 || Icon === BellRing)
                        }
                        onClick={action}
                      >
                        <Icon />
                        <strong>{n}</strong>
                        <span>
                          {label} <ChevronRight />
                        </span>
                      </button>
                    );
                  })}
                </section>
                <div className="shift-charts">
                  <ShiftChart
                    title="Rooms"
                    rows={[
                      ["Occupied", data.statuses.occupied, "#526c94"],
                      ["Ready", data.statuses.ready, "#318163"],
                      ["Dirty", data.statuses.dirty, "#bf643c"],
                    ]}
                    select={(label) => {
                      resetRooms();
                      setStatus(label.toLowerCase());
                      setTab("Rooms");
                    }}
                  />
                  <ShiftChart
                    title="Housekeeping"
                    ring
                    preview={(label) =>
                      people
                        .filter((p) => availability(p) === label)
                        .slice(0, 3)
                        .map((p) => {
                          const current = p.jobs.find((j) => j.started);
                          return {
                            name: p.name,
                            detail: current
                              ? "Room " + current.room + " · " + current.label
                              : p.jobs.length
                                ? p.jobs.length + " queued"
                                : "Floor " + p.floor,
                          };
                        })
                    }
                    rows={[
                      ["Available", countStaff("Available"), "#24805f"],
                      ["Working", countStaff("Working"), "#466aa4"],
                      ["Queued", countStaff("Queued"), "#ba812f"],
                      ["On break", countStaff("On break"), "#8661a8"],
                      ["Off duty", countStaff("Off duty"), "#98a5a6"],
                      ["Absent", countStaff("Absent"), "#bf4935"],
                    ]}
                    select={(label) => {
                      setRosterFilter(label);
                      setStaffSearch("");
                      setTab("Team");
                    }}
                  />
                </div>
              </>
            )}
            {supervisor && tab === "Activity" && (
              <section
                className="work-totals"
                aria-label="All open tasks by type"
              >
                <div className="op-title">
                  <h2>
                    Open work <small>{jobs.length} hotel-wide</small>
                  </h2>
                  <button onClick={() => showQueue("All work")}>
                    Show all <ChevronRight />
                  </button>
                </div>
                <div className="due-strip">
                  {[
                    ["Overdue", overdueCount],
                    [
                      "Next 15 min",
                      jobs.filter(
                        (j) => !late(j) && Date.parse(j.due) <= now + 900000,
                      ).length,
                    ],
                    [
                      "Later",
                      jobs.filter((j) => Date.parse(j.due) > now + 900000)
                        .length,
                    ],
                    ["Completed today", data.completedToday],
                  ].map(([label, count]) => (
                    <button
                      key={label}
                      aria-pressed={filter === label}
                      onClick={() =>
                        label === "Completed today"
                          ? setTab("Reports")
                          : showQueue(
                              filter === label ? "All work" : String(label),
                            )
                      }
                    >
                      <strong>{count}</strong>
                      {label === "Later"
                        ? "Due later"
                        : label === "Next 15 min"
                          ? "Due in 15 min"
                          : label}
                      <ChevronRight />
                    </button>
                  ))}
                </div>
                <div className="work-types">
                  {workTypes.map((type) => {
                    const group = jobs.filter((j) => j.workType === type);
                    const active = group.filter((j) => j.started).length;
                    const waiting = group.filter((j) => !j.owner).length;
                    const queued = group.length - active - waiting;
                    return (
                      <button
                        key={type}
                        aria-pressed={filter === type}
                        onClick={() =>
                          showQueue(type === filter ? "All work" : type)
                        }
                      >
                        <span>
                          {labels[type] ?? type}
                          <strong>{group.length}</strong>
                        </span>
                        <i aria-hidden="true">
                          {[active, queued, waiting].map((count, i) => (
                            <b
                              key={i}
                              style={{
                                width:
                                  (100 * count) / (group.length || 1) + "%",
                              }}
                            />
                          ))}
                        </i>
                        <small>
                          {active} active · {queued} queued · {waiting}{" "}
                          unassigned
                        </small>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
            {(tab === "Overview" || tab === "Activity") && (
              <>
                <div className="op-overview">
                  <section className="op-panel" id="work-queue">
                    <div className="op-title">
                      <h2>
                        {tab === "Overview"
                          ? "Overdue or needing coverage"
                          : "Task list"}{" "}
                        <small>
                          {filtered.length}{" "}
                          {filtered.length === 1 ? "task" : "tasks"}
                        </small>
                      </h2>
                      {tab === "Overview" ? (
                        <button
                          className="op-more"
                          onClick={() => showQueue("All work")}
                        >
                          All tasks <ChevronRight />
                        </button>
                      ) : (
                        <select
                          aria-label="Filter work"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        >
                          {workFilters.map((s) => (
                            <option key={s} value={s}>
                              {labels[s] ?? s}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {tab === "Activity" && (
                      <div className="op-filters">
                        <input
                          type="search"
                          placeholder="Room, task, name or ID"
                          aria-label="Search activity"
                          value={workSearch}
                          onChange={(e) => setWorkSearch(e.target.value)}
                        />
                        <button onClick={() => showQueue("Guest requests")}>
                          Guest requests
                        </button>
                        <button onClick={() => showQueue("Overdue")}>
                          Overdue
                        </button>
                      </div>
                    )}
                    {filtered.length ? (
                      filtered.slice(0, limit).map(jobRow)
                    ) : (
                      <p>
                        {tab === "Overview"
                          ? "No overdue tasks or gaps in coverage."
                          : !jobs.length
                            ? "No open tasks. New requests and checkout cleaning appear here."
                            : "No tasks match these filters."}{" "}
                        {(filter !== "All work" || workSearch) && (
                          <button onClick={() => showQueue("All work")}>
                            Show all work
                          </button>
                        )}
                      </p>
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
                  {supervisor ? (
                    <section className="op-panel">
                      <h2>Recent messages</h2>
                      <small>
                        Latest six from current stays · Includes resolved
                      </small>
                      {!data.incoming.length && <p>No recent requests.</p>}
                      {data.incoming.map((c) => (
                        <div key={c.id} className="op-person">
                          <button
                            onClick={() =>
                              openDesk(c.room, { type: "detail", room: c.room })
                            }
                          >
                            Room {c.room} <ArrowUpRight />
                          </button>
                          <small style={{ overflowWrap: "anywhere" }}>
                            {new Date(c.at).toLocaleTimeString([], {
                              timeZone: data?.timezone,
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            · {c.message}
                          </small>
                        </div>
                      ))}
                      <h2 style={{ marginTop: 24 }}>Completed today</h2>
                      <button
                        className="op-more"
                        onClick={() => setTab("Reports")}
                      >
                        {data.completedToday} completed · View report{" "}
                        <ChevronRight />
                      </button>
                      {data.completedToday > 12 && (
                        <small>Latest 12 shown</small>
                      )}
                      {!data.completed.length && <p>No completed tasks yet.</p>}
                      {data.completed.map((c) => (
                        <div key={c.id} className="op-person">
                          <button
                            onClick={() =>
                              openDesk(c.room, { type: "detail", room: c.room })
                            }
                          >
                            Room {c.room} <ArrowUpRight />
                          </button>
                          <small>
                            {c.label} · {c.by} ·{" "}
                            {new Date(c.at).toLocaleTimeString([], {
                              timeZone: data?.timezone,
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </small>
                        </div>
                      ))}
                    </section>
                  ) : (
                    <section className="op-panel">
                      <div className="op-title">
                        <h2>Arrivals</h2>
                        <small>{data.total} rooms</small>
                      </div>
                      <p className="op-caption">Rooms to clean by floor</p>
                      <div className="op-floors">
                        {data.readiness?.map((f) => (
                          <button
                            key={f.floor}
                            data-waiting={!!f.waiting}
                            onClick={() => {
                              setFloor(String(f.floor));
                              setArrivalDay("");
                              setArrival(!!f.arriving);
                              setStatus(f.waiting ? "dirty" : "");
                              setPage(0);
                              setQ("");
                              setTab("Rooms");
                            }}
                          >
                            <strong>Floor {f.floor}</strong>
                            <span className="floor-track">
                              <i
                                style={{
                                  width: f.arriving
                                    ? 100 * (1 - f.waiting / f.arriving) + "%"
                                    : "0%",
                                }}
                              />
                            </span>
                            <small>
                              {!f.arriving
                                ? "No arrivals"
                                : f.waiting
                                  ? f.waiting +
                                    " of " +
                                    f.arriving +
                                    " to clean"
                                  : "All ready"}
                            </small>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
                {supervisor && (
                  <section className="op-panel">
                    <h2>Recent task transfers</h2>
                    {data.changes.length ? (
                      data.changes.map((c, i) => (
                        <div key={i} className="transfer-row">
                          <button
                            className="handoff-room"
                            onClick={() =>
                              openDesk(c.room, { type: "detail", room: c.room })
                            }
                          >
                            Room {c.room} <ArrowUpRight />
                          </button>
                          <span>
                            {name(c.previous)} → <b>{name(c.owner)}</b>
                          </span>
                          <span data-late={c.reason === "Response overdue"}>
                            {c.reason === "Response overdue"
                              ? "No response in time"
                              : c.reason === "Shift coverage"
                                ? "Duty changed"
                                : c.reason}
                          </span>
                          <small>{elapsed(c.at, now)} min ago</small>
                        </div>
                      ))
                    ) : (
                      <p>No recent task transfers.</p>
                    )}
                  </section>
                )}
              </>
            )}
            {tab === "Team" && (
              <section className="op-panel">
                <h2>
                  Shift roster{" "}
                  <small>
                    {onDuty.length} of {people.length} on duty
                  </small>
                </h2>
                <small>Choose a group, then a name to see assignments.</small>
                <QuickCounts
                  label="Filter by staff availability"
                  current={rosterFilter}
                  select={(v) => {
                    setRosterFilter(v);
                    setStaffSearch("");
                    setExpanded(undefined);
                  }}
                  values={[
                    "Available",
                    "Working",
                    "Queued",
                    "On break",
                    "Off duty",
                    "Absent",
                  ].map((key, i) => ({
                    key,
                    label: key === "Queued" ? "Waiting to start" : key,
                    count: countStaff(key),
                    color: [
                      "#248263",
                      "#486ca5",
                      "#bd812a",
                      "#8662a2",
                      "#809290",
                      "#ba412e",
                    ][i],
                  }))}
                />
                <div className="op-filters">
                  <input
                    placeholder="Name or employee ID"
                    aria-label="Find housekeeper"
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                  />
                  <select
                    aria-label="Filter by duty"
                    className={
                      rosterFilter === "Follow up" ||
                      rosterFilter === "Missed response"
                        ? ""
                        : "op-shift-filter"
                    }
                    value={rosterFilter}
                    onChange={(e) => setRosterFilter(e.target.value)}
                  >
                    <option value="">All shifts</option>
                    <option value="Missed response">
                      Missed response today ({timedOut})
                    </option>
                    <option value="Follow up">
                      Overdue or timed out ({people.filter(followUp).length})
                    </option>
                    {[...shifts, "Available", "Working", "Queued"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                {!matchedStaff.length && (
                  <p>
                    No matching staff.{" "}
                    <button
                      onClick={() => {
                        setRosterFilter("");
                        setStaffSearch("");
                      }}
                    >
                      Clear filters
                    </button>
                  </p>
                )}
                {matchedStaff.map((p) => (
                  <div
                    key={p.id}
                    className="op-person roster-line"
                    data-follow={followUp(p)}
                  >
                    <div className="op-title">
                      <button
                        aria-expanded={expanded === p.id}
                        onClick={() =>
                          setExpanded(expanded === p.id ? undefined : p.id)
                        }
                      >
                        <i className="avatar" data-availability={availability(p)} aria-hidden="true">
                          {initials(p.name)}
                        </i>
                        {p.name}
                        <ChevronRight />
                      </button>
                      {supervisor ? duty(p) : <small>{p.status}</small>}
                    </div>
                    <div className="staff-work">
                      <small className="op-assignment">
                        {employeeNumber(p.id)} · Floor {p.floor} ·{" "}
                        {staffSummary(p)}
                      </small>
                      <span
                        className="work-slots"
                        aria-label={p.jobs.length + " open tasks"}
                      >
                        {p.jobs.slice(0, 8).map((j) => (
                          <i
                            key={j.id}
                            title={
                              "Room " +
                              j.room +
                              " · " +
                              j.label +
                              " · " +
                              stage(j)
                            }
                            data-state={late(j) ? "late" : stage(j)}
                          />
                        ))}
                        {p.jobs.length > 8 && "+" + (p.jobs.length - 8)}
                      </span>
                    </div>
                    {!!p.timeouts && (
                      <small className="op-delay">
                        {p.timeouts} {p.timeouts === 1 ? "task" : "tasks"} moved
                        after timeout today
                      </small>
                    )}
                    {p.jobs.some(late) && (
                      <small className="op-delay">
                        {p.jobs.filter(late).length} overdue · Open assignments
                        to review
                      </small>
                    )}
                    {expanded === p.id &&
                      (p.jobs.length ? (
                        p.jobs.map(jobRow)
                      ) : (
                        <p>No open assignments.</p>
                      ))}
                  </div>
                ))}
              </section>
            )}
            {personal && tab === "My tasks" && people[0] && (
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
                      <p>
                        {i
                          ? "No more tasks queued."
                          : people[0].status !== "On duty"
                            ? "Set your status to On duty to receive work."
                            : jobs.length
                              ? "Choose Start on the next task below."
                              : "Waiting for assignments."}
                      </p>
                    )}
                  </section>
                ))}
              </section>
            )}
            {tab === "Rooms" && (
              <section className="op-panel">
                <div className="op-title">
                  <h2>Room directory</h2>
                  <div className="room-view">
                    {[true, false].map((v) => (
                      <button
                        key={String(v)}
                        aria-pressed={grid === v}
                        onClick={() => {
                          setGrid(v);
                          setPage(0);
                        }}
                      >
                        {v ? (
                          <>
                            <LayoutGrid />
                            Grid
                          </>
                        ) : (
                          <>
                            <List />
                            List
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                  <span>
                    {results?.total ?? "…"}{" "}
                    {results?.total === 1 ? "room" : "rooms"}
                  </span>
                </div>
                <div className="arrival-calendar">
                  <strong>Expected arrivals</strong>
                  <small> Select a day to see rooms · Hotel time</small>
                  <div>
                    {Array.from({ length: 7 }, (_, i) => {
                      const date = new Date(
                        Date.parse(data.date) + i * 86400000,
                      );
                      const day = date.toISOString().slice(0, 10);
                      const label = date.toLocaleDateString("en-US", {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        timeZone: "UTC",
                      });
                      const count = Object.values(data.scheduled).filter(
                        (d) => d === day,
                      ).length;
                      const dirty = data.directory
                        .filter((g) => g.status === "dirty")
                        .flatMap((g) => g.numbers)
                        .filter((n) => data.scheduled[n] === day).length;
                      const selected =
                        arrival && (arrivalDay || data.date) === day;
                      return (
                        <button
                          key={day}
                          aria-pressed={selected}
                          onClick={() => {
                            resetRooms();
                            if (!selected) {
                              setArrivalDay(day);
                              setArrival(true);
                            }
                          }}
                        >
                          <span>{i ? label : "Today"}</span>
                          <strong>{count}</strong>
                          <small>
                            {dirty
                              ? dirty + " to clean"
                              : count
                                ? "All ready"
                                : "No arrivals"}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <small>Hotel totals · Select a status to filter rooms</small>
                <QuickCounts
                  label="Hotel totals by condition"
                  current={status}
                  select={(v) => {
                    setStatus(v);
                    setPage(0);
                  }}
                  values={["occupied", "ready", "dirty"].map((key, i) => ({
                    key,
                    label: ["Occupied", "Ready", "Needs cleaning"][i],
                    count: data.statuses[key],
                    color: ["#546f97", "#298060", "#cc6531"][i],
                  }))}
                />
                <div className="op-filters">
                  <input
                    aria-label="Room number"
                    placeholder="Find room number"
                    inputMode="numeric"
                    maxLength={4}
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value.replace(/[^0-9]/g, ""));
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
                      <option key={s} value={s}>
                        {s} ({floor ? results?.counts[s] : data.statuses[s]}
                        {floor ? "" : " hotel-wide"})
                      </option>
                    ))}
                  </select>
                  <label>
                    Arrival date{" "}
                    <input
                      type="date"
                      min={data.date}
                      value={arrival ? arrivalDay || data.date : ""}
                      onChange={(e) => {
                        resetRooms();
                        setArrivalDay(e.target.value);
                        setArrival(!!e.target.value);
                      }}
                    />
                  </label>
                </div>
                {(floor || status || q || arrival) && (
                  <button onClick={resetRooms}>Clear filters</button>
                )}
                {!results && <p role="status">Finding rooms…</p>}
                {results?.total === 0 && <p>No rooms match. </p>}
                {grid && results && results.total > 0 && (
                  <>
                    <div className="grid-key">
                      <strong>
                        {results.rooms.length > 0 &&
                        Math.floor(results.rooms[0].number / 100) ===
                          Math.floor(
                            results.rooms[results.rooms.length - 1].number /
                              100,
                          )
                          ? "Floor " + Math.floor(results.rooms[0].number / 100)
                          : "Matching rooms"}
                      </strong>
                      <span>
                        <CalendarCheck />
                        Arrival today
                      </span>
                      <small>Choose a room for details</small>
                    </div>
                    <RoomGrid
                      rooms={results.rooms}
                      open={(number) =>
                        openDesk(number, { type: "detail", room: number })
                      }
                    />
                  </>
                )}
                {!grid &&
                  results?.rooms.map((r) => (
                    <button
                      className="op-room"
                      key={r.number}
                      onClick={() =>
                        openDesk(r.number, { type: "detail", room: r.number })
                      }
                    >
                      <strong>Room {r.number}</strong>
                      <span>{r.category}</span>
                      <b data-status={r.cleaning ? "cleaning" : r.status}>
                        {r.cleaning ? "Cleaning in progress" : r.status}
                      </b>
                      {data.scheduled[r.number] && (
                        <small>
                          {r.arrival
                            ? "Arrival today"
                            : "Due " + data.scheduled[r.number].slice(5)}
                        </small>
                      )}
                      <span className="op-view">View room</span>
                      <ChevronRight />
                    </button>
                  ))}
                {(page > 0 || (results?.total ?? 0) > pageSize) && (
                  <div className="op-title">
                    <button
                      disabled={!page}
                      onClick={() => {
                        setPage(page - 1);
                        window.scrollTo(0, 0);
                      }}
                    >
                      Previous
                    </button>
                    Page {page + 1} of{" "}
                    {results
                      ? Math.max(1, Math.ceil(results.total / pageSize))
                      : "..."}
                    <button
                      disabled={(page + 1) * pageSize >= (results?.total ?? 0)}
                      onClick={() => {
                        setPage(page + 1);
                        window.scrollTo(0, 0);
                      }}
                    >
                      Next
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
        {role === "manager" && (
          <footer>
            <a
              href="https://github.com/abhijitdalal26/butler-housekeeping"
              target="_blank"
              rel="noopener"
            >
              GitHub <ArrowUpRight />
            </a>
            <a href="/explanation" target="_blank" rel="noopener">
              How Butler works <ArrowUpRight />
            </a>
          </footer>
        )}
      </main>
      {active && data && !logging && !personal && !reception && (
        <RushActions
          overdue={overdueCount}
          coverage={jobs.filter(needsHelp).length}
          queue={showQueue}
          log={
            role === "manager"
              ? () => {
                  setRequestError("");
                  setLogging(true);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
