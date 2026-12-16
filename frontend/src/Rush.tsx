import {
  ArrowUp,
  Clock3,
  Plus,
  UserRoundSearch,
  CheckCircle2,
  BedDouble,
  Brush,
  CalendarCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import "./rush.css";

export function RushActions({
  overdue,
  coverage,
  queue,
  log,
}: {
  overdue: number;
  coverage: number;
  queue: (filter: string) => void;
  log?: () => void;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    function scroll() {
      setVisible(window.scrollY > 300);
    }
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, []);
  if (!visible) return null;
  return (
    <aside className="rush-actions" aria-label="Quick actions">
      {(
        [
          ["Overdue", overdue, Clock3, "Overdue"],
          ["Needs staff", coverage, UserRoundSearch, "Need coverage"],
        ] as const
      ).map(([label, count, Icon, filter]) => (
        <button
          key={label}
          onClick={() => {
            queue(filter);
            requestAnimationFrame(() =>
              document.getElementById("work-queue")?.scrollIntoView(),
            );
          }}
        >
          <Icon />
          {label}
          <b data-urgent={count > 0}>{count}</b>
        </button>
      ))}
      {log && (
        <button onClick={log}>
          <Plus />
          Log request
        </button>
      )}
      <button aria-label="Back to top" onClick={() => window.scrollTo(0, 0)}>
        <ArrowUp />
      </button>
    </aside>
  );
}

export function RoomGrid({
  rooms,
  open,
}: {
  rooms: {
    number: number;
    status: string;
    category: string;
    cleaning: boolean;
    arrival: boolean;
  }[];
  open: (number: number) => void;
}) {
  return (
    <div className="room-grid">
      {rooms.map((r) => {
        const status = r.cleaning ? "cleaning" : r.status;
        const Icon =
          status === "cleaning"
            ? Brush
            : status === "ready"
              ? CheckCircle2
              : status === "occupied"
                ? BedDouble
                : Brush;
        return (
          <button
            key={r.number}
            data-state={status}
            title={
              "Room " +
              r.number +
              " · " +
              r.category +
              " · " +
              status +
              (r.arrival ? " · Arrival today" : "")
            }
            onClick={() => open(r.number)}
          >
            <strong>
              <span className="room-prefix">Room </span>
              {r.number}
            </strong>
            <span>
              <Icon />
              {status === "dirty"
                ? "Dirty"
                : status === "cleaning"
                  ? "Cleaning"
                  : status === "ready"
                    ? "Ready"
                    : "Occupied"}
            </span>
            {r.arrival && (
              <em aria-label="Arrival today">
                <CalendarCheck />
              </em>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function QuickCounts({
  values,
  current,
  select,
  label,
}: {
  values: { key: string; label: string; count: number; color: string }[];
  current: string;
  select: (key: string) => void;
  label: string;
}) {
  const max = Math.max(1, ...values.map((v) => v.count));
  return (
    <div className="rush-counts" role="group" aria-label={label}>
      {values.map((v) => (
        <button
          key={v.key}
          aria-pressed={current === v.key}
          onClick={() => select(current === v.key ? "" : v.key)}
        >
          <span>{v.label}</span>
          <strong>{v.count}</strong>
          <i>
            <i
              style={{
                background: v.color,
                width: (100 * v.count) / max + "%",
              }}
            />
          </i>
        </button>
      ))}
    </div>
  );
}
