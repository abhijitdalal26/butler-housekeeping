import { TaskBadges } from "./TaskBadges";
import { useState } from "react";
import { useSnapshot } from "./sync";
import { Board, role, TaskOrigin } from "./model";

type History = {
  timezone: string;
  jobs: {
    id: number;
    room: number;
    description: string;
    assignee: string | null;
    origin?: TaskOrigin;
    completedBy: string;
    started: string | null;
    finished: string;
    date: string;
    waitSeconds: number | null;
    seconds: number | null;
  }[];
};

function duration(seconds: number) {
  if (seconds < 60) return "Under 1 min";
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? minutes + " min"
    : Math.floor(minutes / 60) + " h " + (minutes % 60) + " min";
}

function CompletionChart({ jobs }: { jobs: History["jobs"] }) {
  const groups = Array<number>(6).fill(0);
  const times: number[] = [];
  for (const job of jobs) {
    groups[Math.floor(Number(job.finished.slice(0, 2)) / 4)]++;
    if (job.seconds !== null) times.push(job.seconds);
  }
  const peak = Math.max(...groups);
  return (
    <section className="completion-chart" aria-label="Completion summary">
      <div>
        <small>Average work time</small>
        <strong>
          {times.length
            ? duration(
                Math.round(times.reduce((sum, t) => sum + t, 0) / times.length),
              )
            : "Unavailable"}
        </strong>
        <small>
          {times.length} of {jobs.length} {jobs.length === 1 ? "task" : "tasks"}{" "}
          timed
        </small>
      </div>
      <div>
        <small>Tasks finished by time of day</small>
        <div className="completion-bars">
          {groups.map((count, i) => {
            const label =
              String(i * 4).padStart(2, "0") +
              "–" +
              String((i + 1) * 4).padStart(2, "0");
            return (
              <div key={i} title={label + " hours · " + count + " completed"}>
                <strong>{count}</strong>
                <i style={{ height: (count / peak) * 32 + "px" }} />
                <small>{label}</small>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function JobHistory({
  board,
}: {
  board: Pick<Board, "date" | "cleaners">;
}) {
  const [week, setWeek] = useState(false);
  const [date, setDate] = useState("");
  const [cleaner, setCleaner] = useState("");
  const day = date || board.date;
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.parse(day) - (6 - i) * 86400000).toISOString().slice(0, 10),
  );
  const path =
    "history?day=" +
    day +
    (week ? "&days=7" : "") +
    (cleaner ? "&cleaner=" + cleaner : "");
  const snapshot = useSnapshot<History>(path);
  const data = snapshot.loadedPath === path ? snapshot.data : undefined;
  const failed = snapshot.failure;
  return (
    <div className="job-history">
      <div className="due-strip report-range">
        <button aria-pressed={!week} onClick={() => setWeek(false)}>
          Day
        </button>
        <button aria-pressed={week} onClick={() => setWeek(true)}>
          7 days
        </button>
      </div>
      <div className="job-filters">
        <label>
          {week ? "Week ending" : "Completion date"}
          <input
            type="date"
            max={board.date}
            value={day}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        {role !== "cleaner" && (
          <label>
            Assigned housekeeper
            <select
              value={cleaner}
              onChange={(e) => setCleaner(e.target.value)}
            >
              <option value="">All housekeepers</option>
              {board.cleaners.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {date && (
          <button
            className="action"
            onClick={() => {
              setDate("");
              setWeek(false);
            }}
          >
            Today
          </button>
        )}
      </div>
      {failed && (
        <p role="alert">
          Could not refresh history.{" "}
          <button className="action" onClick={() => snapshot.refresh()}>
            Retry
          </button>
        </p>
      )}
      {!data && !failed && <p role="status">Loading jobs…</p>}
      {data && (
        <>
          <p role="status">
            {data.jobs.length} completed · {week ? days[0] + " to " : ""}
            {day} · {data.timezone}
          </p>
          {week ? (
            <div className="week-bars">
              {days.map((d) => {
                const count = data.jobs.filter((j) => j.date === d).length;
                return (
                  <button
                    key={d}
                    onClick={() => {
                      setDate(d);
                      setWeek(false);
                    }}
                  >
                    <strong>{count}</strong>
                    <i
                      style={{
                        height:
                          Math.max(
                            2,
                            (70 * count) / Math.max(1, data.jobs.length),
                          ) + "px",
                      }}
                    />
                    <span>
                      {new Date(d).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        timeZone: "UTC",
                      })}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            data.jobs.length > 0 && <CompletionChart jobs={data.jobs} />
          )}
          {!data.jobs.length && <p>No completed jobs for this selection.</p>}
          {data.jobs.map((job) => (
            <article className="job-record" key={job.id}>
              <strong>
                Room {job.room} · {job.description}
              </strong>
              <TaskBadges origin={job.origin} />
              {job.waitSeconds !== null && (
                <span>
                  From request or checkout to finish ·{" "}
                  {duration(job.waitSeconds)}
                </span>
              )}
              <span>
                {job.started
                  ? "Started " + job.started
                  : "Start time unavailable"}{" "}
                · Finished {week ? job.date + " " : ""}
                {job.finished}
                {job.seconds !== null &&
                  " · Work time " + duration(job.seconds)}
              </span>
              <span>
                {role !== "cleaner" &&
                  "Assigned to " + (job.assignee || "no housekeeper") + " · "}
                Marked done by {job.completedBy}
              </span>
            </article>
          ))}
        </>
      )}
    </div>
  );
}
