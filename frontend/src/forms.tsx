import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Send, X, Plus } from "lucide-react";
import { Board, Panel, Run, initials } from "./model";

type Props = {
  board: Board;
  panel: Panel;
  run: Run;
  open: (p: Panel | null) => void;
  busy: boolean;
  error: string;
};
export function Panels(props: Props) {
  const { panel: p, open, busy, error } = props;
  const dialog = useRef<HTMLDialogElement>(null);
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
        <fieldset disabled={busy}>
          <Body {...props} />
        </fieldset>
        {busy && <p role="status">Saving…</p>}
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}
function Body({ board: b, panel: p, run, open }: Props) {
  const occupied = b.rooms.filter((r) => r.status === "occupied");
  const [guest, setGuest] = useState(occupied[0]);
  const id = useRef(crypto.randomUUID());
  const [message, setMessage] = useState("");
  const [tasks, setTasks] = useState("");
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const lines = (v: string) =>
    v
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  const title = (t: string) => <h2 id="dialog-title">{t}</h2>;
  if (p.type === "guest")
    return (
      <>
        {title("Guest request")}
        {!guest ? (
          <p>
            No occupied rooms. Check in a demo guest from a ready room first.
          </p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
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
              <select
                value={guest.number}
                onChange={(e) => {
                  id.current = crypto.randomUUID();
                  setGuest(
                    occupied.find((r) => r.number === Number(e.target.value))!,
                  );
                }}
              >
                {occupied.map((r) => (
                  <option key={r.number} value={r.number}>
                    {r.number} · {r.category}
                  </option>
                ))}
              </select>
            </label>
            <label>
              How can we help?
              <textarea
                required
                maxLength={800}
                rows={5}
                placeholder="Could I have extra towels? Please skip cleaning today."
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  id.current = crypto.randomUUID();
                }}
              />
            </label>
            <p>Shared demo. Please use fictional requests only.</p>
            <button className="primary" disabled={!message.trim()}>
              <Send />
              Send request
            </button>
          </form>
        )}
      </>
    );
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
            <span>{q.message}</span>
            <ChevronRight />
          </button>
        ))}
        {!b.reviews.length && <p>All caught up.</p>}
      </>
    );
  if (p.type === "review") {
    const q = b.reviews.find((v) => v.id === p.id);
    if (!q) return title("Already reviewed");
    const hasWork = tasks.trim() || notes.trim();
    return (
      <>
        {title("Review · Room " + q.room)}
        <blockquote>{q.message}</blockquote>
        <p>{q.reason}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(
              "requests/" + q.id + "/resolve",
              {
                tasks: lines(tasks),
                notes: lines(notes),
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
        </form>
      </>
    );
  }
  if (!("room" in p)) return null;
  const n = p.room,
    r = b.rooms.find((v) => v.number === n)!;
  if (p.type === "checkout")
    return (
      <>
        {title("Check out room " + n + "?")}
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
  if (p.type === "assign")
    return (
      <>
        {title("Assign cleaner")}
        <p>
          Room {n} · {r.category}
        </p>
        {b.cleaners.map((c) => (
          <button
            className="row"
            key={c.id}
            onClick={() =>
              run(
                "tasks/" + p.task + "/assignee?version=" + p.version,
                { cleaner: c.id },
                c.name + " assigned to room " + n,
              )
            }
          >
            <i className={"avatar a" + c.id}>{initials(c.name)}</i>
            {c.name}
            <div className="space" />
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
      <p className="capitalize">
        {r.status} · {r.category}
        {r.arrival ? " · Arrival today" : ""}
      </p>
      <h3>Open tasks</h3>
      {!r.tasks.length && <p>No open tasks</p>}
      {r.tasks.map((t) => (
        <div className="task" key={t.id}>
          <strong>{t.description}</strong>
          <button
            className="row"
            onClick={() =>
              open({ type: "assign", room: n, task: t.id, version: r.version })
            }
          >
            {b.cleaners.find((c) => c.id === t.cleaner)?.name ??
              "Assign cleaner"}
            <ChevronRight />
          </button>
          <button
            className="action"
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
        </div>
      ))}
      {!!r.notes.length && <h3>Guest notes</h3>}
      {r.notes.map((v, i) => (
        <blockquote key={i}>{v}</blockquote>
      ))}
      {!!r.messages.length && <h3>Original requests</h3>}
      {r.messages.map((v, i) => (
        <p key={i}>{v}</p>
      ))}
      {r.status === "ready" && (
        <button
          className="primary"
          onClick={() =>
            run(
              "rooms/" + n + "/demo-checkin?version=" + r.version,
              undefined,
              "Room " + n + " is occupied",
            )
          }
        >
          <Plus />
          Check in demo guest
        </button>
      )}
      {r.status === "occupied" && (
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
