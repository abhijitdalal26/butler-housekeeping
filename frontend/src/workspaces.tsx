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
    .filter((r) => r.tasks.length)
    .sort(
      (a, b) =>
        Number(b.tasks.some((t) => t.priority)) -
        Number(a.tasks.some((t) => t.priority)),
    );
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
              {r.tasks.some((t) => t.priority) && (
                <strong className="priority-label">Priority cleaning</strong>
              )}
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

type GuestRecord = {
  id: string;
  message: string;
  status: string;
  time: string;
  question: string | null;
  reply: string | null;
  canReply: boolean;
};

function Clarify({
  item,
  onUpdate,
}: {
  item: GuestRecord;
  onUpdate: () => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="guestbody clarification"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await api("guest/" + item.id + "/reply", { message: text });
          await onUpdate();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Please try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <small>Your message · {item.time}</small>
      <p>{item.message}</p>
      <label>
        {item.question}
        <textarea
          aria-label="Your reply"
          rows={3}
          required
          maxLength={800}
          placeholder="For example, two fresh towels"
          disabled={busy}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <small>If it’s still unclear, our team will review both messages.</small>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy || !text.trim()}>
        <Send />
        {busy ? "Sending…" : "Send reply"}
      </button>
    </form>
  );
}

export function Guest() {
  const [room, setRoom] = useState<
    Pick<Room, "number" | "category" | "guestName"> & {
      history: GuestRecord[];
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
  const [another, setAnother] = useState(false);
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
      setAnother(false);
      await refresh();
      confirm(
        result.status === "waiting"
          ? "One more detail, please."
          : result.escalated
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
  const pending = room?.history.filter((item) => item.canReply) ?? [];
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
                {room.guestName && (
                  <p className="stay-name">Welcome, {room.guestName}!</p>
                )}
                <h1>
                  {pending.length
                    ? "One quick question"
                    : receipt
                      ? "Request sent"
                      : "How can we help?"}
                </h1>
              </div>
              <span className="art art3" />
            </div>
            {pending.map((item) => (
              <Clarify
                key={item.id}
                item={item}
                onUpdate={async () => {
                  confirm("Reply sent. Check the status below.");
                  await refresh();
                }}
              />
            ))}
            {pending.length && !another ? (
              <button
                className="action"
                onClick={() => {
                  change("");
                  confirm("");
                  setAnother(true);
                }}
              >
                Start a separate request
              </button>
            ) : receipt ? (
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
              {room.history
                .filter((item) => !item.canReply)
                .map((item) => (
                  <article key={item.id}>
                    <small>{item.time}</small>
                    <p>{item.message}</p>
                    {item.question && <small>Butler · {item.question}</small>}
                    {item.reply && <p>You · {item.reply}</p>}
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
