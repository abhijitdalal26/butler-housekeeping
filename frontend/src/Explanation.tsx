import { useState } from "react";
import {
  ArrowLeft,
  ArrowDown,
  Download,
  Pause,
  Play,
  Smartphone,
  Server,
  Route,
  ConciergeBell,
  Database,
  Timer,
  Sparkles,
  GitBranch,
  CheckCircle2,
  type LucideIcon,
} from "lucide-react";
import "./explanation.css";
import { SystemMap } from "./SystemMap";

const steps: [LucideIcon, string, string][] = [
  [Smartphone, "Guest", "Room 407 · Extra towels"],
  [Server, "FastAPI", "Check room + request"],
  [Route, "Dispatch", "Choose on-duty staff"],
  [ConciergeBell, "Housekeeper", "Accept → Start → Finish"],
];

function Node({
  x,
  y,
  icon: Icon,
  title,
  sub,
  step,
}: {
  x: number;
  y: number;
  icon: LucideIcon;
  title: string;
  sub: string;
  step?: number;
}) {
  const main = step !== undefined;
  return (
    <g
      transform={"translate(" + x + " " + y + ")"}
      className={main ? "journey-node" : "side-node"}
    >
      <rect x="-118" width="236" height={main ? 142 : 90} rx="15" />
      {main && (
        <>
          <rect
            className={"shine phase-" + step}
            x="-118"
            width="236"
            height="142"
            rx="15"
          />
          <text x="-91" y="29" className="step-no">
            0{step + 1}
          </text>
        </>
      )}
      <Icon
        x={main ? -20 : -98}
        y={main ? 21 : 17}
        size={main ? 40 : 23}
        strokeWidth={1.8}
      />
      <text y={main ? 94 : 36} x={main ? 0 : 10} className="node-title">
        {title}
      </text>
      <text y={main ? 121 : 66}>{sub}</text>
    </g>
  );
}

export default function Explanation() {
  const [paused, setPaused] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  return (
    <main className={"architecture" + (paused ? " paused" : "")}>
      <section id="overview" className="diagram-overview">
        <div className="diagram-tools">
          <a href="/">
            <ArrowLeft />
            Dashboard
          </a>
          <button onClick={() => setPaused(!paused)}>
            {paused ? <Play /> : <Pause />}
            {paused ? "Play" : "Pause"}
          </button>
          <a
            className="download-report"
            href="/reports/Butler-in-60-seconds.pdf"
            download
            aria-label="Download the one-page PDF"
          >
            <Download />
            PDF
          </a>
        </div>
        <h1>How a guest request works</h1>
        <div className="diagram-scroll" tabIndex={0} aria-label="Request flow">
          <div className="pocket-flow">
            {steps.map(([Icon, title, sub], i) => (
              <article key={title}>
                <Icon />
                <div>
                  <b>
                    {i + 1}. {title}
                  </b>
                  <span>{sub}</span>
                  <small>
                    {
                      [
                        "React · Room QR code",
                        "PostgreSQL · AI only if unclear",
                        "Workload + floor distance",
                        "No reply in 5 min → check for cover",
                      ][i]
                    }
                  </small>
                </div>
              </article>
            ))}
            <div className="return">✓ Guest chat · Extra towels delivered</div>
            <footer>Git push → GitHub → Vercel</footer>
          </div>
          <svg
            viewBox="0 0 1160 520"
            role="img"
            aria-labelledby="flow-title flow-description"
          >
            <title id="flow-title">Room 407 requests extra towels</title>
            <desc id="flow-description">
              The guest sends a request to FastAPI. Standard requests bypass AI.
              Dispatch assigns an on-duty housekeeper and checks for missed
              responses. PostgreSQL stores updates. The completed task appears
              in guest chat.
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
                <path d="M0 0L10 5L0 10Z" fill="#417665" />
              </marker>
            </defs>
            <g className="links" markerEnd="url(#arrow)">
              <path d="M254 152H310" />
              <path d="M550 152H606" />
              <path d="M846 152H902" />
              <path d="M1024 224V280Q1024 294 1010 294H150Q136 294 136 280V224" />
            </g>
            <g className="data-links" markerEnd="url(#arrow)">
              <path d="M377 224V250H204V355" />
              <path d="M481 224V260H580V355" markerStart="url(#arrow)" />
              <path d="M728 224V260H937V355" />
            </g>
            {steps.map(([Icon, title, sub], i) => (
              <Node
                key={title}
                x={136 + 296 * i}
                y={80}
                icon={Icon}
                title={title}
                sub={sub}
                step={i}
              />
            ))}
            <text x="136" y="57" className="overline">
              REACT · QR CHAT
            </text>
            <text x="432" y="57" className="overline">
              POST /api/guest
            </text>
            <text x="728" y="57" className="overline">
              WORKLOAD + FLOOR
            </text>
            <text x="1024" y="57" className="overline">
              STAFF APP
            </text>
            <circle
              className="request-dot"
              r="7"
              fill="#008d68"
              stroke="white"
              strokeWidth="2"
            />
            <g className="receipt">
              <rect x="346" y="274" width="436" height="40" rx="20" />
              <CheckCircle2 x="369" y="283" size="22" />
              <text x="579" y="300">
                Guest chat · Extra towels delivered
              </text>
            </g>
            <Node
              x={136}
              y={358}
              icon={Sparkles}
              title="Optional AI"
              sub="Unclear messages only"
            />
            <Node
              x={580}
              y={358}
              icon={Database}
              title="PostgreSQL"
              sub="Rooms · requests · tasks"
            />
            <Node
              x={1024}
              y={358}
              icon={Timer}
              title="No reply in 5 min"
              sub="Check for cover + flag"
            />
            <g className="deployment">
              <GitBranch x="319" y="481" size="21" />
              <text x="592" y="498">
                Git push → GitHub → Vercel · React + FastAPI
              </text>
            </g>
          </svg>
        </div>
        <a className="system-jump" href="#system">
          System design · API &amp; SQL <ArrowDown size={16} />
        </a>
      </section>
      <SystemMap />
    </main>
  );
}
