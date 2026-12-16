import { useLayoutEffect, useState } from "react";
import {
  ArrowUp,
  ArrowRight,
  Database,
  Monitor,
  Server,
  Layers3,
  LayoutDashboard,
  DoorOpen,
  CalendarClock,
  CheckCheck,
  Inbox,
  ChartColumn,
  UsersRound,
  Sparkles,
  Timer,
  LockKeyhole,
  MousePointerClick,
  Info,
  CornerLeftUp,
} from "lucide-react";

const flows = [
  [
    LayoutDashboard,
    "Overview",
    "Manager",
    "Open dashboard",
    "GET /api/operations",
    "Find open tasks",
    "Rooms, shifts & tasks",
    "Refresh counts every 5 seconds",
    "The visible dashboard polls for changes. Each assignment travels once, then React groups work by housekeeper.",
  ],
  [
    DoorOpen,
    "Checkout",
    "Reception",
    "Check out room 407",
    "POST /api/rooms/407/checkout",
    "Create cleaning task",
    "Rooms & tasks",
    "Room 407 needs cleaning",
    "Checkout ends the stay, expires the guest link and creates a turnover task in one transaction.",
  ],
  [
    CalendarClock,
    "Shifts",
    "Supervisor",
    "Change duty status",
    "POST /api/team/7/duty",
    "Check assignments",
    "Duty & tasks",
    "Update staff coverage",
    "Dispatch can move unstarted work to on-duty staff. Work already underway needs a coordinated handoff.",
  ],
  [
    CheckCheck,
    "Finish task",
    "Housekeeper",
    "Finish checkout clean",
    "POST /api/tasks/42/complete",
    "Record completion",
    "Tasks, rooms & job_completions",
    "Room ready · Report updated",
    "The API checks the assignment and closes the job. Only a checkout clean changes the room from dirty to ready.",
  ],
  [
    Inbox,
    "Requests",
    "Manager",
    "Search guest requests",
    "GET /api/manager/requests",
    "Filter matching stays",
    "Requests & tasks",
    "Show up to 20 matches",
    "The database filters by the chosen room, day, status, source or message before returning a page of requests.",
  ],
  [
    ChartColumn,
    "Reports",
    "Manager",
    "Open daily report",
    "GET /api/history",
    "Find completed work",
    "Tasks & job_completions",
    "Chart completions by time",
    "React groups finished tasks into four-hour periods. Only jobs with a recorded start contribute to average work time.",
  ],
  [
    UsersRound,
    "Reassign",
    "Supervisor",
    "Choose housekeeper",
    "PATCH /api/tasks/42/assignee",
    "Change task owner",
    "Tasks & dispatch_history",
    "Update the new owner’s queue",
    "The server checks duty and records the transfer. A task already in progress requires confirmation before handoff.",
  ],
  [
    Sparkles,
    "Ask AI",
    "Manager",
    "Ask about the hotel",
    "POST /api/manager/chat",
    "Read hotel data",
    "Rooms, staff & tasks",
    "Show answer and next action",
    "Built-in questions use rules. For other questions, AI identifies the report. Python reads the hotel records and calculates the answer.",
  ],
] as const;
const exceptions = [
  [
    LockKeyhole,
    "Room already changed",
    "Refresh first",
    "The server locks the room during an update. If a submitted version is stale, the edit is rejected to prevent overwriting someone else’s change.",
  ],
  [
    Timer,
    "Idle for 5 min",
    "Check coverage",
    "After five minutes without starting work, an idle housekeeper’s waiting tasks can move to on-duty staff. The manager can see transfers and unassigned work.",
  ],
] as const;
export function SystemMap() {
  const [selected, select] = useState(0);
  const [detail, show] = useState<number | null>(null);
  useLayoutEffect(() => {
    const id = location.hash.slice(1);
    if (["system", "overview", "api-sql", "charts"].includes(id))
      document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
  }, []);
  const [, , role, action, endpoint, query, tables, result, explanation] =
    flows[selected];
  const nodes = [
    [Monitor, "React", action, role + " · Browser", explanation],
    [
      Server,
      "FastAPI",
      endpoint,
      "Python · Vercel",
      "FastAPI checks the staff role and validates the request. " +
        (
          {
            GET: "GET reads data.",
            POST: "POST submits an action.",
            PATCH: "PATCH updates a field.",
          } as Record<string, string>
        )[endpoint.split(" ")[0]] +
        " IDs shown are examples.",
    ],
    [
      Layers3,
      "SQLAlchemy",
      query,
      "Inside FastAPI",
      "SQLAlchemy builds parameterized SQL in Python and groups related changes into a transaction.",
    ],
    [
      Database,
      "PostgreSQL",
      tables,
      "Neon database",
      selected === 0
        ? "Open tasks have no closing time. Simplified query"
        : "PostgreSQL executes the SQL, commits any changes and returns the result to the API.",
    ],
  ] as const;
  const info =
    detail === null
      ? null
      : detail < 4
        ? nodes[detail][4]
        : exceptions[detail - 4][3];
  function reveal(id: number) {
    return {
      onFocus: () => show(id),
      onBlur: () => show(null),
      onClick: () => show(id),
      onPointerEnter: (event: React.PointerEvent) => {
        if (event.pointerType === "mouse") show(id);
      },
      onPointerLeave: (event: React.PointerEvent) => {
        if (
          event.pointerType === "mouse" &&
          !event.currentTarget.matches(":focus-visible")
        )
          show(null);
      },
      "aria-describedby": detail === id ? "flow-info" : undefined,
      "data-highlight": detail === id,
    };
  }
  return (
    <section
      id="api-sql"
      className="system-map"
      aria-labelledby="action-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") show(null);
      }}
    >
      <div className="system-kicker">
        System design{" "}
        <a href="#overview">
          Back to request flow <ArrowUp />
        </a>
      </div>
      <h2 id="action-title">Explore the API and SQL</h2>
      <div
        className="flow-index"
        role="group"
        aria-label="Choose a hotel action"
      >
        {flows.map(([Icon, label], i) => (
          <button
            key={label}
            aria-pressed={i === selected}
            onClick={() => {
              select(i);
              show(null);
            }}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <div className="flow-canvas">
        <div className="flow-path" key={selected}>
          {nodes.map(([Icon, name, step, host], i) => (
            <div className="flow-stop" key={name}>
              <button {...reveal(i)}>
                <Icon />
                <span>{host}</span>
                <strong>{name}</strong>
                <span className={i === 1 ? "api-path" : ""}>{step}</span>
              </button>
              {i < 3 && (
                <div className="flow-arrow">
                  {["HTTPS", "Python", "SQL"][i]}
                  <i />
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="flow-back">
          <CornerLeftUp />
          <span>API returns JSON</span>
          <strong>{result}</strong>
        </div>
      </div>
      <div className="flow-exceptions">
        {exceptions.map(([Icon, label, next], i) => (
          <button key={label} {...reveal(i + 4)}>
            <Icon />
            {label}
            <ArrowRight />
            <strong>{next}</strong>
          </button>
        ))}
      </div>
      <div id="flow-info" className="flow-info" role="status">
        {info && detail !== null ? (
          <>
            <Info />
            <div>
              <strong>
                {detail < 4 ? nodes[detail][1] : exceptions[detail - 4][1]}
              </strong>{" "}
              · {info}
              {detail === 3 && selected === 0 && (
                <code>
                  SELECT id, room, cleaner FROM tasks WHERE closed IS NULL ORDER
                  BY id;
                </code>
              )}
            </div>
          </>
        ) : (
          <>
            <MousePointerClick />
            Choose an action above. Hover or tap a step for details.
          </>
        )}
      </div>
    </section>
  );
}
