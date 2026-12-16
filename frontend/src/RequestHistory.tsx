import { useState } from "react";
import type { Panel } from "./model";
import { useSnapshot, useDebouncedSearch, LastUpdated } from "./sync";
import {
  ChevronRight,
  RefreshCw,
  Inbox,
  AlarmClock,
  MessageCircleQuestion,
  ClipboardList,
  Hourglass,
  CheckCircle2,
} from "lucide-react";
import "./requests.css";

type Records = {
  timezone: string;
  hasMore: boolean;
  counts: Record<string, number>;
  requests: {
    id: string;
    room: number;
    current: boolean;
    message: string;
    question: string | null;
    reply: string | null;
    received: string;
    receivedAt: number;
    dueAt: number | null;
    openTasks: number;
    bucket: string;
    source: string;
    states: string[];
    outcome: string;
  }[];
};

export function RequestList({
  archive = false,
  active = true,
  openDesk,
  revision = 0,
}: {
  archive?: boolean;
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
  const [bucket, setBucket] = useState(archive ? "all" : "open");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const params = new URLSearchParams({
    page: String(page),
    q: query,
    bucket,
    status,
    source,
  });
  if (room) params.set("room", room);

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
  const counts = data?.counts ?? snapshot.data?.counts ?? {};
  const open = ["late", "review", "work", "waiting"].reduce(
    (n, k) => n + (counts[k] ?? 0),
    0,
  );
  const now = Date.now() / 1000;
  const categories = [
    ["open", "All open", Inbox],
    ["late", "Overdue", AlarmClock],
    ["review", "Review", MessageCircleQuestion],
    ["work", "Open tasks", ClipboardList],
    ["waiting", "Pending reply", Hourglass],
    ["closed", "Resolved", CheckCircle2],
  ] as const;
  function choose(key: string) {
    setBucket(key);
    setPage(0);
  }

  function reset() {
    setSearch("");
    setRoom("");
    setBucket("open");
    setStatus("");
    setSource("");
    setPage(0);
  }
  return (
    <section className="requests op-panel">
      <div className="op-title">
        <div className="request-shortcuts">
          <button aria-pressed={bucket === "all"} onClick={() => choose("all")}>
            All messages
          </button>
          <button
            className="extra-filters"
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            {more ? "Hide filters" : "More filters"}
            {!more && (room || source || status) ? " · On" : ""}
          </button>
        </div>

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
      <div className="inbox-index" aria-label="Request groups" role="group">
        {categories.map(([key, label, Icon]) => (
          <button
            key={key}
            data-group={key}
            aria-pressed={bucket === key}
            onClick={() => choose(key)}
          >
            <Icon />
            <strong>{key === "open" ? open : (counts[key] ?? 0)}</strong>
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="job-filters" data-more={more} onChange={() => setPage(0)}>
        <label>
          Search messages
          <input
            type="search"
            maxLength={100}
            placeholder="Towels, water…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (e.target.value) setBucket("all");
            }}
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
          Status
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setBucket("all");
            }}
          >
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
        {(room || status || source || search) && (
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
                  " · " +
                  (bucket === "closed" ? "Newest first" : "Urgent first") +
                  " · " +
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
          {!rows.length && (
            <div className="inbox-empty">
              <CheckCircle2 />
              {bucket === "open" && !search && !room && !source
                ? "All caught up. New guest messages will appear here."
                : "No messages in this group."}
              <button
                className="action"
                onClick={() => {
                  reset();
                  setBucket("all");
                }}
              >
                View all messages
              </button>
            </div>
          )}
          <div className="request-cards">
            {rows.map((r) => {
              const minutes = Math.max(
                0,
                Math.floor((now - r.receivedAt) / 60),
              );
              const wait =
                minutes >= 60
                  ? Math.floor(minutes / 60) + "h " + (minutes % 60) + "m"
                  : minutes + " min";
              const due =
                r.dueAt === null ? null : Math.ceil((r.dueAt - now) / 60);
              return (
                <article
                  className="job-record"
                  data-group={r.bucket}
                  key={r.id}
                >
                  <div className="request-meta">
                    <strong>Room {r.room}</strong>
                    <span className="state-pill">
                      {r.bucket === "late"
                        ? "Overdue"
                        : r.states
                            .map((s) =>
                              s === "Pending work" ? "Waiting to start" : s,
                            )
                            .join(" · ")}
                    </span>
                  </div>
                  {r.message.length > 110 ? (
                    <details>
                      <summary>{r.message.slice(0, 90)}…</summary>
                      <div className="request-copy">{r.message}</div>
                    </details>
                  ) : (
                    <div className="request-copy">{r.message}</div>
                  )}
                  <small>
                    {r.source} · {r.received}
                    {!r.current ? " · Past stay" : ""}
                  </small>
                  {(r.question || r.reply || r.outcome) && (
                    <details>
                      <summary>Conversation details</summary>
                      {r.question && <p>Butler · {r.question}</p>}
                      {r.reply && <p>Guest · {r.reply}</p>}
                      {r.outcome && <p>{r.outcome}</p>}
                    </details>
                  )}
                  <div className="request-next">
                    <div>
                      {r.bucket === "closed"
                        ? "Request closed"
                        : r.bucket === "waiting"
                          ? "Open " + wait
                          : r.current
                            ? "Guest waiting " + wait
                            : "Open " + wait}
                      {due !== null && (
                        <small>
                          {r.openTasks > 1 ? "Earliest task · " : ""}
                          {due <= 0
                            ? due === 0
                              ? "Just overdue"
                              : Math.max(0, -due) + " min overdue"
                            : "Due in " + due + " min"}
                        </small>
                      )}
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
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : (
        !snapshot.failure && <p role="status">Loading requests…</p>
      )}
    </section>
  );
}
