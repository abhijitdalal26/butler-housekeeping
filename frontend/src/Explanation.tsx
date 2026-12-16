import { ArrowDown, ArrowLeft, Download, Printer } from "lucide-react";
import "./explanation.css";
import { InteractiveGuide } from "./InteractiveGuide";

type StepProps = {
  x: number;
  y: number;
  title: string;
  detail?: string;
  shape?: "process" | "decision" | "terminal";
};

function Step({ x, y, title, detail, shape = "process" }: StepProps) {
  const decision = shape === "decision";
  const terminal = shape === "terminal";
  return (
    <g
      transform={"translate(" + x + " " + y + ")"}
      fill={terminal ? "white" : "#111"}
      textAnchor="middle"
    >
      {decision ? (
        <path
          d="M0 -59 L159 0 0 59 -159 0Z"
          fill="white"
          stroke="#111"
          strokeWidth="2.3"
        />
      ) : (
        <rect
          x="-151"
          y={terminal ? -25 : -34}
          width="302"
          height={terminal ? 50 : 68}
          rx={terminal ? 25 : 2}
          fill={terminal ? "#111" : "white"}
          stroke="#111"
          strokeWidth="2"
        />
      )}
      <text y={detail ? -5 : 6} fontSize="19" fontWeight="700">
        {title}
      </text>
      {detail && (
        <text
          y="18"
          fontWeight={decision ? 650 : 450}
          fontSize={decision ? 18 : 16.5}
        >
          {detail}
        </text>
      )}
    </g>
  );
}

function Arrow({
  d,
  label,
  x,
  y,
}: {
  d: string;
  label?: string;
  x?: number;
  y?: number;
}) {
  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke="#111"
        strokeWidth="2"
        markerEnd="url(#flow-arrow)"
      />
      {label && (
        <text
          x={x}
          y={y}
          fontSize="16"
          fontWeight="700"
          textAnchor="middle"
          fill="#111"
          stroke="white"
          strokeWidth="9"
          paintOrder="stroke"
        >
          {label}
        </text>
      )}
    </g>
  );
}

function PortraitFlow() {
  return (
    <svg
      className="portrait-flow"
      viewBox="0 0 440 1220"
      role="img"
      aria-label="Guest request and room turnover flowchart"
    >
      <defs>
        <marker
          id="portrait-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M0 0 10 5 0 10Z" fill="#111" />
        </marker>
      </defs>
      <Step x={220} y={30} shape="terminal" title="Guest checks in" />
      <Arrow d="M220 56V82" />
      <Step
        x={220}
        y={117}
        title="Guest requests towels"
        detail="FastAPI verifies the stay link"
      />
      <Arrow d="M220 152V177" />
      <Step
        x={220}
        y={237}
        shape="decision"
        title="Standard"
        detail="request?"
      />
      <Arrow d="M60 237H36V330H108V355" label="Yes" x={70} y={335} />
      <Arrow d="M380 237H404V330H332V355" label="No" x={370} y={335} />
      <g textAnchor="middle" fill="#111" fontSize="17">
        <rect
          x="5"
          y="356"
          width="206"
          height="68"
          fill="white"
          stroke="#111"
          strokeWidth="2"
        />
        <text x="108" y="385" fontWeight="700">
          Match a preset
        </text>
        <text x="108" y="407">
          Rules only
        </text>
        <rect
          x="229"
          y="356"
          width="206"
          height="68"
          fill="white"
          stroke="#111"
          strokeWidth="2"
        />
        <text x="332" y="385" fontWeight="700">
          Check the details
        </text>
        <text x="332" y="407">
          AI or clarification
        </text>
      </g>
      <Arrow d="M108 425V456H220V484" />
      <path d="M332 425V456H220" stroke="#111" strokeWidth="2" fill="none" />
      <Step
        x={220}
        y={519}
        title="Create a service task"
        detail="Save the task in PostgreSQL"
      />
      <Arrow d="M220 554V586" />
      <Step
        x={220}
        y={621}
        title="Assign on-duty staff"
        detail="Compare workload and floor"
      />
      <Arrow d="M220 656V690" />
      <Step
        x={220}
        y={750}
        shape="decision"
        title="On track?"
        detail="Active and on time"
      />
      <Arrow d="M380 750H418V621H372" label="No" x={418} y={713} />
      <text
        transform="translate(403 692) rotate(-90)"
        fontSize="16"
        fontWeight="600"
      >
        Retry
      </text>
      <Arrow d="M220 810V843" label="Yes" x={246} y={832} />
      <Step
        x={220}
        y={878}
        title="Housekeeper delivers"
        detail="The guest sees completion in chat"
      />
      <Arrow d="M220 913V947" />
      <Step
        x={220}
        y={982}
        title="Guest checks out"
        detail="The stay link expires"
      />
      <Arrow d="M220 1017V1051" />
      <Step
        x={220}
        y={1086}
        title="Housekeeping cleans"
        detail="Complete the turnover task"
      />
      <Arrow d="M220 1121V1155" />
      <Step x={220} y={1181} shape="terminal" title="Room ready for arrival" />
    </svg>
  );
}

function StayFlow() {
  return (
    <svg
      className="stay-flow"
      viewBox="0 0 1190 722"
      role="img"
      aria-labelledby="flow-title flow-desc"
    >
      <title id="flow-title">
        How Butler works from check-in to a clean room
      </title>
      <desc id="flow-desc">
        After check-in a guest requests towels. FastAPI verifies the stay.
        Standard services use rules. Other requests can use AI, guest
        clarification or staff review. PostgreSQL stores the task. Butler
        assigns on-duty staff by workload and floor. Inactivity or a delay
        triggers a search for cover. The guest sees completion. Checkout
        triggers cleaning before the room becomes ready again.
      </desc>
      <defs>
        <marker
          id="flow-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M0 0 10 5 0 10Z" fill="#111" />
        </marker>
      </defs>
      <Step x={595} y={31} shape="terminal" title="Guest checks in" />
      <Arrow d="M595 57V81" />
      <Step
        x={595}
        y={116}
        title="Guest requests towels"
        detail="FastAPI verifies the stay link"
      />
      <Arrow d="M595 151V172" />
      <Step
        x={595}
        y={232}
        shape="decision"
        title="Standard"
        detail="request?"
      />
      <Arrow d="M435 232H323" label="Yes" x={379} y={237} />
      <Arrow d="M755 232H867" label="No" x={811} y={237} />
      <Step
        x={171}
        y={232}
        title="Match a preset service"
        detail="Use rules without calling AI"
      />
      <Step
        x={1019}
        y={232}
        title="Interpret the message"
        detail="Use AI or ask for clarification"
      />
      <Arrow d="M171 267V341H443" />
      <Arrow d="M1019 267V341H747" label="Once confirmed" x={884} y={346} />
      <Step
        x={595}
        y={341}
        title="Create a service task"
        detail="Save the task in PostgreSQL"
      />
      <Arrow d="M595 376V406" />
      <Step
        x={595}
        y={441}
        title="Assign on-duty staff"
        detail="Compare workload and floor"
      />
      <Arrow d="M595 476V502" />
      <Step
        x={595}
        y={562}
        shape="decision"
        title="On track?"
        detail="Active and on time"
      />
      <Arrow d="M755 562H867" label="No" x={811} y={567} />
      <Step
        x={1019}
        y={562}
        title="Look for cover"
        detail="Reassign unstarted work"
      />
      <Arrow d="M1019 527V441H747" label="Retry" x={883} y={446} />
      <Arrow d="M595 622V648" label="Yes" x={625} y={641} />
      <Step
        x={595}
        y={683}
        title="Housekeeper delivers"
        detail="Mark the task complete"
      />
      <Arrow d="M747 683H867" />
      <Step
        x={1019}
        y={683}
        title="Guest sees completion"
        detail="Status updates in chat"
      />
      <Arrow d="M443 683H323" label="Later" x={383} y={688} />
      <Step
        x={171}
        y={683}
        title="Guest checks out"
        detail="The stay link expires"
      />
      <Arrow d="M171 648V597" />
      <Step
        x={171}
        y={562}
        title="Housekeeping cleans"
        detail="Complete the turnover task"
      />
      <Arrow d="M171 527V467" />
      <Step x={171} y={441} shape="terminal" title="Room ready for arrival" />
    </svg>
  );
}

function Database({ x, y }: { x: number; y: number }) {
  return (
    <g
      transform={"translate(" + x + " " + y + ")"}
      textAnchor="middle"
      fill="#111"
    >
      <path
        d="M-151 -38V35C-151 61 151 61 151 35V-38"
        stroke="#111"
        strokeWidth="2"
        fill="white"
      />
      <ellipse
        cy="-38"
        rx="151"
        ry="18"
        fill="white"
        stroke="#111"
        strokeWidth="2"
      />
      <text y="7" fontSize="19" fontWeight="700">
        PostgreSQL database
      </text>
      <text y="31" fontSize="16.5">
        Rooms, staff, requests and tasks
      </text>
    </g>
  );
}

function Architecture() {
  return (
    <svg
      className="stay-flow"
      viewBox="0 0 1190 722"
      role="img"
      aria-labelledby="system-title system-desc"
    >
      <title id="system-title">Butler system architecture</title>
      <desc id="system-desc">
        React sends HTTPS requests to FastAPI and receives JSON responses. The
        visible dashboard checks for changes every five seconds. The Python
        backend handles routine operations directly. For free text it can ask an
        AI provider to interpret the question, then validates the answer. Python
        runs queries and saves changes in PostgreSQL through SQLAlchemy.
      </desc>
      <Step
        x={595}
        y={45}
        title="React frontend"
        detail="Guest and staff browsers"
      />
      <Arrow
        d="M443 45H390V121H171V155"
        label="Send a request"
        x={280}
        y={126}
      />
      <Arrow
        d="M747 45H800V121H1019V155"
        label="Refresh every 5 seconds"
        x={910}
        y={126}
      />
      <Step x={171} y={190} title="Guest chat" detail="POST /api/guest" />
      <Step
        x={1019}
        y={190}
        title="Staff dashboard"
        detail="GET /api/operations"
      />
      <Arrow d="M323 190H443" label="HTTPS" x={383} y={195} />
      <Arrow d="M867 190H747" label="HTTPS" x={807} y={195} />
      <Step
        x={595}
        y={190}
        title="FastAPI · Python backend"
        detail="Validate access and input"
      />
      <Arrow d="M595 155V80" label="JSON response" x={595} y={122} />
      <Arrow d="M595 225V267" />
      <Step
        x={595}
        y={327}
        shape="decision"
        title="Needs AI"
        detail="interpretation?"
      />
      <Arrow d="M435 327H323" label="No" x={379} y={332} />
      <Arrow d="M755 327H867" label="Yes" x={811} y={332} />
      <Step
        x={171}
        y={327}
        title="Built-in Python rules"
        detail="Preset requests and staff actions"
      />
      <Step
        x={1019}
        y={327}
        title="AI service"
        detail="Interpret a free-text message"
      />
      <Arrow d="M171 362V425" />
      <Arrow d="M1019 362V425" label="Structured JSON" x={1019} y={398} />
      <Step
        x={171}
        y={460}
        title="Select an operation"
        detail="Fetch a report or update a task"
      />
      <Step
        x={1019}
        y={460}
        title="Validate the AI result"
        detail="Ask for clarification if unclear"
      />
      <Arrow d="M323 460H443" />
      <Arrow d="M867 460H747" label="Validated" x={807} y={465} />
      <Step
        x={595}
        y={460}
        title="Python application logic"
        detail="Assign work or calculate totals"
      />
      <Arrow d="M595 495V528" />
      <Step
        x={595}
        y={563}
        title="SQLAlchemy"
        detail="Run queries and save changes"
      />
      <Arrow d="M443 563H306V677H443" label="SQL queries" x={306} y={625} />
      <Arrow d="M747 677H884V563H747" label="Results" x={884} y={625} />
      <Database x={595} y={663} />
    </svg>
  );
}

function PortraitArchitecture() {
  return (
    <svg
      className="portrait-flow"
      viewBox="0 0 440 1150"
      role="img"
      aria-labelledby="system-title system-desc"
    >
      <Step
        x={220}
        y={40}
        title="React frontend"
        detail="Guest chat and staff dashboard"
      />
      <Arrow d="M134 75V152" label="HTTPS request" x={134} y={118} />
      <Arrow d="M306 152V75" label="JSON response" x={306} y={118} />
      <Step
        x={220}
        y={187}
        title="FastAPI · Python backend"
        detail="Validate access and input"
      />
      <Arrow d="M220 222V256" />
      <Step
        x={220}
        y={316}
        shape="decision"
        title="Needs AI"
        detail="interpretation?"
      />
      <Arrow d="M60 316H36V404H108V430" label="No" x={70} y={409} />
      <Arrow d="M380 316H404V404H332V430" label="Yes" x={370} y={409} />
      <g textAnchor="middle" fill="#111" fontSize="17">
        <rect
          x="5"
          y="431"
          width="206"
          height="80"
          fill="white"
          stroke="#111"
          strokeWidth="2"
        />
        <text x="108" y="465" fontWeight="700">
          Python rules
        </text>
        <text x="108" y="489">
          Preset requests
        </text>
        <rect
          x="229"
          y="431"
          width="206"
          height="80"
          fill="white"
          stroke="#111"
          strokeWidth="2"
        />
        <text x="332" y="465" fontWeight="700">
          AI service
        </text>
        <text x="332" y="489">
          Interpret free text
        </text>
        <rect
          x="229"
          y="573"
          width="206"
          height="80"
          fill="white"
          stroke="#111"
          strokeWidth="2"
        />
        <text x="332" y="607" fontWeight="700">
          Python checks
        </text>
        <text x="332" y="631">
          Validate the result
        </text>
      </g>
      <Arrow d="M332 512V572" label="JSON" x={332} y={548} />
      <Arrow d="M108 512V692H220V729" />
      <path d="M332 654V692H220" stroke="#111" strokeWidth="2" fill="none" />
      <Step
        x={220}
        y={764}
        title="Python application logic"
        detail="Assign work or calculate totals"
      />
      <Arrow d="M220 799V834" />
      <Step
        x={220}
        y={869}
        title="SQLAlchemy"
        detail="Run queries and save changes"
      />
      <Arrow d="M134 904V988" label="SQL queries" x={134} y={952} />
      <Arrow d="M306 988V904" label="Results" x={306} y={952} />
      <Database x={220} y={1042} />
    </svg>
  );
}

export default function Explanation() {
  return (
    <main className="butler-chart">
      <header>
        <a href="/">
          <ArrowLeft />
          Dashboard
        </a>
        <nav aria-label="Flowchart actions">
          <a href="#overview">Request flow</a>
          <a className="api-jump" href="#api-sql">
            API &amp; SQL
          </a>
          <a href="#charts">
            <ArrowDown />
            Flowcharts
          </a>
          <a href="#system" className="jump-system">
            Architecture
          </a>
          <button onClick={() => window.print()}>
            <Printer />
            Print
          </button>
          <a
            href="/reports/Butler-flowcharts.pdf"
            aria-label="Download both flowcharts as a PDF"
            download
          >
            <Download />
            PDF
          </a>
        </nav>
      </header>
      <InteractiveGuide />
      <section id="charts" aria-labelledby="chart-heading">
        <div className="flow-heading">
          <h2 id="chart-heading">How Butler works</h2>
          <p>From check-in to the next arrival</p>
        </div>
        <div
          className="flow-viewport"
          tabIndex={0}
          role="region"
          aria-label="Hotel service flowchart"
        >
          <StayFlow />
          <PortraitFlow />
        </div>
      </section>
      <section id="system" aria-labelledby="system-heading">
        <div className="flow-heading">
          <h2 id="system-heading">System architecture</h2>
          <p>How data moves through Butler</p>
        </div>
        <div className="flow-viewport">
          <Architecture />
          <PortraitArchitecture />
        </div>
      </section>
    </main>
  );
}
