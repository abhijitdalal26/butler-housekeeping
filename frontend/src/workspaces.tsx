import { LastUpdated, useSnapshot } from "./sync";
import { useState, useEffect, useRef } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  Check,
  ChevronRight,
  ConciergeBell,
  Send,
  RefreshCw,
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
  const { data, failure, updated, refresh } = useSnapshot<Pick<Board, "cleaners" | "team">>(
    selected ? null : "demo/cleaner",
  );
  const people = data?.cleaners;
  useEffect(() => {
    if (people && selectCleaner(people)) setSelected(true);
  }, [people]);
  if (selected) return <>{children}</>;
  const jobs = (data?.team ?? []).flatMap((person) =>
    person.jobs.map((job) => ({
      ...job,
      owner: person.name,
      status: person.id == null ? "Unassigned" : job.started ? "In progress" : "Assigned",
    })),
  ).sort((a, b) => Number(b.priority) - Number(a.priority) || a.room - b.room);
  return (
    <>
      <Header />
      <main className="narrow">
        <h1>Choose your profile</h1>
        <p>View your assigned rooms and deliveries.</p>
        {failure && (
          <button className="action" onClick={refresh}>
            Couldn’t refresh the team. Retry
          </button>
        )}
        {!people ? (
          "Loading team…"
        ) : (
          people.map((c) => (
            <a key={c.id} className="profile" href={cleanerPath(c, people)}>
              <i className={"avatar a" + c.id}>{initials(c.name)}</i>
              {c.name}
              <small>{data?.team?.find((p) => p.id === c.id)?.jobs.length ?? 0} open</small>
              <ChevronRight />
            </a>
          ))
        )}
        {data?.team && (
          <section className="team-overview">
            <h2>Team tasks</h2>
            <LastUpdated at={updated} />
            {!jobs.length && <p>All caught up. No open tasks.</p>}
            {["In progress", "Assigned", "Unassigned"].map((status) => {
              const group = jobs.filter((job) => job.status === status);
              if (!group.length) return null;
              return (
                <article className="team-list" key={status}>
                  <strong data-status={status}>{status} · {group.length}</strong>
                  {group.map((job) => (
                    <div key={job.id}>
                      <span>
                        <b>Room {job.room}</b> · {job.label}
                        {job.priority && <strong className="priority-label">Priority cleaning</strong>}
                      </span>
                      {status !== "Unassigned" && <small>{job.owner}</small>}
                    </div>
                  ))}
                </article>
              );
            })}
          </section>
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
  const [tab, setTab] = useState<
    "Pending" | "In progress" | "Completed" | "Team"
  >(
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
      {tab === "Team" ? (
        <>
          <h1>Team tasks</h1>
          <p>All open jobs · View only</p>
        </>
      ) : (
        <>
          <h1>{person.name.split(" ")[0]}’s tasks</h1>
          <p>
            {count} open · {board.rooms.length}{" "}
            {board.rooms.length === 1 ? "room" : "rooms"}
          </p>
        </>
      )}
      <div className="job-tabs" role="group" aria-label="Filter jobs">
        {(["Pending", "In progress", "Completed", "Team"] as const).map(
          (label) => (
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
          ),
        )}
      </div>
      {tab === "Team" ? (
        board.team?.map((worker) => (
          <article className="team-list" key={worker.id ?? "unassigned"}>
            <strong>
              {worker.name}
              {worker.id === person.id && " (you)"}
            </strong>
            <small>
              {worker.jobs.length
                ? worker.jobs.length + " open"
                : "No open jobs"}
            </small>
            {worker.jobs
              .slice()
              .sort(
                (a, b) =>
                  Number(b.started) - Number(a.started) ||
                  Number(b.priority) - Number(a.priority),
              )
              .map((job) => (
                <div key={job.id}>
                  <span>
                    <b>Room {job.room}</b> · {job.label}
                    {job.priority && (
                      <strong className="priority-label">
                        Priority cleaning
                      </strong>
                    )}
                  </span>
                  <small className={job.started ? "working" : ""}>
                    {job.started ? "In progress" : "Pending"}
                  </small>
                </div>
              ))}
          </article>
        ))
      ) : tab === "Completed" ? (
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
  createdAt: number;
  updates: { status: string; at: number; time: string }[];
  id: string;
  message: string;
  status: string;
  time: string;
  question: string | null;
  reply: string | null;
  canReply: boolean;
};

const replies: Record<string, string> = {
  Processing: "Received. I’m checking your request…",
  Assigned: "Housekeeping has your request. A team member is assigned.",
  "In progress": "Housekeeping started working on your request.",
  Completed: "Housekeeping completed your request.",
  "Instruction recorded": "I’ve saved your instructions for housekeeping.",
  "Under review": "I’ve passed this to our team for review.",
  "With manager": "Your request is with the manager.",
  "Manager reviewed":
    "The manager has reviewed your request. Please check with reception for details.",
  Reviewed: "Our team has reviewed your request.",
};

type Outgoing = { id: string; message: string; reply: boolean; saved: boolean };

export function Guest() {
  const {
    data: room,
    updated,
    failure,
    refresh,
  } = useSnapshot<
    Pick<Room, "number" | "category" | "guestName"> & { history: GuestRecord[] }
  >(stay ? "guest" : null);
  const [draft, edit] = useState("");
  const [target, select] = useState<string>();
  const [outbox, setOutbox] = useState<Outgoing[]>([]);
  const [error, setError] = useState("");
  const retry = useRef("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const records = room?.history ?? [];
  const unsynced = outbox.filter(
    (o) => !records.some((r) => r.id === o.id && (!o.reply || r.reply)),
  );
  const busy = outbox.some((o) => !o.saved);
  const turns = records
    .slice()
    .reverse()
    .map((r) => {
      const reply = unsynced.find((o) => o.reply && o.id === r.id);
      return reply
        ? {
            ...r,
            reply: reply.message,
            canReply: false,
            status: reply.saved ? "Processing" : "Sending…",
          }
        : r;
    });
  const question = turns.find((r) => r.canReply && r.id === target);
  const processing = records.some((r) => r.status === "Processing");
  useEffect(() => {
    if (room) history.replaceState({ stay }, "", "/guest/room-" + room.number);
  }, [room?.number]);
  useEffect(() => {
    const reload = () => location.reload();
    window.addEventListener("popstate", reload);
    return () => window.removeEventListener("popstate", reload);
  }, []);
  useEffect(() => {
    // Poll faster only while a guest is waiting on the assistant.
    if (!processing || document.hidden) return;
    const timer = setTimeout(() => {
      if (!document.hidden) void refresh();
    }, 1200);
    return () => clearTimeout(timer);
  }, [processing, updated, refresh]);
  const events = turns
    .flatMap((r) => [
      { r, at: r.createdAt, update: null },
      ...(r.updates ?? []).map((update) => ({ r, at: update.at, update })),
    ])
    .sort((a, b) => a.at - b.at);
  const last = turns.at(-1);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [
    room?.number,
    last?.id,
    last?.status,
    events.length,
    unsynced.length,
    busy,
    target,
    error,
  ]);
  useEffect(() => {
    if (last?.canReply && !draft && !busy && !unsynced.length) select(last.id);
  }, [last?.id, last?.canReply, busy]);

  function change(value: string) {
    edit(value);
    retry.current = "";
    setError("");
  }
  async function send() {
    if (!draft.trim() || busy) return;
    const id = question?.id || retry.current || crypto.randomUUID();
    const message = draft.trim();
    const reply = !!question;
    setOutbox([...unsynced, { id, message, reply, saved: false }]);
    setError("");
    edit("");
    try {
      if (reply) await api("guest/" + id + "/reply", { message });
      else await api("guest", { id, message });
      retry.current = "";
      setOutbox((prev) =>
        prev.map((o) => (o.id === id ? { ...o, saved: true } : o)),
      );
      select(undefined);
      void refresh();
    } catch (e) {
      retry.current = reply ? "" : id;
      setOutbox((prev) => prev.filter((o) => o.id !== id));
      edit(message);
      setError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Couldn’t confirm delivery. Tap send to retry.",
      );
      void refresh();
    }
  }
  if (!room)
    return (
      <>
        <Header />
        <main className="narrow">
          {!stay || failure ? (
            <div role="alert" className="warning">
              {failure || "Ask reception for your room’s guest link."}
              {stay && <button onClick={() => location.reload()}>Retry</button>}
            </div>
          ) : (
            "Opening your room…"
          )}
        </main>
      </>
    );
  return (
    <main className="guest-chat">
      <div className="chat-top">
        <span className="bell">
          <ConciergeBell />
        </span>
        <div className="guest-identity">
          <strong>Room {room.number}</strong>
          {room.guestName && <strong>{room.guestName}</strong>}
          <small>Butler · Housekeeping</small>
        </div>
        <button aria-label="Refresh" onClick={refresh}>
          <RefreshCw />
        </button>
      </div>
      <aside className="guest-intro">
        <div className="greeting">
          <div>
            <h1>How can we help?</h1>
            <p>Welcome to The Grand Hotel.</p>
          </div>
          <span className="art art3" aria-hidden="true" />
        </div>
        {!question && (
          <div className="suggestions">
            {[
              "Extra towels",
              "Two pillows",
              "Water",
              "Skip cleaning today",
            ].map((label) => (
              <button
                key={label}
                type="button"
                disabled={
                  busy ||
                  draft.toLowerCase().includes(label.toLowerCase()) ||
                  draft.length + label.length + 6 > 800
                }
                onClick={() => {
                  change(
                    draft.trim()
                      ? draft.trim() + ", and " + label.toLowerCase()
                      : label,
                  );
                  input.current?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </aside>
      <section className="guest-messages" aria-label="Housekeeping messages">
        <div
          className="thread"
          role="log"
          aria-label="Guest conversation"
          ref={log}
        >
          {!events.length && !unsynced.length && (
            <div className="incoming first-response">
              <b>Housekeeping</b>Send us a request or choose a suggestion. We’ll
              share updates here.
            </div>
          )}
          {events.map(({ r, update }, index) =>
            update ? (
              <div
                key={r.id + update.status}
                className={
                  "incoming milestone" +
                  (update.status === "Completed" ? " finished" : "")
                }
              >
                <div>
                  <b>Housekeeping</b>
                  <time>{update.time}</time>
                </div>
                {events[index - 1]?.r.id !== r.id && <small>{r.message}</small>}
                {update.status === "Completed" && <CircleCheck />}{" "}
                {replies[update.status] || update.status}
              </div>
            ) : (
              <div key={r.id} className="turn">
                <div className="outgoing">
                  <b>You</b>
                  {r.message}
                  <small>{r.time}</small>
                </div>
                {r.question && (
                  <div className="incoming">
                    <b>Housekeeping</b>
                    {r.question}
                    {r.canReply && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          select(r.id);
                          input.current?.focus();
                        }}
                      >
                        Reply
                      </button>
                    )}
                  </div>
                )}
                {r.reply && (
                  <div className="outgoing">
                    <b>You</b>
                    {r.reply}
                  </div>
                )}
                {!r.canReply &&
                  (!r.updates?.length ||
                    [
                      "Reviewed",
                      "Instruction recorded",
                      "Processing",
                      "Sending…",
                    ].includes(r.status)) && (
                    <div className="incoming">
                      <b>Housekeeping</b>
                      {r.status
                        .split(" · ")
                        .map((s) => replies[s] || s)
                        .join(" ")}
                    </div>
                  )}
              </div>
            ),
          )}
          {unsynced
            .filter((o) => !o.reply)
            .map((o) => (
              <div key={o.id} className="turn">
                <div className="outgoing">
                  <b>You</b>
                  {o.message}
                  <small>{o.saved ? "Sent" : "Sending…"}</small>
                </div>
                {o.saved && (
                  <div className="incoming">
                    <b>Housekeeping</b>
                    {replies.Processing}
                  </div>
                )}
              </div>
            ))}
        </div>
        <form
          className="guest-compose"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {failure && (
            <div role="alert">Updates paused. Retrying automatically.</div>
          )}
          {error && <div role="alert">{error}</div>}
          {question ? (
            <div className="reply-context">
              <span>Replying to “{question.message}”</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => select(undefined)}
              >
                New request
              </button>
            </div>
          ) : null}
          <div className="write">
            <textarea
              ref={input}
              rows={1}
              aria-label={question ? "Your reply" : "Message housekeeping"}
              placeholder={
                question ? "Type your reply…" : "Message housekeeping…"
              }
              maxLength={800}
              value={draft}
              readOnly={busy}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button
              aria-label={question ? "Send reply" : "Send request"}
              disabled={busy || !draft.trim()}
            >
              <Send /> Send
            </button>
          </div>
          <small>Shared demo · Use fictional requests only</small>
        </form>
      </section>
    </main>
  );
}
