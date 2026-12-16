import { useState } from "react";
import { ChevronRight } from "lucide-react";
import "./charts.css";

type Slice = [label: string, count: number, color: string];
type ChartProps = {
  title: string;
  rows: Slice[];
  select: (label: string) => void;
  ring?: boolean;
};

export function ShiftChart({ title, rows, select, ring }: ChartProps) {
  const [hover, setHover] = useState<number>();
  const total = rows.reduce((sum, row) => sum + row[1], 0);
  const selected = hover === undefined ? undefined : rows[hover];
  const fraction = (n: number) => (total ? (100 * n) / total : 0);
  return (
    <section
      className={"shift-chart" + (ring ? " with-ring" : "")}
      aria-label={title}
    >
      <h2>
        {title}
        {!ring && <small>{total} total</small>}
      </h2>
      {ring && (
        <div className="team-dial">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="50" stroke="#eef1ed" />
            {rows.map(
              ([label, n, color], i) =>
                n > 0 && (
                  <circle
                    key={label}
                    cx="60"
                    cy="60"
                    r="50"
                    pathLength="100"
                    stroke={color}
                    strokeDasharray={fraction(n) + " 100"}
                    strokeDashoffset={
                      -fraction(
                        rows.slice(0, i).reduce((sum, row) => sum + row[1], 0),
                      )
                    }
                    className={i === hover ? "active" : ""}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(undefined)}
                    onClick={() => select(label)}
                  >
                    <title>
                      {label} · {n}
                    </title>
                  </circle>
                ),
            )}
          </svg>
          <div>
            <strong>{selected?.[1] ?? total}</strong>
            <small>{selected?.[0] ?? "Staff"}</small>
          </div>
        </div>
      )}
      <div className="chart-list">
        {rows.map(([label, n, color], i) => (
          <button
            key={label}
            className={i === hover ? "active" : ""}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(undefined)}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(undefined)}
            title={
              n +
              " " +
              label.toLowerCase() +
              " · " +
              Math.round(fraction(n)) +
              "%"
            }
            onClick={() => select(label)}
          >
            {ring && <i style={{ background: color }} />}
            <span>{label}</span>
            {!ring && (
              <span className="chart-track">
                <i style={{ background: color, width: fraction(n) + "%" }} />
              </span>
            )}
            <b>{n}</b>
            <ChevronRight />
          </button>
        ))}
      </div>
    </section>
  );
}
