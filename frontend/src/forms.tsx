import { TaskBadges } from "./TaskBadges";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  ChevronDown,
  Send,
  X,
  Plus,
  LoaderCircle,
  StickyNote,
  ListChecks,
  MessagesSquare,
  Clock3,
  UserRoundPlus,
  Inbox,
} from "lucide-react";
import { Board, Panel, Run, Room, initials } from "./model";
import { desk, role, supervisor } from "./model";
import { Workspaces } from "./workspaces";
import { GuestLinks } from "./sharing";

function submissionId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (v, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + v.toString(16).padStart(2, "0"),
  ).join("");
}

type Props = {
  board: Board;
  panel: Panel;
  run: Run;
  open: (p: Panel | null) => void;
  busy: boolean;
  error: string;
};
type RequestRoom = Pick<Room, "number" | "version"> & { category?: string };
function RequestForm({
  occupied,
  run,
  busy,
}: {
  occupied: RequestRoom[];
  run: Run;
  busy: boolean;
}) {
  const [guest, setGuest] = useState<RequestRoom>();
  const [roomNumber, setRoomNumber] = useState("");
  const valid = occupied.some(
    (r) => r.number === guest?.number && r.version === guest.version,
  );
  const id = useRef("");
  const [message, setMessage] = useState("");
  return (
    <>
      <h2 id="dialog-title">Guest request</h2>
      {!occupied.length ? (
        <p>No occupied rooms. Check in a guest before logging a request.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid || !guest) return;
            id.current ||= submissionId();
            run(
              "requests",
              {
                room: guest.number,
                version: guest.version,
                message,
                id: id.current,
              },
              "Request received for room " + guest.number,
            );
          }}
        >
          <label>
            Room
            <input
              required
              inputMode="numeric"
              placeholder="Enter an occupied room number"
              list="occupied-rooms"
              value={roomNumber}
              onChange={(e) => {
                id.current = "";
                setRoomNumber(e.target.value);
                setGuest(
                  occupied.find((r) => String(r.number) === e.target.value),
                );
              }}
            />
            <datalist id="occupied-rooms">
              {occupied.map((r) => (
                <option key={r.number} value={r.number}>
                  {r.category}
                </option>
              ))}
            </datalist>
            {roomNumber && (
              <small>
                {valid
                  ? (guest?.category ?? "Occupied")
                  : guest
                    ? "Room changed. Enter the number again."
                    : "Choose an occupied room."}
              </small>
            )}
          </label>
          <label>
            How can we help?
            <textarea
              required
              maxLength={800}
              rows={2}
              placeholder="Could I have extra towels? Please skip cleaning today."
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                id.current = "";
              }}
            />
          </label>
          {!message && (
            <div className="examples">
              <span>Quick requests</span>
              {[
                [
                  "Task + note",
                  "Can I have extra towels, and please skip cleaning today.",
                ],
                ["Water bottle", "One bottle of water"],
                ["Extra towels", "Extra towels"],
                ["Two items", "Two pillows and a blanket, please."],
                ["Clean room", "Clean my room"],
                ["Manager review", "I want a refund and fresh towels."],
              ].map(([label, sample]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setMessage(sample);
                    id.current = "";
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <p>Sample shift. Please use fictional requests only.</p>
          <button className="primary" disabled={!valid || !message.trim()}>
            {busy ? (
              <>
                <LoaderCircle className="spinner" />
                <span role="status">Sending request…</span>
              </>
            ) : (
              <>
                <Send />
                Send request
              </>
            )}
          </button>
        </form>
      )}
    </>
  );
}
type QuickProps = Omit<Props, "board" | "panel"> & {
  panel: { type: "guest" };
  occupied: RequestRoom[];
};
export function Panels(props: Props | QuickProps) {
  const { panel: p, open, busy, error } = props;
  const saving =
    "board" in props &&
    "room" in p &&
    props.board.rooms.some((r) => r.number === p.room && r.saving);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.scrollTo(0, 0);
  }, [p]);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      className={p.type === "detail" ? "drawer" : ""}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) open(null);
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !busy) open(null);
      }}
    >
      <div className="content" key={JSON.stringify(p)}>
        <button
          className="close"
          aria-label="Close"
          disabled={busy}
          onClick={() => open(null)}
        >
          <X />
        </button>
        <fieldset disabled={busy || saving}>
          {"occupied" in props ? (
            <RequestForm {...props} />
          ) : (
            <Body {...props} />
          )}
        </fieldset>
        {(busy || saving) && p.type !== "guest" && <p role="status">Saving…</p>}
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}
function Body({ board: b, panel: p, run, open, busy }: Props) {
  const occupied = b.rooms.filter((r) => r.status === "occupied");
  const [guestName, setGuestName] = useState("");

  const [tasks, setTasks] = useState("");
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [escalating, escalate] = useState(false);
  const lines = (v: string) =>
    v
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  const title = (t: string) => <h2 id="dialog-title">{t}</h2>;
  if (p.type === "views")
    return (
      <>
        {title("Choose a role")}
        <Workspaces choose={() => open({ type: "links" })} />
      </>
    );
  if (p.type === "links")
    return (
      <>
        {title("Guest access")}
        <p>
          Open a room or scan its QR code to try the guest view. Links expire at
          checkout.
        </p>
        <GuestLinks rooms={occupied} />
      </>
    );
  if (p.type === "guest")
    return <RequestForm occupied={occupied} run={run} busy={busy} />;
  if (p.type === "approvals") {
    if (!p.id)
      return (
        <>
          {title("Manager decisions")}
          {b.approvals.map((q) => (
            <button
              key={q.id}
              className="row"
              onClick={() => open({ type: "approvals", id: q.id })}
            >
              <strong>Room {q.room}</strong>
              <span>
                {q.message}
                <br />
                <small>{q.received}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
          {!b.approvals.length && <p>All caught up.</p>}
        </>
      );
    const q = b.approvals.find((a) => a.id === p.id);
    if (!q) return title("Decision already recorded");
    const decide = (decision: string) =>
      run(
        "requests/" + q.id + "/decision",
        { decision, outcome: reason },
        "Room " + q.room + " · " + decision,
      );
    return (
      <>
        {title("Decision · Room " + q.room)}
        <small>
          {q.received}
          {q.previous && " · Previous stay"}
        </small>
        <blockquote>{q.message}</blockquote>
        <p>{q.reason}</p>
        {!!q.assigned.length && (
          <p>Already dispatched · {q.assigned.join(", ")}</p>
        )}
        {supervisor ? (
          <p>Waiting for a manager. Only a manager can record this decision.</p>
        ) : (
          <>
            <p>
              This records a decision only. No payment is made or message sent
              to the guest.
            </p>
            <form onSubmit={(e) => e.preventDefault()}>
              <label>
                Decision note
                <textarea
                  rows={3}
                  maxLength={800}
                  placeholder="Reason and next steps"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <div className="decisionbuttons">
                <button
                  type="button"
                  className="action"
                  disabled={!reason.trim()}
                  onClick={() => decide("Declined")}
                >
                  Decline
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={!reason.trim()}
                  onClick={() => decide("Approved")}
                >
                  Approve
                </button>
              </div>
            </form>
          </>
        )}
      </>
    );
  }
  if (p.type === "queue")
    return (
      <>
        {title("Needs review")}
        {b.reviews.map((q) => (
          <button
            key={q.id}
            className="row"
            onClick={() => open({ type: "review", id: q.id })}
          >
            <strong>Room {q.room}</strong>
            <span>
              {q.message}
              <br />
              <small>
                {q.received}
                {q.previous && " · Previous stay"}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))}
        {!b.reviews.length && <p>All caught up.</p>}
      </>
    );
  if (p.type === "review") {
    const q = b.reviews.find((v) => v.id === p.id);
    if (!q) return title("Already reviewed");
    const hasWork = q.current && (tasks.trim() || notes.trim());
    return (
      <>
        {title("Review · Room " + q.room)}
        <small>
          {q.received}
          {q.previous && " · Previous stay"}
        </small>
        <blockquote>{q.message}</blockquote>
        <p>{q.reason}</p>
        {!!q.assigned.length && (
          <p>Already dispatched · {q.assigned.join(", ")}</p>
        )}
        {q.decision && <p>{q.decision}</p>}
        {escalating ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(
                "requests/" + q.id + "/escalate",
                { reason },
                "Room " + q.room + " · Sent to manager",
              );
            }}
          >
            <label>
              Why does this need a manager?
              <textarea
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button className="primary" disabled={!reason.trim()}>
              Send to manager
            </button>
            <button
              className="action"
              type="button"
              onClick={() => escalate(false)}
            >
              Back to review
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(
                "requests/" + q.id + "/resolve",
                {
                  tasks: q.current ? lines(tasks) : [],
                  notes: q.current ? lines(notes) : [],
                  reason: hasWork ? "" : reason,
                },
                "Review resolved for room " + q.room,
              );
            }}
          >
            {q.current && (
              <>
                <label>
                  Tasks
                  <textarea
                    rows={2}
                    placeholder="One task per line"
                    value={tasks}
                    onChange={(e) => setTasks(e.target.value)}
                  />
                </label>
                <label>
                  Notes
                  <textarea
                    rows={2}
                    placeholder="One instruction per line"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>
              </>
            )}
            {!hasWork && (
              <label>
                {q.current ? "Or close without action" : "Record the outcome"}
                <input
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason for closing"
                />
              </label>
            )}
            <button className="primary" disabled={!hasWork && !reason.trim()}>
              <Check />
              Resolve request
            </button>
            {!q.decision && !hasWork && (
              <button
                type="button"
                className="action"
                onClick={() => escalate(true)}
              >
                Escalate to manager
              </button>
            )}
          </form>
        )}
      </>
    );
  }
  if (!("room" in p)) return null;
  const n = p.room,
    r = b.rooms.find((v) => v.number === n);
  if (!r)
    return (
      <>
        {title("Room unavailable")}
        <p>Room {n} isn’t in this hotel. Check the number and try again.</p>
        <button className="primary" onClick={() => open(null)}>
          Back to search
        </button>
      </>
    );
  const pending = b.reviews.filter((q) => q.room === n && q.current);
  const canSetArrival = (desk || role === "manager") && r.status !== "occupied";
  const selected =
    p.type === "assign" ? r.tasks.find((t) => t.id === p.task) : undefined;
  if (
    (p.type !== "detail" && p.version !== r.version) ||
    (p.type === "assign" && !selected)
  )
    return (
      <>
        {title("Room " + n + " has changed")}
        <p>Check the latest tasks before continuing.</p>
        <button
          className="primary"
          onClick={() => open({ type: "detail", room: n })}
        >
          View updated room
        </button>
      </>
    );
  if (p.type === "checkin")
    return (
      <>
        {title("Check in room " + n)}
        <p>
          {r.category} · Ready {r.arrival && "· Arrival today"}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!guestName.trim()) return;
            run(
              "rooms/" + n + "/demo-checkin?version=" + r.version,
              { guestName: guestName.trim() },
              "Room " + n + " checked in",
            );
          }}
        >
          <label>
            Guest name
            <input
              required
              autoComplete="off"
              maxLength={60}
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="e.g. Asha"
              aria-describedby="name-hint"
            />
          </label>
          <p id="name-hint">
            Use a fictional first name for this public demo. It appears in the
            welcome message.
          </p>
          <div className="check-actions">
            <button type="button" className="action" onClick={() => open(null)}>
              Cancel
            </button>
            <button className="primary" disabled={!guestName.trim()}>
              Confirm check-in
            </button>
          </div>
        </form>
      </>
    );
  if (p.type === "checkout")
    return (
      <>
        {title("Check out room " + n + "?")}
        {r.guestName && <p className="stay-name">Guest · {r.guestName}</p>}
        {!!r.outstanding && (
          <p className="warning">
            Unfinished guest items · {r.outstanding}. Check with housekeeping
            before checkout.
          </p>
        )}
        {!!r.tasks.length && (
          <>
            <strong>Still open</strong>
            <ul>
              {r.tasks.map((t) => (
                <li key={t.id}>
                  {t.description} ·{" "}
                  {b.cleaners.find((c) => c.id === t.cleaner)?.name ??
                    "Unassigned"}
                </li>
              ))}
            </ul>
          </>
        )}
        {!!pending.length && <p>Awaiting review · {pending.length}</p>}
        <p>
          The room will move to Dirty with a new cleaning task. Unfinished guest
          tasks will go to review.
        </p>
        <button
          className="primary"
          onClick={() =>
            run(
              "rooms/" + n + "/checkout?version=" + p.version,
              undefined,
              "Room " + n + " moved to Dirty",
            )
          }
        >
          Confirm checkout
        </button>
      </>
    );
  if (p.type === "assign" && selected)
    return (
      <>
        {title(
          selected?.cleaner ? "Reassign housekeeper" : "Assign housekeeper",
        )}
        <p>
          Room {n} · {selected?.description ?? r.category}
        </p>
        {!b.cleaners.some((c) => c.onDuty !== false) && (
          <p>No one is on duty. Open Team to update shift coverage.</p>
        )}
        {b.cleaners
          .filter((c) => c.onDuty !== false)
          .map((c) => (
            <button
              className="row"
              key={c.id}
              onClick={() =>
                (!selected.started ||
                  selected.cleaner === c.id ||
                  window.confirm(
                    "Confirm the previous housekeeper has stopped work before handing off this task.",
                  )) &&
                run(
                  "tasks/" + p.task + "/assignee?version=" + p.version,
                  { cleaner: c.id },
                  c.name + " assigned to room " + n,
                  { room: r, task: selected.id, cleaner: c.id },
                )
              }
            >
              <i className={"avatar a" + c.id}>{initials(c.name)}</i>
              {c.name}
              <div className="space" />
              <small>
                {c.openJobs ??
                  b.rooms
                    .flatMap((room) => room.tasks)
                    .filter((t) => t.cleaner === c.id).length}{" "}
                open
              </small>
              {r.tasks.find((v) => v.id === p.task)?.cleaner === c.id ? (
                <Check />
              ) : (
                <ChevronRight />
              )}
            </button>
          ))}
      </>
    );
  return (
    <>
      {title("Room " + n)}
      <div className={"room-meta " + r.status}>
        <strong>{r.status}</strong>
        {r.category}
        {canSetArrival ? (
          <label className="schedule-date">Expected arrival
            <input type="date" min={b.date} defaultValue={r.arrivalDate ?? ""} key={r.version}
              onChange={(e) => {
                const day=e.target.value;
                if (e.target.validity.valid && day && day!==r.arrivalDate)
                  run("rooms/"+n+"/arrival",{arrival:true,day,version:r.version},"Room "+n+" · Arrival "+day);
              }}/>
            {r.arrivalDate && <button type="button" onClick={()=>run("rooms/"+n+"/arrival",{arrival:false,version:r.version},"Arrival removed")}>Clear</button>}
          </label>
        ) : r.arrivalDate && <span className="arrival"><Clock3 />{r.arrival ? "Arrival today" : r.arrivalDate}</span>}
      </div>
      {p.welcome && r.guestLink && (
        <strong role="status">Checked in · Guest link ready</strong>
      )}
      {b.approvals
        .filter((a) => a.room === n)
        .map((a) => (
          <button
            className="review"
            key={a.id}
            onClick={() => open({ type: "approvals", id: a.id })}
          >
            {a.previous ? "Previous stay · " : ""}Manager decision pending{" "}
            <ChevronRight />
          </button>
        ))}
      {supervisor && pending.map((q) => (
        <button
          key={q.id}
          className="review"
          onClick={() => open({ type: "review", id: q.id })}
        >
          <Inbox /> Review request <ChevronRight />
        </button>
      ))}
      {!!r.notes.length && (
        <div className="instructions">
          <h3 className="eyebrow">
            <StickyNote />
            Guest instructions
          </h3>
          {r.notes.map((v, i) => (
            <span key={i}>{v}</span>
          ))}
        </div>
      )}
      {r.guestLink && (
        <>
          <h3 className="section-title">Guest access</h3>
          <GuestLinks rooms={[r]} welcome={p.welcome} />
        </>
      )}
      {desk && r.status === "dirty" && (
        <p>
          {b.cleaners.find((c) => c.id === r.tasks[0]?.cleaner)?.name ??
            "No housekeeper assigned"}{" "}
          · {r.tasks[0]?.started ? "Cleaning in progress" : "Cleaning pending"}
        </p>
      )}
      {!desk && (
        <>
          <h3 className="section-title">
            <ListChecks />
            Open tasks <small>{r.tasks.length}</small>
          </h3>
          {!r.tasks.length && <p>No open tasks</p>}
          {r.tasks.map((t) => (
            <div className="task" key={t.id}>
              <strong>
                {t.description}
                {t.priority && " · Priority"}
                {t.started && " · In progress"}
              </strong>
              <TaskBadges origin={t.origin} />
              {role==="manager" && t.kind==="turnover" && !t.started && !t.priority && (
                <button className="action" onClick={()=>run("manager/dispatch",{targets:[{room:n,task:t.id,version:r.version}]},"Priority cleaning · Room "+n)}>Prioritize cleaning</button>
              )}
              {supervisor ? (
                <>
                  <button
                    className="row"
                    onClick={() =>
                      open({
                        type: "assign",
                        room: n,
                        task: t.id,
                        version: r.version,
                      })
                    }
                  >
                    {t.cleaner ? (
                      <>
                        <span>Assigned housekeeper</span>
                        {b.cleaners.find((c) => c.id === t.cleaner)?.name}
                        <ChevronDown />
                      </>
                    ) : (
                      <>
                        <UserRoundPlus />
                        Assign housekeeper
                        <ChevronRight />
                      </>
                    )}
                  </button>
                  <button
                    className="action filled"
                    onClick={() =>
                      run(
                        "tasks/" + t.id + "/complete?version=" + r.version,
                        undefined,
                        t.kind === "guest"
                          ? "Task completed"
                          : "Room " + n + " is ready",
                      )
                    }
                  >
                    <Check />
                    {t.kind === "guest" ? "Complete task" : "Mark cleaned"}
                  </button>
                </>
              ) : (
                <p>{b.cleaners.find((c) => c.id === t.cleaner)?.name ?? "Unassigned"}</p>
              )}
            </div>
          ))}
        </>
      )}
      {!!r.completed?.length && (
        <details className="history">
          <summary className="section-title">
            Completed this stay · {r.completed.length}
          </summary>
          {r.completed.map((t) => (
            <blockquote key={t.id}>
              {t.description}
              <TaskBadges origin={t.origin} />
              <small>
                {t.cleaner || "Unassigned"} · {t.time}
              </small>
            </blockquote>
          ))}
        </details>
      )}
      {!!r.messages.length && (
        <details className="history" open={r.messages.length <= 2}>
          <summary className="section-title">
            <MessagesSquare />
            Original requests <small>{r.messages.length}</small>
            <ChevronDown />
          </summary>
          {r.messages.map((v) => (
            <blockquote key={v.id}>
              <small>
                {v.received} ·{" "}
                {v.status === "review"
                  ? "Needs review"
                  : v.status === "waiting"
                    ? "Awaiting guest"
                    : v.status === "processing"
                      ? "Processing"
                      : v.decision === "Awaiting manager decision"
                        ? "With manager"
                        : v.resolution
                          ? "Closed"
                          : "Processed"}
              </small>
              {v.text}
              {v.resolution && <small>{v.resolution}</small>}
              {v.decision && <small>Manager · {v.decision}</small>}
            </blockquote>
          ))}
        </details>
      )}
      {!supervisor && r.status === "ready" && (
        <button
          className="primary"
          onClick={() => open({ type: "checkin", room: n, version: r.version })}
        >
          <Plus />
          Check in
        </button>
      )}
      {!supervisor && r.status === "occupied" && (
        <button
          className="action"
          onClick={() =>
            open({ type: "checkout", room: n, version: r.version })
          }
        >
          Check out
        </button>
      )}
    </>
  );
}
