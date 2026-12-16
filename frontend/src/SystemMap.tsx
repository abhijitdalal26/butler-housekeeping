import { useLayoutEffect, useState } from "react";
import {
  ArrowUp,
  Database,
  Layers3,
  Monitor,
  MousePointerClick,
  Server,
  Sparkles,
} from "lucide-react";

const systems = {
  browser: {
    icon: Monitor,
    name: "React",
    label: "Frontend",
    line: "Show rooms and tasks",
    detail:
      "Guest chat and staff dashboards use the same API. While the dashboard is visible, it checks for changes every five seconds and updates the screen from the JSON response.",
  },
  api: {
    icon: Server,
    name: "FastAPI",
    label: "Python backend",
    line: "Check access and apply rules",
    detail:
      "The server checks the staff role or guest link. GET reads the dashboard, POST submits a request and PATCH changes an assignment.",
    example:
      "GET /api/operations\nPOST /api/guest\nPATCH /api/tasks/42/assignee",
  },
  data: {
    icon: Layers3,
    name: "SQLAlchemy",
    label: "Inside the backend",
    line: "Build SQL queries",
    detail:
      "Python uses SQLAlchemy to send parameterized queries. At checkout, ending the stay and creating a cleaning task share one transaction. Both changes succeed or both roll back.",
  },
  database: {
    icon: Database,
    name: "PostgreSQL",
    label: "SQL database",
    line: "Store hotel records",
    detail:
      "PostgreSQL stores rooms, requests, tasks and staff duty records. This simplified query finds open tasks and their assigned housekeepers.",
    example:
      "SELECT id, room, cleaner FROM tasks\nWHERE closed IS NULL ORDER BY id;",
  },
  ai: {
    icon: Sparkles,
    name: "AI service",
    label: "Optional",
    line: "Interpret free text",
    detail:
      "Presets use built-in rules. For other messages, FastAPI can ask AI to identify a service or report. Python validates the result and handles database access. Unclear requests can go to the guest or staff for clarification.",
  },
};
type Key = keyof typeof systems;

function Exchange({ send, reply }: { send: string; reply: string }) {
  return (
    <div className="map-exchange">
      <span>
        {send}
        <i />
      </span>
      <span>
        <i />
        {reply}
      </span>
    </div>
  );
}

export function SystemMap() {
  const [detail, show] = useState<Key | null>(null);
  useLayoutEffect(() => {
    const id = location.hash.slice(1);
    if (["system", "overview", "api-sql", "charts"].includes(id))
      document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
  }, []);

  function node(key: Key) {
    const { icon: Icon, name, label, line } = systems[key];
    return (
      <button
        className={"map-node map-" + key}
        aria-describedby={detail === key ? "component-info" : undefined}
        data-highlight={detail === key}
        onFocus={() => show(key)}
        onClick={() => show(key)}
        onBlur={() => show((current) => (current === key ? null : current))}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") show(key);
        }}
        onPointerLeave={(event) => {
          if (
            event.pointerType === "mouse" &&
            !event.currentTarget.matches(":focus-visible")
          )
            show(null);
        }}
      >
        <Icon aria-hidden="true" />
        <small>{label}</small>
        <strong>{name}</strong>
        <span>{line}</span>
      </button>
    );
  }
  const selected = detail && systems[detail];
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
        System design
        <a href="#overview">
          Back to request flow <ArrowUp />
        </a>
      </div>
      <h2 id="action-title">How Butler moves data</h2>
      <div className="map-network">
        {node("browser")}
        <Exchange send="HTTPS" reply="JSON" />
        {node("api")}
        <div className="map-branch">
          <Exchange send="Text" reply="Intent" />
          {node("ai")}
        </div>
        <Exchange send="Python" reply="Results" />
        {node("data")}
        <Exchange send="SQL" reply="Rows" />
        {node("database")}
        <div className="map-notes" id="component-info" role="status">
          {selected ? (
            <>
              <strong>{selected.name}</strong>
              <p>{selected.detail}</p>
              {"example" in selected && <code>{selected.example}</code>}
            </>
          ) : (
            <>
              <strong>From request to response</strong>
              <p>
                The browser sends an action to FastAPI. Python reads or updates
                hotel records, then sends the result back as JSON.
              </p>
              <span>
                <MousePointerClick /> Hover or tap a component for details.
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
