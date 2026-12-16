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

export function JobHistory({
  board,
}: {
  board: Pick<Board, "date" | "cleaners">;
}) {
  const [date, setDate] = useState("");
  const [cleaner, setCleaner] = useState("");
  const day = date || board.date;
  const path = "history?day=" + day + (cleaner ? "&cleaner=" + cleaner : "");
  const snapshot = useSnapshot<History>(path);
  const data = snapshot.loadedPath === path ? snapshot.data : undefined;
  const failed = snapshot.failure;
  return (
    <div className="job-history">
      <div className="job-filters">
        <label>
          Completion date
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
          <button className="action" onClick={() => setDate("")}>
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
            {data.jobs.length} completed · {data.timezone}
          </p>
          {!data.jobs.length && <p>No completed jobs for this selection.</p>}
          {data.jobs.map((job) => (
            <article className="job-record" key={job.id}>
              <strong>
                Room {job.room} · {job.description}
              </strong>
              <TaskBadges origin={job.origin} />
              <span>
                {job.started
                  ? "Started " + job.started
                  : "Start time unavailable"}{" "}
                · Finished {job.finished}
                {job.seconds !== null && " · " + duration(job.seconds)}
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
