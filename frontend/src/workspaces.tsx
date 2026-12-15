import { useState, useEffect, useRef } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  Check,
  ChevronRight,
  ConciergeBell,
  Send,
  Clock3,
  CircleCheck,
  StickyNote,
} from "lucide-react";
import {
  api,
  Board,
  role,
  cleanerPath,
  selectCleaner,
  stay,
  initials,
  Room,
  Run,
} from "./model";

import { JobHistory } from "./history";

export function Back() {
  return role !== "manager" && role !== "guest" ? (
    <a className="back" href="/">
      <ArrowLeft /> Manager
    </a>
  ) : null;
}
function Header() {
  return (
    <header>
      <div className="wrap bar">
        <div className="logo">
          <span>
            <ConciergeBell />
          </span>
          Butler
        </div>
        <div className="property">The Grand Hotel</div>
        <div className="space" />
        <Back />
      </div>
    </header>
  );
}

export function Workspaces({ choose }: { choose: () => void }) {
  const links = [
    ["Supervisor", "Assign & review", "/supervisor"],
    ["Cleaner", "My tasks", "/cleaner"],
    ["Reception", "Check in & out", "/reception"],
    ["Guest", "Request service", ""],
  ];
  return (
    <div className="switchboard" aria-label="Explore workspaces">
      {links.map(([name, label, url], i) => (
        <button
          key={name}
          onClick={() => (url ? location.assign(url) : choose())}
        >
          <span className={"art art" + i} aria-hidden="true" />
          <span>
            {name}
            <small>{label}</small>
          </span>
          <ArrowUpRight />
        </button>
      ))}
    </div>
  );
}

export function Picker({ children }: { children: React.ReactNode }) {
  const [selected, setSelected] = useState(false);
  const [people, setPeople] = useState<Board["cleaners"]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api("demo/cleaner")
      .then(({ cleaners }) => {
        if (selectCleaner(cleaners)) setSelected(true);
        else setPeople(cleaners);
      })
      .catch(() => setFailed(true));
  }, []);
  if (selected) return <>{children}</>;
  return (
    <>
      <Header />
      <main className="narrow">
        <h1>Choose your profile</h1>
        <p>View your assigned rooms and deliveries.</p>
        {failed ? (
          <button className="action" onClick={() => location.reload()}>
            Couldn’t load profiles. Retry
          </button>
        ) : !people ? (
          "Loading team…"
        ) : (
          people.map((c) => (
            <a key={c.id} className="profile" href={cleanerPath(c, people)}>
              <i className={"avatar a" + c.id}>{initials(c.name)}</i>
              {c.name}
              <ChevronRight />
            </a>
          ))
        )}
      </main>
    </>
  );
}

export function Tasks({
  board,
  run,
  busy,
}: {
  board: Board;
  run: Run;
  busy: boolean;
}) {
  const person = board.cleaners[0];
  const [tab, setTab] = useState<"Pending" | "In progress" | "Completed">(
    board.rooms.some((r) => r.tasks.some((t) => !t.started))
      ? "Pending"
      : "In progress",
  );
  const jobs = board.rooms.flatMap((r) => r.tasks);
  const count = jobs.length;
  const active = jobs.filter((t) => t.started).length;
  const rooms = board.rooms
    .map((r) => ({
      ...r,
      tasks: r.tasks.filter(
        (t) => Boolean(t.started) === (tab === "In progress"),
      ),
    }))
    .filter((r) => r.tasks.length);
  return (
    <div className="narrow shift">
      <a className="back" href="/cleaner">
        <ArrowLeft />
        Change profile
      </a>
      <h1>{person.name.split(" ")[0]}’s tasks</h1>
      <p>
        {count} open · {board.rooms.length}{" "}
        {board.rooms.length === 1 ? "room" : "rooms"}
      </p>
      <div className="job-tabs" role="group" aria-label="Filter jobs">
        {(["Pending", "In progress", "Completed"] as const).map((label) => (
          <button
            key={label}
            aria-pressed={label === tab}
            onClick={() => setTab(label)}
          >
            {label}
            {label === "Pending"
              ? " " + (count - active)
              : label === "In progress"
                ? " " + active
                : ""}
          </button>
        ))}
      </div>
      {tab === "Completed" ? (
        <JobHistory board={board} />
      ) : (
        <>
          {count > 0 && !rooms.length && (
            <p>No {tab === "Pending" ? "pending jobs" : "jobs in progress"}.</p>
          )}
          {!count && (
            <div className="caught">
              <CircleCheck />
              All caught up<small>New assignments will appear here.</small>
            </div>
          )}
          {rooms.map((r) => (
            <article key={r.number} className="job">
              <div className={"room-meta " + r.status}>
                <strong>Room {r.number}</strong>
                {r.status}
                {r.arrival && (
                  <span className="arrival">
                    <Clock3 />
                    Arrival today
                  </span>
                )}
              </div>
              {r.notes.map((n, i) => (
                <p key={i} className="instructions">
                  <StickyNote /> {n}
                </p>
              ))}
              {r.tasks.map((t) => (
                <div className="jobline" key={t.id}>
                  <strong>
                    {t.description}
                    <small className="progress-label">
                      {t.started ? "In progress" : "Assigned"}
                    </small>
                  </strong>
                  {!t.started ? (
                    <button
                      disabled={busy}
                      className="primary"
                      onClick={() =>
                        run(
                          "tasks/" + t.id + "/start?version=" + r.version,
                          undefined,
                          "Work started in room " + r.number,
                        ).then((ok) => {
                          if (ok) setTab("In progress");
                        })
                      }
                    >
                      {t.kind === "turnover" ? "Start cleaning" : "Start task"}
                    </button>
                  ) : (
                    <button
                      disabled={busy}
                      className="primary"
                      onClick={() =>
                        run(
                          "tasks/" + t.id + "/complete?version=" + r.version,
                          undefined,
                          "Room " +
                            r.number +
                            (t.kind === "turnover"
                              ? " is ready"
                              : " · Task completed"),
                        )
                      }
                    >
                      <Check />
                      {t.kind === "turnover" ? "Mark cleaned" : "Done"}
                    </button>
                  )}
                </div>
              ))}
            </article>
          ))}
        </>
      )}
    </div>
  );
}

export function Guest() {
  const [room, setRoom] = useState<
    Pick<Room, "number" | "category"> & {
      history: { message: string; status: string; time: string }[];
    }
  >();
  const [offline, setOffline] = useState(false);
  const seq = useRef(0);
  async function refresh() {
    const n = ++seq.current;
    try {
      const info = await api("guest");
      if (n !== seq.current) return;
      setRoom(info);
      setOffline(false);
    } catch (e) {
      if (n !== seq.current) return;
      const expired = e instanceof Error && e.message.includes("expired");
      if (expired) {
        setRoom(undefined);
        history.replaceState(null, "", "/guest");
      }
      setOffline(true);
      setError(
        expired ? e.message : "Unable to refresh your requests. Please retry.",
      );
    }
  }
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, edit] = useState("");
  const [receipt, confirm] = useState("");
  const id = useRef("");
  function change(text: string) {
    edit(text);
    id.current = "";
    setError("");
  }
  useEffect(() => {
    const reload = () => location.reload();
    window.addEventListener("popstate", reload);
    if (!stay) setError("Ask reception for your room’s guest link.");
    else refresh();
    const poll = () => {
      if (!document.hidden && stay) refresh();
    };
    const timer = setInterval(poll, 15000);
    window.addEventListener("focus", poll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", poll);
      window.removeEventListener("popstate", reload);
    };
  }, []);
  async function send() {
    setBusy(true);
    setError("");
    try {
      id.current ||= crypto.randomUUID();
      const result = await api("guest", { id: id.current, message });
      refresh();
      confirm(
        result.escalated
          ? "Your request is with the manager for review."
          : result.status === "done"
            ? "Housekeeping has received your request."
            : "Our team will review your message.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Header />
      <main className="narrow stay">
        {!room ? (
          error ? (
            <div role="alert" className="warning">
              {error}
              <button onClick={() => location.reload()}>Retry</button>
            </div>
          ) : (
            "Opening your room…"
          )
        ) : (
          <>
            <div className="welcome">
              <div>
                <span>
                  Room {room.number} · {room.category}
                </span>
                <h1>{receipt ? "Request sent" : "How can we help?"}</h1>
              </div>
              <span className="art art3" />
            </div>
            {receipt ? (
              <div className="guestbody" role="status">
                <CircleCheck />
                <p>{receipt}</p>
                <button
                  className="action"
                  onClick={() => {
                    change("");
                    confirm("");
                  }}
                >
                  New request
                </button>
              </div>
            ) : (
              <form
                className="guestbody"
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
              >
                <label>
                  Message housekeeping
                  <textarea
                    rows={4}
                    required
                    maxLength={800}
                    placeholder="Could we have two extra towels?"
                    value={message}
                    disabled={busy}
                    onChange={(e) => change(e.target.value)}
                  />
                </label>
                <div className="examples">
                  {[
                    "Extra towels",
                    "Two pillows",
                    "Water",
                    "Skip cleaning today",
                  ].map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={
                        busy ||
                        message.toLowerCase().includes(v.toLowerCase()) ||
                        message.length + v.length + 6 > 800
                      }
                      onClick={() =>
                        change(
                          message.trim()
                            ? message.trim() + ", and " + v.toLowerCase()
                            : v,
                        )
                      }
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <p>Shared demo · Please use fictional requests only.</p>
                {error && (
                  <p role="alert" className="warning">
                    {error}
                  </p>
                )}
                <button className="primary" disabled={busy || !message.trim()}>
                  <Send />
                  {busy ? "Sending…" : "Send request"}
                </button>
              </form>
            )}
            <div className="guesthistory">
              <div>
                <h2>My requests</h2>
                <button onClick={refresh}>Refresh</button>
              </div>
              {offline && (
                <p role="alert">Updates paused. Tap Refresh to retry.</p>
              )}
              {!room.history.length && (
                <p>Requests sent from this link will appear here.</p>
              )}
              {room.history.map((item, i) => (
                <article key={i}>
                  <small>{item.time}</small>
                  <p>{item.message}</p>
                  <strong>{item.status}</strong>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}
