import { useLayoutEffect } from "react";
import {
  ArrowRight,
  ArrowUp,
  Database,
  Monitor,
  Server,
  Layers3,
} from "lucide-react";
const layers = [
  [
    Monitor,
    "React",
    "Browser",
    "Guest chat and staff screens send requests and display the results.",
  ],
  [
    Server,
    "FastAPI",
    "Python on Vercel",
    "Checks the stay or staff role, validates the action and runs hotel rules.",
  ],
  [
    Layers3,
    "SQLAlchemy",
    "Inside FastAPI",
    "Builds SQL with parameters and groups related changes in a transaction.",
  ],
  [
    Database,
    "PostgreSQL",
    "Neon database",
    "Runs the SQL, locks rows for updates and stores the committed changes.",
  ],
] as const;
const actions = [
  [
    "Manager opens Overview",
    "GET /api/operations",
    "Read room states, duty and open tasks",
    "Counts and queues refresh every 5 seconds while visible.",
  ],
  [
    "Reception checks out a guest",
    "POST /api/rooms/407/checkout",
    "Update rooms and insert a cleaning task",
    "Room 407 needs cleaning. The old guest link expires.",
  ],
  [
    "Supervisor changes a shift",
    "POST /api/team/7/duty",
    "Update duty and check assignments",
    "Unstarted tasks can move. Active work needs a handoff.",
  ],
  [
    "Housekeeper finishes cleaning",
    "POST /api/tasks/42/complete",
    "Close the task and record job_completions",
    "A checkout clean makes the room ready. The report gains a row.",
  ],
  [
    "Manager opens Requests",
    "GET /api/manager/requests",
    "Filter requests and related work",
    "Return up to 20 matching requests at a time.",
  ],
  [
    "Manager opens Reports",
    "GET /api/history",
    "Read completions and start times for the selected day",
    "React groups finished tasks by hour range and averages recorded durations.",
  ],
  [
    "Supervisor reassigns a task",
    "PATCH /api/tasks/42/assignee",
    "Check duty, update the owner and log the transfer",
    "The new housekeeper sees the task in their queue.",
  ],
  [
    "Manager asks a question",
    "POST /api/manager/chat",
    "Read hotel data for the answer",
    "Built-in questions use rules. Free-form questions can use AI.",
  ],
];
export function SystemMap() {
  // The browser may look for the fragment before the lazy diagram has mounted.
  useLayoutEffect(() => {
    if (location.hash === "#system")
      document.getElementById("system")?.scrollIntoView();
  }, []);

  return (
    <section id="system" aria-labelledby="system-title" className="system-map">
      <div className="system-kicker">
        System design{" "}
        <a href="#overview">
          Back to request flow <ArrowUp size={15} />
        </a>
      </div>
      <h2 id="system-title">Where the queries run</h2>
      <div className="system-flow">
        {layers.map(([Icon, name, host, caption], i) => (
          <article key={name}>
            <Icon size={25} />
            <h3>{name}</h3>
            <b>{host}</b>
            <p>{caption}</p>
            {i < 3 && (
              <span className="system-edge">
                {["HTTPS", "Python", "SQL"][i]}
                <ArrowRight size={23} />
              </span>
            )}
          </article>
        ))}
      </div>
      <div className="system-return">
        <span>React updates the screen</span>
        <span>FastAPI returns JSON</span>
        <span>PostgreSQL returns rows</span>
      </div>
      <div className="query-example">
        <div>
          <b>How the dashboard finds open work</b>
          <p>
            Each task links to a room and can have an assigned cleaner. A blank
            closing time means the task is open.
          </p>
        </div>
        <pre aria-label="Simplified SQL example">
          <code>
            {
              "SELECT id, room, cleaner\nFROM tasks\nWHERE closed IS NULL\nORDER BY id;"
            }
          </code>
        </pre>
      </div>
      <h2>What happens after a click</h2>
      <p>
        GET reads data. POST sends an action. PATCH changes a field. The room,
        task and employee numbers below are examples.
      </p>
      <div className="action-map">
        {["On screen", "API call", "Database work", "Result"].map((title) => (
          <b key={title}>{title}</b>
        ))}
        {actions.map(([action, endpoint, sql, result]) => (
          <article key={action}>
            <strong>{action}</strong>
            <code>{endpoint}</code>
            <span>{sql}</span>
            <span>{result}</span>
          </article>
        ))}
      </div>
      <div className="system-notes">
        <div>
          <h3>Two people edit one room</h3>
          <p>
            FastAPI locks the room during the change. When a submitted version
            is out of date, the server rejects the edit so staff can refresh.
          </p>
        </div>
        <div>
          <h3>A task goes unanswered</h3>
          <p>
            After five minutes, the next dispatch check looks for another
            eligible housekeeper. The dashboard shows transfers and work that
            still needs staff.
          </p>
        </div>
      </div>
    </section>
  );
}
