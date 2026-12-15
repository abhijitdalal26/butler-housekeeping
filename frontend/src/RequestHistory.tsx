import { useState, useEffect } from "react";
import { api, Board } from "./model";

type Records = {
  timezone: string;
  requests: {
    id: string;
    room: number;
    current: boolean;
    message: string;
    question: string | null;
    reply: string | null;
    received: string;
    source: string;
    states: string[];
    outcome: string;
  }[];
};

export function RequestHistory({ board }: { board: Board }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="loads" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Guest request history</summary>
      {open && <RequestList board={board} />}
    </details>
  );
}

function RequestList({ board }: { board: Board }) {
  const [room, setRoom] = useState("");
  const [day, setDay] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const [result, setResult] = useState<{ path: string; data: Records }>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const params = new URLSearchParams();
  if (room) params.set("room", room);
  if (day) params.set("day", day);
  const path = "manager/requests?" + params;
  const data = result?.path === path ? result.data : undefined;
  useEffect(() => {
    let current = true;
    api(path)
      .then((data) => {
        if (current) {
          setResult({ path, data });
          setFailed(false);
        }
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [path, board, retry]);
  const rows = data?.requests.filter(
    (r) =>
      (!source || r.source === source) &&
      (!status ||
        (status === "Unresolved"
          ? !r.states.includes("Resolved")
          : r.states.includes(status))),
  );
  return (
    <div className="job-history requests">
      <div className="job-filters">
        <label>
          Room
          <select value={room} onChange={(e) => setRoom(e.target.value)}>
            <option value="">All rooms</option>
            {board.rooms.map((r) => (
              <option key={r.number}>{r.number}</option>
            ))}
          </select>
        </label>
        <label>
          Received on
          <input
            type="date"
            value={day}
            max={board.date}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {[
              "Unresolved",
              "Needs review",
              "Awaiting approval",
              "Awaiting guest",
              "Processing",
              "Pending work",
              "In progress",
              "Resolved",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Source
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">All sources</option>
            {["Guest link", "Staff", "Demo"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {(room || day || status || source) && (
          <button
            className="action"
            onClick={() => {
              setRoom("");
              setDay("");
              setStatus("");
              setSource("");
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      {failed && (
        <p role="alert">
          Could not refresh requests.{" "}
          <button className="action" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
      {rows ? (
        <>
          <p role="status">
            {rows.length} {rows.length === 1 ? "request" : "requests"} ·{" "}
            {data?.timezone}
          </p>
          {rows.map((r) => (
            <article className="job-record" key={r.id}>
              <strong>
                Room {r.room} · {r.states.join(" · ")}
              </strong>
              <span>
                {r.received} · {r.source} ·{" "}
                {r.current ? "Current stay" : "Past stay"}
              </span>
              <div style={{ whiteSpace: "pre-wrap" }}>{r.message}</div>
              {r.question && <span>Butler · {r.question}</span>}
              {r.reply && <div>Guest · {r.reply}</div>}
              {r.outcome && <span>{r.outcome}</span>}
            </article>
          ))}
        </>
      ) : (
        !failed && <p role="status">Loading requests…</p>
      )}
    </div>
  );
}
