import { useState } from "react";
import type { Panel } from "./model";
import { useSnapshot, useDebouncedSearch, LastUpdated } from "./sync";
import { ChevronRight, RefreshCw } from "lucide-react";
import "./requests.css";

type Records = {
  timezone: string;
  hasMore: boolean;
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

export function RequestList({
  today,
  active = true,
  openDesk,
  revision = 0,
}: {
  today?: string;
  active?: boolean;
  openDesk?: (room: number | undefined, panel: Panel) => void;
  revision?: number;
}) {
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const query = useDebouncedSearch(search.trim());
  const [room, setRoom] = useState("");
  const roomQuery = useDebouncedSearch(room);
  const [day, setDay] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const params = new URLSearchParams({
    page: String(page),
    q: query,
    status,
    source,
  });
  if (room) params.set("room", room);
  if (day) params.set("day", day);
  const path = "manager/requests?" + params;
  const snapshot = useSnapshot<Records>(
    active && roomQuery === room && query === search.trim() ? path : null,
    revision,
  );
  const data =
    snapshot.loadedPath === path && query === search.trim()
      ? snapshot.data
      : undefined;
  const rows = data?.requests;
  function reset() {
    setSearch("");
    setRoom("");
    setDay("");
    setStatus("");
    setSource("");
    setPage(0);
  }
  return (
    <section className="requests op-panel">
      <div className="op-title">
        <h2>Guest requests</h2>
        <div className="inbox-refresh">
          <LastUpdated at={snapshot.updated} />
          <button
            aria-label="Refresh requests"
            onClick={() => snapshot.refresh()}
          >
            <RefreshCw />
          </button>
        </div>
      </div>
      <div className="request-shortcuts">
        <button
          aria-pressed={status === "Unresolved"}
          onClick={() => {
            setStatus(status === "Unresolved" ? "" : "Unresolved");
            setPage(0);
          }}
        >
          Unresolved only
        </button>
        <button
          className="extra-filters"
          aria-expanded={more}
          onClick={() => setMore(!more)}
        >
          {more ? "Hide filters" : "More filters"}
          {!more &&
          (day || room || source || (status && status !== "Unresolved"))
            ? " · On"
            : ""}
        </button>
      </div>
      <div className="job-filters" data-more={more} onChange={() => setPage(0)}>
        <label>
          Search messages
          <input
            type="search"
            maxLength={100}
            placeholder="Towels, water…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          Room
          <input
            type="search"
            inputMode="numeric"
            placeholder="All rooms"
            value={room}
            onChange={(e) =>
              setRoom(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))
            }
          />
        </label>
        <label>
          Received on
          <input
            type="date"
            value={day}
            max={today}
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
              <option key={s} value={s}>
                {s === "Pending work" ? "Waiting to start" : s}
              </option>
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
        {(room || day || status || source || search) && (
          <button className="action" onClick={reset}>
            Clear filters
          </button>
        )}
      </div>
      {snapshot.failure && (
        <p role="alert">
          Could not refresh requests.{" "}
          <button className="action" onClick={() => snapshot.refresh()}>
            Retry
          </button>
        </p>
      )}
      {rows ? (
        <>
          <div className="inbox-pager">
            <small role="status">
              {rows.length
                ? page * 20 +
                  1 +
                  "–" +
                  (page * 20 + rows.length) +
                  " · Newest first · " +
                  data?.timezone
                : "No matching requests"}
            </small>
            {(page > 0 || data?.hasMore) && (
              <>
                <button disabled={!page} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <button
                  disabled={!data?.hasMore}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </>
            )}
          </div>
          {rows.map((r) => (
            <article className="job-record" key={r.id}>
              <div>
                <strong
                  data-attention={
                    r.states.includes("Needs review") ||
                    r.states.includes("Awaiting approval")
                  }
                >
                  Room {r.room} ·{" "}
                  {r.states
                    .map((s) => (s === "Pending work" ? "Waiting to start" : s))
                    .join(" · ")}
                </strong>
                <span>
                  {r.received} · {r.source} ·{" "}
                  {r.current ? "Current stay" : "Past stay"}
                </span>
                <div style={{ whiteSpace: "pre-wrap" }}>{r.message}</div>
                {r.question && <span>Butler · {r.question}</span>}
                {r.reply && <div>Guest · {r.reply}</div>}
                {r.outcome && <span>{r.outcome}</span>}
              </div>
              {openDesk &&
                (r.states.includes("Needs review") ? (
                  <button
                    className="action"
                    onClick={() =>
                      openDesk(r.room, { type: "review", id: r.id })
                    }
                  >
                    Review <ChevronRight />
                  </button>
                ) : r.states.includes("Awaiting approval") ? (
                  <button
                    className="action"
                    onClick={() =>
                      openDesk(r.room, { type: "approvals", id: r.id })
                    }
                  >
                    Decide <ChevronRight />
                  </button>
                ) : (
                  r.current && (
                    <button
                      className="action"
                      onClick={() =>
                        openDesk(r.room, { type: "detail", room: r.room })
                      }
                    >
                      Open room <ChevronRight />
                    </button>
                  )
                ))}
            </article>
          ))}
        </>
      ) : (
        !snapshot.failure && <p role="status">Loading requests…</p>
      )}
    </section>
  );
}
