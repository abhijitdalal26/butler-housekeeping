import { ArrowLeft, Printer } from "lucide-react";
import "./explanation.css";

type Tone = "ink" | "green" | "blue" | "gold";
function Block({
  x,
  y,
  w = 258,
  title,
  lines = [],
  tone = "ink",
}: {
  x: number;
  y: number;
  w?: number;
  title: string;
  lines?: string[];
  tone?: Tone;
}) {
  return (
    <g transform={"translate(" + x + " " + y + ")"} className={tone}>
      <rect width={w} height={44 + lines.length * 22} rx="7" />
      <text x={w / 2} y="28" className="block-title">
        {title}
      </text>
      {lines.map((line, i) => (
        <text key={i} x={w / 2} y={51 + i * 22}>
          {line}
        </text>
      ))}
    </g>
  );
}
function Wire({
  d,
  both = false,
  flow = false,
}: {
  d: string;
  both?: boolean;
  flow?: boolean;
}) {
  return (
    <g className="wire">
      <path
        d={d}
        markerEnd="url(#arrow)"
        markerStart={both ? "url(#arrow)" : undefined}
      />
      {flow && <path d={d} className="pulse" />}
    </g>
  );
}
function Lane({ y, label }: { y: number; label: string }) {
  return (
    <g className="lane">
      <line x1="24" x2="1216" y1={y} y2={y} />
      <text x="24" y={y + 25}>
        {label}
      </text>
    </g>
  );
}
const cols = [24, 335, 646, 957];
export default function Explanation() {
  return (
    <main className="architecture">
      <div className="diagram-header">
        <a href="/">
          <ArrowLeft /> Dashboard
        </a>
        <h1>Butler · System architecture</h1>
        <button onClick={() => window.print()}>
          <Printer /> Print
        </button>
      </div>
      <div
        className="diagram-scroll"
        tabIndex={0}
        aria-label="System architecture diagram"
      >
        <svg
          viewBox="0 0 1240 1480"
          role="img"
          aria-labelledby="system-title system-desc"
        >
          <title id="system-title">
            ButlerBoard deployment, runtime, database and assignment flow
          </title>
          <desc id="system-desc">
            GitHub deploys the React app and FastAPI to Vercel. Guests and staff
            send requests over HTTPS. Rules, optional AI and dispatch use Neon
            PostgreSQL. Scheduled checks move unattended work to eligible staff.
          </desc>
          <defs>
            <marker
              id="arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M0 0L10 5L0 10Z" fill="#496273" />
            </marker>
          </defs>
          <Lane y={2} label="01   /   DEPLOYMENT" />
          <Block x={24} y={44} title="Git" lines={["commit · git push"]} />
          <Block
            x={335}
            y={44}
            title="GitHub"
            lines={["branch / pull request"]}
          />
          <Block
            x={646}
            y={44}
            title="Vercel build"
            lines={["PR preview · main → production"]}
          />
          <Block
            x={957}
            y={44}
            title="butlerboard.vercel.app"
            lines={["React assets + Python API"]}
            tone="green"
          />
          <Wire d="M282 77H334" />
          <Wire d="M593 77H645" />
          <Wire d="M904 77H956" />
          <Lane
            y={136}
            label="02   /   BROWSER     ·     REACT + TYPESCRIPT     ·     500 ROOMS / 10 FLOORS"
          />
          {[
            "Guest · room QR",
            "Reception",
            "Manager + supervisor",
            "Housekeeping",
          ].map((name, i) => (
            <g key={name}>
              <Block
                tone="blue"
                x={cols[i]}
                y={178}
                title={name}
                lines={[
                  [
                    "Quick requests · chat",
                    "Check-in / out · requests",
                    "Overview · activity · roster",
                    "My shift · team board",
                  ][i],
                ]}
              />
              <Wire d={"M" + (cols[i] + 129) + " 246v47"} both flow />
            </g>
          ))}
          <Block
            x={24}
            y={295}
            w={1191}
            title="HTTPS   /   JSON     ·     GET snapshots every 5 s while visible     ·     POST actions     ·     PATCH assignments"
            lines={[
              "Guest → X-Stay      /      Staff → X-Workspace      /      Demo role selection → workspace token",
            ]}
            tone="green"
          />
          <Wire d="M620 363V401" both flow />
          <Block
            x={24}
            y={403}
            w={1191}
            title="Vercel Functions   /   FastAPI      ·      api/index.py → backend/main.py      ·      validation + role checks"
          />
          {[
            "/api/guest",
            "/api/requests",
            "/api/operations",
            "/api/tasks/{id}",
          ].map((name, i) => (
            <g key={name}>
              <Wire d={"M" + (cols[i] + 129) + " 449v38"} both />
              <Block
                x={cols[i]}
                y={489}
                title={name}
                lines={[
                  [
                    "Preset → rules",
                    "Log · clarify · review",
                    "Rooms · staff · queue",
                    "Accept → start → finish",
                  ][i],
                  [
                    "Free text → interpret",
                    "Approve / resolve",
                    "/api/inventory · 20 / page",
                    "/api/team/{id}/duty",
                  ][i],
                ]}
              />
            </g>
          ))}
          <Wire d="M153 579V617" both flow />
          <Block
            x={24}
            y={619}
            title="Optional AI"
            tone="gold"
            lines={["Unclear text · manager chat", "Budget limit → review"]}
          />
          <Wire d="M282 663H334" />
          <Block
            x={335}
            y={619}
            title="Request processing"
            tone="green"
            lines={["Deduplicate → create tasks", "Guest status updates"]}
          />
          <Wire d="M464 579V617" both />
          <Wire d="M153 577V597H407V617" />
          <Block
            x={646}
            y={619}
            title="Dispatch"
            tone="green"
            lines={["Duty · effort · distance", "Recheck on dashboard load"]}
          />
          <Wire d="M593 663H645" flow />
          <Wire d="M775 579V617" both />
          <Block
            x={957}
            y={619}
            title="GitHub Actions"
            lines={["Every 5 min · bearer token", "GET /api/dispatch/tick"]}
            tone="gold"
          />
          <Wire d="M957 663H905" flow />
          <Wire d="M1086 577V598H929V750" both />
          <Wire d="M464 709V750" both flow />
          <Wire d="M775 709V750" both flow />
          <Block
            x={24}
            y={752}
            w={1191}
            title="SQLAlchemy   +   psycopg      ↔      Neon PostgreSQL     ·     transactions   /   room locks   /   assignment lock"
            tone="green"
          />
          <Lane
            y={823}
            label="03   /   POSTGRESQL     ·     CORE TABLES     ·     ARROWS POINT TO REFERENCED RECORDS"
          />
          <Block
            x={24}
            y={866}
            title="rooms"
            lines={["PK number · status", "arrival · stay · version"]}
            tone="blue"
          />
          <Block
            x={335}
            y={866}
            title="requests"
            lines={["PK id · room · stay", "message · status"]}
            tone="blue"
          />
          <Block
            x={646}
            y={866}
            title="tasks"
            lines={["PK id · room · source", "cleaner · kind · closed"]}
            tone="green"
          />
          <Block
            x={957}
            y={866}
            title="cleaners"
            lines={["PK id · name", "HK-001 … HK-040"]}
            tone="blue"
          />
          <Wire d="M335 910H283" />
          <Wire d="M646 910H594" />
          <Wire d="M904 910H956" />
          <Wire d="M775 866V852H153V865" />
          <Block
            x={24}
            y={1000}
            title="Guest communication"
            lines={["guest_updates · notes", "clarifications · escalations"]}
          />
          <Block
            x={335}
            y={1000}
            title="Task progress"
            lines={["work_started", "job_completions"]}
          />
          <Block
            x={646}
            y={1000}
            title="Assignment history"
            lines={["service_tickets · due", "dispatch_history · reason"]}
          />
          <Block
            x={957}
            y={1000}
            title="duty"
            lines={["PK / FK cleaner", "status · floor"]}
          />
          <Wire d="M153 1000V976H464V955" />
          <Wire d="M464 1000V986H697V955" />
          <Wire d="M775 1000V955" />
          <Wire d="M1086 1000V955" />
          <Lane
            y={1117}
            label="04   /   TASK LIFECYCLE     ·     DEFAULT DEADLINES"
          />
          <Block
            x={24}
            y={1163}
            title="New task"
            lines={["Delivery · 15 min", "Cleaning · 90 min"]}
          />
          <Block
            x={335}
            y={1163}
            title="On-duty candidates"
            lines={["Open work + task minutes", "+ 2 min per floor away"]}
          />
          <Block
            x={646}
            y={1163}
            title="Lowest estimate"
            lines={["Tie → lowest employee ID", "Offer · 5 min to respond"]}
            tone="blue"
          />
          <Block
            x={957}
            y={1163}
            title="Accept → start"
            lines={["One active job per person", "Finish → guest update"]}
            tone="green"
          />
          <Wire d="M282 1207H334" flow />
          <Wire d="M593 1207H645" flow />
          <Wire d="M904 1207H956" flow />
          <Block
            x={24}
            y={1330}
            title="No eligible staff"
            lines={["Unassigned → needs coverage", "Manager updates staffing"]}
            tone="gold"
          />
          <Block
            x={335}
            y={1330}
            title="Reassign queued work"
            lines={["Skip missed offers", "Keep the original deadline"]}
            tone="gold"
          />
          <Block
            x={646}
            y={1330}
            title="Response overdue"
            lines={["Next sweep → log handoff", "Supervisor follow-up"]}
            tone="gold"
          />
          <Block
            x={957}
            y={1330}
            title="Already started"
            lines={["Overdue → flag for review", "Manual handoff only"]}
            tone="gold"
          />
          <Wire d="M775 1251V1329" />
          <Wire d="M1086 1251V1329" />
          <Wire d="M646 1374H594" />
          <Wire d="M464 1330V1252" />
          <Wire d="M392 1251V1290H153V1329" />
        </svg>
      </div>
    </main>
  );
}
