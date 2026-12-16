import { LastUpdated, useSnapshot } from "./sync";
import { useState, useEffect, useRef } from "react";
import {
  ArrowUpRight,
  GlassWater,
  BrushCleaning,
  BedDouble,
  Bath,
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
  cleanerPath, employeeNumber, matchesEmployee,
  selectCleaner,
  staffAvailability,
  stay,
  initials,
  Room,
  Run,
} from "./model";

import { Housekeeper } from "./Housekeeper";
import { JobHistory } from "./history";

const quickRequests = [
  { label: "Water bottle", icon: GlassWater },
  { label: "Extra towels", icon: Bath },
  { label: "Clean my room", icon: BrushCleaning },
  { label: "Two pillows", icon: BedDouble },
];

export function Back() {
  return role !== "manager" && role !== "guest" ? (
    <a className="back" target="_blank" rel="noopener" href="/">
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
    ["Housekeeper", "My tasks", "/housekeeping"],
    ["Reception", "Check in & out", "/reception"],
    ["Guest", "Request service", ""],
  ];
  return (
    <div className="switchboard" aria-label="Explore workspaces">
      {links.map(([name, label, url], i) => {
        const content = (
          <>
            <span className={"art art" + i} aria-hidden="true" />
            <span>
              {name}
              <small>{label}</small>
            </span>
            <ArrowUpRight />
          </>
        );
        return url ? (
          <a key={name} href={url} target="_blank" rel="noopener">{content}</a>
        ) : (
          <button key={name} onClick={choose}>{content}</button>
        );
      })}
    </div>
  );
}

type TeamCard = {
  id: number;
  room: number;
  label: string;
  owner: string;
  priority?: boolean;
  finished?: string;
};
type Roster = Pick<Board, "cleaners" | "team"> & { duties: Record<number,string>; completed: TeamCard[] };

export function Picker({ children }: { children: React.ReactNode }) {
  const [selected, setSelected] = useState(false);
  const [tab, setTab] = useState("Assigned");
  const { data, failure, updated, refresh } = useSnapshot<Roster>(
    selected ? null : "demo/cleaner",
  );
  const people = data?.cleaners;
  const [search, setSearch] = useState("");
  const [all,setAll] = useState(false);
  const matches = people?.filter(person=>matchesEmployee(person,search));
  const visible = all || search.trim() ? matches : matches?.slice(0,4);
  useEffect(() => {
    if (people && selectCleaner(people)) setSelected(true);
  }, [people]);
  if (selected) return <>{children}</>;

  const jobs = (data?.team ?? [])
    .flatMap((person) =>
      person.jobs.map((job) => ({ ...job, owner: person.name, assigned: person.id != null })),
    )
    .sort((a, b) => Number(b.priority) - Number(a.priority) || a.room - b.room);
  const unassigned = jobs.filter((job) => !job.assigned);
  const groups: Record<string, TeamCard[]> = {
    Assigned: jobs.filter((job) => job.assigned && !job.started),
    "In progress": jobs.filter((job) => job.started),
    "Completed today": data?.completed ?? [],
  };
  return (
    <>
      <Header />
      <main className="wrap housekeeping">
        <div className="house-intro">
          <div>
            <h1>Housekeeper</h1>
            <p>Team &amp; profiles · Select your profile</p>
          </div>
          <Housekeeper />
        </div>
        {failure && (
          <button className="action" onClick={refresh}>
            Couldn’t refresh the team. Retry
          </button>
        )}
        <div className="profile-search">
          <input type="search" aria-label="Find your profile" placeholder="Name or ID (HK-001)" value={search} onChange={e=>setSearch(e.target.value)}/>
          <a href="#team-overview">Team overview</a>
        </div>
        {matches?.length===0 && <p>No matching profiles. <button onClick={()=>setSearch("")}>Clear search</button></p>}
        <div className="profiles">
          {people ? visible?.map((c) => {
            const tasks = data?.team?.find((p) => p.id === c.id)?.jobs ?? [];
            const current = tasks.find((task) => task.started);
            const status = staffAvailability({
              status: data?.duties[c.id] ?? "Unknown",
              jobs: tasks,
            });
            return (
              <a key={c.id} className="profile" href={cleanerPath(c, people)}>
                <i className="avatar" data-availability={status}>{initials(c.name)}</i>
                <span>
                  {c.name}
                  <small>{employeeNumber(c.id)} · {status === "Queued" ? "Assigned" : status}</small>
                  <small>{current && `Room ${current.room} · `}{tasks.length} open</small>
                </span>
                <ChevronRight />
              </a>
            );
          }) : "Loading team…"}
        </div>
        {!search.trim() && people && people.length > 4 && <button className="op-more" onClick={()=>setAll(!all)}>{all?"Show fewer profiles":"Show all "+people.length+" profiles"}</button>}
        {data && (
          <section id="team-overview" className="team-overview">
            <div className="team-heading">
              <h2>Team overview</h2>
              <LastUpdated at={updated} />
            </div>
            {unassigned.length > 0 && (
              <p className="needs-owner">
                <b>Unassigned</b> · {unassigned.map((j) => "Room " + j.room + " — " + j.label).join(", ")}
              </p>
            )}
            <div className="team-tabs" role="group" aria-label="Task status">
              {Object.entries(groups).map(([name, tasks]) => (
                <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
                  {name === "Completed today" ? "Completed" : name}
                  <b>{tasks.length}</b>
                </button>
              ))}
            </div>
            <div className="team-board">
              {Object.entries(groups).map(([name, tasks]) => (
                <section key={name} className="team-column" data-active={name === tab}>
                  <h3>{name} <span>{tasks.length}</span></h3>
                  {!tasks.length && <p>No tasks {name.toLowerCase()}.</p>}
                  {tasks.map((job) => (
                    <article key={job.id}>
                      <b>Room {job.room}</b>
                      {job.priority && <strong className="priority-label">Priority cleaning</strong>}
                      <p>{job.label}</p>
                      <div>
                        <i className="avatar">{initials(job.owner)}</i>
                        {job.owner}
                        {job.finished && <time>{job.finished}</time>}
                      </div>
                    </article>
                  ))}
                </section>
              ))}
            </div>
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
    "Assigned" | "In progress" | "Completed" | "Team"
  >(
    board.rooms.some((r) => r.tasks.some((t) => !t.started))
      ? "Assigned"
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
      <a className="back" target="_blank" rel="noopener" href="/housekeeping">
        <ArrowLeft />
        Change profile
      </a>
      {tab === "Team" ? (
        <>
          <h1>Team overview</h1>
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
        {(["Assigned", "In progress", "Completed", "Team"] as const).map(
          (label) => (
            <button
              key={label}
              aria-pressed={label === tab}
              onClick={() => setTab(label)}
            >
              {label}
              {label === "Assigned"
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
                    {worker.id == null ? "Unassigned" : job.started ? "In progress" : "Assigned"}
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
            <p>No {tab === "Assigned" ? "assigned jobs" : "jobs in progress"}.</p>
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
                {r.saving && <small role="status">Saving…</small>}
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
                      disabled={busy || r.saving}
                      className="primary"
                      onClick={() => {
                        setTab("In progress");
                        run(
                          "tasks/" + t.id + "/start?version=" + r.version,
                          undefined,
                          "Work started in room " + r.number,
                          { room: r, task: t.id, started: new Date().toISOString() },
                        ).then((ok) => {
                          if (!ok) setTab((current) => current === "In progress" ? "Assigned" : current);
                        });
                      }}
                    >
                      {t.kind === "turnover" ? "Start cleaning" : "Start task"}
                    </button>
                  ) : (
                    <button
                      disabled={busy || r.saving}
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
  dueAt?: number | null;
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
  "Finding a housekeeper": "We have your request and are finding someone to help.",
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

const guestStatusLabels: Record<string, string> = {
  Processing: "Request received",
  "Finding a housekeeper": "Finding someone to help",
  Assigned: "Housekeeping assigned",
  "Under review": "Our team is reviewing",
  "With manager": "A manager is reviewing",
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
  const pendingReply = records.find(r=>r.canReply && !unsynced.some(o=>o.id===r.id));
  const openRequest = pendingReply ?? records.find(r=>/Processing|Assigned|In progress|Finding a housekeeper|Under review|With manager|of .* completed/.test(r.status));
  const processing = records.some((r) => r.status === "Processing");
  useEffect(() => {
    if (room) history.replaceState(history.state, "", "/guest/room-" + room.number);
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
          <h1>{room.guestName ? `Welcome, ${room.guestName}` : "Welcome"}</h1>
          <small>Room {room.number}</small>
          <small>Butler · Housekeeping</small>
        </div>
        <button aria-label="Refresh" onClick={refresh}>
          <RefreshCw />
        </button>
      </div>
      <aside className="guest-intro">
        <div className="greeting">
          <div>
            <h2>{question || pendingReply ? "Reply needed" : openRequest ? "Request status" : "How can we help?"}</h2>
            {question ? <p>{question.question}</p> : openRequest ? <>
              <p className="guest-latest">{openRequest.message}</p>
              {pendingReply ? <button className="guest-followup" onClick={()=>{select(pendingReply.id);input.current?.focus()}}>Answer question <ChevronRight/></button> :
                <p>
                  <strong>{openRequest.status.split(" · ").map((status) => guestStatusLabels[status] ?? status).join(" · ")}</strong>
                  {" · Sent "}{Math.max(0, Math.floor((Date.now() / 1000 - openRequest.createdAt) / 60))} min ago
                  {openRequest.dueAt != null && openRequest.dueAt * 1000 < Date.now() && (
                    <span style={{ display: "block" }}>This is taking longer than expected.</span>
                  )}
                </p>}
            </> : <p>Choose one or more, then tap Send.</p>}
          </div>
          <span className="art art3" aria-hidden="true" />
        </div>
        {!question && (
          <div className="suggestions" role="group" aria-label="Quick requests">
            {quickRequests.map(({ label, icon: Icon }) => (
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
                }}
              >
                {draft.toLowerCase().includes(label.toLowerCase()) ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Icon aria-hidden="true" />
                )}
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
              <b>Housekeeping</b>You can edit your message before sending. We’ll share updates here.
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
                  {r.id !== openRequest?.id && r.dueAt != null && r.dueAt * 1000 < Date.now() && (
                    <small>This is taking longer than expected.</small>
                  )}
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
                      "Finding a housekeeper",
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
          <small>Sample shift · Use fictional requests only</small>
        </form>
      </section>
    </main>
  );
}
