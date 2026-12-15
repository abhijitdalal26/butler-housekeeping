import { BadgeGuide, TaskBadges } from "./TaskBadges";
import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ConciergeBell,
  Building2,
  CalendarDays,
  Github,
  Search,
  Plus,
  Inbox,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  BrushCleaning,
  BedDouble,
  CircleCheck,
  LogOut,
  UserRoundPlus,
  Sparkles,
  Clock3,
  StickyNote,
  ListChecks,
  Check,
  RefreshCw,
  X,
  UserRound,
} from "lucide-react";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/dm-sans";
import "./styles.css";
import "./workspaces.css";
import { role, desk, supervisor } from "./model";
import { Back, Guest, Picker, Tasks } from "./workspaces";
import { api, Board, Room, Panel, Run, initials } from "./model";
import { ManagerChat } from "./ManagerChat";
import { RequestHistory } from "./RequestHistory";
import { JobHistory } from "./history";
import { Panels } from "./forms";

const groups = [
  ["dirty", "Dirty", BrushCleaning],
  ["occupied", "Occupied", BedDouble],
  ["ready", "Ready", CircleCheck],
] as const;

function App() {
  const [board, setBoard] = useState<Board>();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [receipt, setReceipt] = useState<Panel | null>(null);
  const [search, setSearch] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [selectedStatus, selectStatus] = useState<Room["status"]>("dirty");
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width: 790px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 790px)");
    const update = () => setMobile(media.matches);
    media.addEventListener("change", update);
    update();
    return () => media.removeEventListener("change", update);
  }, []);
  const [hidden, hide] = useState<string[]>([]);
  const seq = useRef(0);
  const timer = useRef<number>(0);
  function open(p: Panel | null) {
    setPanel(p);
    setError("");
    setNotice("");
  }
  async function refresh() {
    const id = ++seq.current;
    try {
      const data = await api("board");
      if (seq.current === id) {
        setBoard(data);
        setStale(false);
      }
    } catch {
      if (seq.current === id) setStale(true);
    }
  }
  useEffect(() => {
    refresh();
    const poll = () => {
      if (!document.hidden) refresh();
    };
    const t = setInterval(poll, 15000);
    window.addEventListener("focus", poll);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", poll);
    };
  }, []);
  const run: Run = async (url, body, message) => {
    if (busy) return false;
    setBusy(true);
    setReceipt(null);
    setError("");
    setNotice("");
    try {
      const data = await api(url, body);
      await refresh();
      if (url === "requests") {
        const submission = body as { room: number; id: string };
        if (desk) {
          message = "Room " + submission.room + " · Request received";
        } else if (data.escalated) {
          message = "Room " + submission.room + " · Sent to manager";
          setReceipt({ type: "approvals", id: submission.id });
        } else if (data.status === "review") {
          message = "Room " + submission.room + " · Sent for staff review";
          setReceipt({ type: "review", id: submission.id });
        } else if (data.status === "done") {
          setReceipt({ type: "detail", room: submission.room });
        } else {
          message = "Request received · Still processing";
        }
      }
      setPanel(
        data.moved && data.status === "occupied"
          ? { type: "detail", room: data.moved, welcome: true }
          : null,
      );
      if (data.moved) {
        selectStatus(data.status);
        hide((h) => h.filter((group) => group !== data.status));
        requestAnimationFrame(() => {
          const card = document.getElementById("room-" + data.moved);
          card?.focus({ preventScroll: true });
          card?.closest("article")?.scrollIntoView({ block: "nearest" });
        });
      }
      setNotice(message);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(
        () => setNotice(""),
        url === "requests" ? 7500 : 3200,
      );
      return true;
    } catch (e) {
      setError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Connection interrupted. Please retry.",
      );
      refresh();
      return false;
    } finally {
      setBusy(false);
    }
  };
  const review = board?.reviews ?? [];
  const approvals = board?.approvals ?? [];
  const searching = !!search.trim();
  const rooms =
    board?.rooms.filter((r) =>
      [
        "room " + r.number,
        r.category,
        ...r.tasks.map(
          (t) =>
            board.cleaners.find((c) => c.id === t.cleaner)?.name ??
            "Unassigned",
        ),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
    ) ?? [];
  const statusTabs = role === "manager" && mobile && !searching;
  function jump(s: Room["status"]) {
    if (statusTabs) {
      selectStatus(s);
      requestAnimationFrame(() => {
        const top = document.getElementById(s);
        if (top && top.getBoundingClientRect().top < 56)
          top.scrollIntoView({ block: "start" });
      });
      return;
    }
    hide((h) => h.filter((x) => x !== s));
    requestAnimationFrame(() =>
      document.getElementById(s)?.scrollIntoView({ behavior: "smooth" }),
    );
  }
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="logo">
            <span>
              <ConciergeBell size={23} />
            </span>
            Butler
          </div>
          <span className="property">
            <Building2 />
            {role === "cleaner" ? "Housekeeping" : "The Grand Hotel"}
          </span>
          <div className="space" />
          {board && (
            <span className="date">
              <CalendarDays />
              {new Date(board.date + "T12:00").toLocaleDateString("en-GB", {
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
          )}
          {role === "manager" && (
            <button
              className="views"
              disabled={!board}
              onClick={() => open({ type: "views" })}
            >
              Roles <ChevronDown />
            </button>
          )}
          {role === "manager" && (
            <>
              <ManagerChat
                board={stale ? undefined : board}
                refresh={refresh}
              />
              <a
                className="repo-link"
                href="https://github.com/abhijitdalal26/butler-housekeeping"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View source on GitHub (opens in a new tab)"
                title="View source on GitHub"
              >
                <Github aria-hidden="true" />
                <span>GitHub</span>
              </a>
            </>
          )}
          <Back />
        </div>
      </header>
      <main className="wrap">
        {role !== "cleaner" && (
          <div className="title">
            <h1>
              {desk ? "Reception" : supervisor ? "Supervisor" : "Housekeeping"}
            </h1>
            <label className="search">
              <Search />
              <input
                aria-label="Search by room, category or cleaner"
                placeholder={desk ? "Room or category" : "Room or cleaner"}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  hide([]);
                  setNotice("");
                }}
              />
              {search && (
                <button aria-label="Clear search" onClick={() => setSearch("")}>
                  <X />
                </button>
              )}
            </label>
            {!supervisor && (
              <button
                className="primary request"
                onClick={() => open({ type: "guest" })}
                disabled={!board || busy}
              >
                <Plus /> Log Guest Request
              </button>
            )}
          </div>
        )}
        {(role === "manager" || supervisor) && <BadgeGuide />}
        {stale && (
          <div className="warning" role="alert">
            {board ? "Showing the last saved board." : "Could not load rooms."}
            <button onClick={refresh}>
              <RefreshCw /> Retry
            </button>
          </div>
        )}
        {error && !panel && (
          <div role="alert" className="warning">
            {error}
            <button aria-label="Dismiss error" onClick={() => setError("")}>
              <X />
            </button>
          </div>
        )}
        {!!approvals.length && (
          <button
            className="review approvalbar"
            onClick={() =>
              open({
                type: "approvals",
                id: approvals.length === 1 ? approvals[0].id : undefined,
              })
            }
          >
            <Inbox />
            <strong>{approvals.length} awaiting manager decision</strong>
            <span className="end">
              {supervisor ? "View" : "Decide"} <ArrowRight />
            </span>
          </button>
        )}
        {!!review.length && (
          <button
            className="review"
            onClick={() =>
              open(
                review.length === 1
                  ? { type: "review", id: review[0].id }
                  : { type: "queue" },
              )
            }
          >
            <Inbox />
            <strong>
              {review.length} item
              {review.length === 1 ? " needs" : "s need"} review
            </strong>
            {review.length === 1 && (
              <span className="preview">
                Room {review[0].room}
                <span> · “{review[0].message}”</span>
              </span>
            )}
            <span className="end">
              Review <ArrowRight />
            </span>
          </button>
        )}
        {!board ? (
          !stale && (
            <div className="grid" aria-label="Loading rooms">
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton" />
              ))}
            </div>
          )
        ) : role === "cleaner" ? (
          <Tasks {...{ board, run, busy }} />
        ) : !rooms.length ? (
          <div className="empty">
            No matching rooms{" "}
            <button onClick={() => setSearch("")}>Clear search</button>
          </div>
        ) : (
          <>
            {supervisor && !searching && (
              <details className="loads">
                <summary>Cleaner workloads</summary>
                {board.cleaners.map((c) => {
                  const jobs = rooms
                    .flatMap((r) => r.tasks)
                    .filter((t) => t.cleaner === c.id);
                  return (
                    <p key={c.id}>
                      {c.name} · {jobs.length} open ·{" "}
                      {jobs.filter((t) => t.started).length} in progress
                    </p>
                  );
                })}
              </details>
            )}
            {!searching && (
              <nav
                className={statusTabs ? "status-tabs" : undefined}
                aria-label={
                  statusTabs ? "Filter rooms by status" : "Jump to room status"
                }
              >
                {groups.map(([s, name]) => (
                  <button
                    key={s}
                    className={s}
                    aria-pressed={statusTabs ? selectedStatus === s : undefined}
                    onClick={() => jump(s)}
                  >
                    {name} <b>{rooms.filter((r) => r.status === s).length}</b>
                  </button>
                ))}
              </nav>
            )}
            <div className={"grid" + (searching ? " filtered" : "")}>
              {groups.map(([s, name, Icon]) => {
                const list = rooms.filter((r) => r.status === s);
                if (searching && !list.length) return null;
                if (statusTabs && s !== selectedStatus) return null;
                const collapsed = !statusTabs && hidden.includes(s);
                return (
                  <section key={s} id={s} className={s} aria-label={name}>
                    {!statusTabs && (
                      <button
                        className="group"
                        aria-expanded={!collapsed}
                        onClick={() =>
                          hide(
                            collapsed
                              ? hidden.filter((x) => x !== s)
                              : [...hidden, s],
                          )
                        }
                      >
                        <Icon />
                        <h2>{name}</h2>
                        <b>{list.length}</b>
                        <div className="space" />
                        {collapsed ? <ChevronRight /> : <ChevronDown />}
                      </button>
                    )}
                    {!collapsed &&
                      (list.length ? (
                        list.map((r) => (
                          <Card
                            key={r.number}
                            r={r}
                            board={board}
                            open={open}
                            run={run}
                            busy={busy}
                          />
                        ))
                      ) : (
                        <div className="empty">No {s} rooms</div>
                      ))}
                  </section>
                );
              })}
            </div>
          </>
        )}
        {board && role === "manager" && <RequestHistory board={board} />}
        {board && (supervisor || role === "manager") && (
          <details
            className="loads"
            onToggle={(e) => setHistoryOpen(e.currentTarget.open)}
          >
            <summary>Completed job history</summary>
            {historyOpen && <JobHistory board={board} />}
          </details>
        )}
        <footer>
          Public demo <span>·</span> Fictional requests only
        </footer>
      </main>
      {notice && (
        <div role="status" className="toast">
          <CircleCheck />
          {notice}
          {receipt && (
            <button onClick={() => open(receipt)}>
              {receipt.type === "detail" ? "View room" : "Review"}
              <ArrowRight />
            </button>
          )}
          <button
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X />
          </button>
        </div>
      )}
      {panel && board && (
        <Panels {...{ panel, board, run, open, error, busy }} />
      )}
    </>
  );
}
type Props = {
  r: Room;
  board: Board;
  open: (p: Panel) => void;
  run: Run;
  busy: boolean;
};
function Card({ r, board, open, run, busy }: Props) {
  const n = r.number,
    t = r.tasks[0],
    person = board.cleaners.find((c) => c.id === t?.cleaner);
  const detail = () => open({ type: "detail", room: n });
  const assign = () =>
    open({ type: "assign", room: n, task: t.id, version: r.version });
  return (
    <article>
      <button
        className="room"
        id={"room-" + n}
        onClick={detail}
        aria-label={"Room " + n + " details"}
      >
        <strong>{n}</strong>
        <span>{r.category}</span>
        <ChevronRight />
      </button>
      {r.arrival && (
        <div className="arrival">
          <Clock3 />
          Arrival today
        </div>
      )}
      {t?.priority && (
        <strong className="priority-label">Priority cleaning</strong>
      )}
      {r.status === "dirty" && t?.started && (
        <small className="progress-label">Cleaning in progress</small>
      )}
      {desk ? (
        <div className="desk">
          {r.status === "dirty" ? (
            <div className="readyline">
              <BrushCleaning />
              {person ? "Assigned to " + person.name : "Awaiting assignment"}
            </div>
          ) : r.status === "occupied" ? (
            <>
              <button className="action" onClick={detail}>
                Guest link
              </button>
              <button
                className="action"
                disabled={busy}
                onClick={() =>
                  open({ type: "checkout", room: n, version: r.version })
                }
              >
                <LogOut />
                Check out
              </button>
            </>
          ) : (
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                open({ type: "checkin", room: n, version: r.version })
              }
            >
              Check in
            </button>
          )}
        </div>
      ) : r.status === "dirty" ? (
        <>
          <button
            className="who"
            onClick={assign}
            aria-label={
              person
                ? "Reassign room " + n + ", currently " + person.name
                : "Unassigned room " + n
            }
          >
            {person ? (
              <>
                <i className={"avatar a" + person.id}>
                  {initials(person.name)}
                </i>
                {person.name}
                <ChevronDown />
              </>
            ) : (
              <>
                <i className="avatar blank">
                  <UserRound />
                </i>
                Unassigned
              </>
            )}
          </button>
          <TaskBadges origin={t?.origin} />
          {person ? (
            <button
              className="action"
              disabled={busy}
              onClick={() =>
                run(
                  "tasks/" + t.id + "/complete?version=" + r.version,
                  undefined,
                  "Room " + n + " is ready",
                )
              }
            >
              <Check />
              Mark cleaned
            </button>
          ) : (
            <button className="action filled" onClick={assign}>
              <UserRoundPlus />
              Assign cleaner
            </button>
          )}
        </>
      ) : r.status === "occupied" ? (
        <>
          <div className="items">
            {r.tasks.length > 0 && (
              <h3 className="eyebrow">
                <ListChecks />
                Open {r.tasks.length === 1 ? "task" : "tasks"}
              </h3>
            )}
            {r.tasks.slice(0, 2).map((task) => (
              <div key={task.id}>
                <div className="workline">
                  <button
                    className="worktext"
                    onClick={() =>
                      open({
                        type: "assign",
                        room: n,
                        task: task.id,
                        version: r.version,
                      })
                    }
                  >
                    <span>
                      {task.description}
                      {task.started && " · In progress"}
                    </span>
                    <small>
                      {board.cleaners.find((c) => c.id === task.cleaner)
                        ?.name ?? "Assign cleaner"}{" "}
                      ▾
                    </small>
                  </button>
                  <button
                    className="done"
                    disabled={busy}
                    aria-label={
                      "Complete " + task.description + " in room " + n
                    }
                    onClick={() =>
                      run(
                        "tasks/" + task.id + "/complete?version=" + r.version,
                        undefined,
                        "Room " + n + " · Task completed",
                      )
                    }
                  >
                    <Check />
                    Done
                  </button>
                </div>
                <TaskBadges origin={task.origin} />
              </div>
            ))}
            {!!r.notes.length && (
              <button className="instructions" onClick={detail}>
                <strong className="eyebrow">
                  <StickyNote />
                  Guest {r.notes.length === 1 ? "instruction" : "instructions"}
                </strong>
                {r.notes.slice(0, 2).map((note, i) => (
                  <span key={i}>{note}</span>
                ))}
              </button>
            )}
            {(r.tasks.length > 2 || r.notes.length > 2) && (
              <button onClick={detail}>View all tasks and notes →</button>
            )}
            {board.reviews.some((q) => q.room === n && q.current) && (
              <button
                onClick={() =>
                  open({
                    type: "review",
                    id: board.reviews.find((q) => q.room === n && q.current)!
                      .id,
                  })
                }
              >
                <Inbox />
                Needs review
              </button>
            )}
            {!t &&
              !r.notes.length &&
              !board.reviews.some((q) => q.room === n && q.current) && (
                <span>No open requests</span>
              )}
          </div>
          {!supervisor && (
            <button
              className="action"
              disabled={busy}
              onClick={() =>
                open({ type: "checkout", room: n, version: r.version })
              }
            >
              <LogOut />
              Check out
            </button>
          )}
        </>
      ) : (
        <div className="readyline">
          <Sparkles />
          Ready for check-in
        </div>
      )}
    </article>
  );
}
createRoot(document.getElementById("root")!).render(
  role === "guest" ? (
    <Guest />
  ) : role === "cleaner" ? (
    <Picker>
      <App />
    </Picker>
  ) : (
    <App />
  ),
);
