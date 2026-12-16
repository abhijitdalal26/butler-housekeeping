import { useRef, useState } from "react";
import { Play, X, CheckCircle2, Clock3 } from "lucide-react";
const steps = [
  [
    "10:00",
    "Request received",
    "A guest asks for water. The guest wait starts now.",
    "Assign to Maya",
    0,
  ],
  [
    "10:01",
    "Assigned to Maya",
    "Maya has five minutes to accept. The delivery target stays at 10:15.",
    "Accept",
    1,
  ],
  [
    "10:02",
    "Accepted",
    "Maya has accepted the task. The guest is still waiting.",
    "Start delivery",
    2,
  ],
  [
    "10:03",
    "In progress",
    "Work time starts now. A manager can coordinate a handoff if needed.",
    "Finish delivery",
    3,
  ],
  [
    "10:07",
    "Delivered",
    "The guest sees completion. Reports show seven minutes total and four minutes of work.",
    "Start again",
    7,
  ],
  [
    "10:06",
    "No reply from Maya",
    "The next dispatch check flags the missed response and looks for available staff. The original target stays at 10:15.",
    "Assign to Leo",
    6,
  ],
  [
    "10:07",
    "Assigned to Leo",
    "Leo gets a new response window. The guest has already waited seven minutes.",
    "Accept and start",
    7,
  ],
  [
    "10:08",
    "In progress",
    "Leo starts the delivery. The guest’s original wait continues.",
    "Finish delivery",
    8,
  ],
  [
    "10:11",
    "Delivered",
    "Reports show eleven minutes total and three minutes of work. The manager can see the transfer.",
    "Start again",
    11,
  ],
] as const;
export function Practice() {
  const ref = useRef<HTMLDialogElement>(null);
  const [index, set] = useState(0);
  const [when, title, detail, action, wait] = steps[index];
  const done = index === 4 || index === 8;
  return (
    <>
      <button
        className="practice-launch"
        onClick={() => {
          set(0);
          ref.current?.showModal();
        }}
      >
        <Play />
        Practice a request
      </button>
      <dialog className="practice" ref={ref} aria-label="Practice a request">
        <div className="op-title">
          <strong>Practice only · No live changes</strong>
          <button
            aria-label="Close practice"
            onClick={() => ref.current?.close()}
          >
            <X />
          </button>
        </div>
        <h2>Room 407 · Water bottle</h2>
        <div aria-live="polite">
          <div className="practice-time">
            {done ? <CheckCircle2 /> : <Clock3 />}
            {when} · {title}
          </div>
          <progress aria-label="Time to service target" value={wait} max={15} />
          <div className="op-title">
            <small>
              {done ? "Total wait" : "Guest waiting"} · {wait} min
            </small>
            <small>Target · 10:15</small>
          </div>
          <p>{detail}</p>
        </div>
        <div className="op-title">
          {index === 1 ? (
            <button onClick={() => set(5)}>Try no response</button>
          ) : (
            <button
              disabled={!index}
              onClick={() => set(index === 5 ? 1 : index - 1)}
            >
              Back
            </button>
          )}
          <button className="primary" onClick={() => set(done ? 0 : index + 1)}>
            {action}
          </button>
        </div>
      </dialog>
    </>
  );
}
