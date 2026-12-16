import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ConciergeBell,
  Database,
  MonitorSmartphone,
  Network,
  Server,
  Sparkles,
  Timer,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import "./explanation.css";

const chapters = [
  ["system", "System map", Network],
  ["request", "Guest request", Workflow],
  ["dispatch", "Assignment", Users],
  ["database", "Database", Database],
  ["reliability", "Scale & recovery", Server],
] as const;

function Node({
  icon: Icon,
  title,
  sub,
  children,
}: {
  icon: LucideIcon;
  title: string;
  sub: string;
  children: React.ReactNode;
}) {
  return (
    <article className="arch-node">
      <Icon />
      <small>{sub}</small>
      <h3>{title}</h3>
      {children}
    </article>
  );
}

function Connector({
  label,
  oneWay = false,
}: {
  label: string;
  oneWay?: boolean;
}) {
  return (
    <div className="arch-connector">
      {oneWay ? <ArrowRight /> : <ArrowRightLeft />}
      <span>{label}</span>
    </div>
  );
}

function System() {
  return (
    <>
      <h1>How Butler works</h1>
      <p className="arch-intro">
        Five views share one service and one database. A guest asks for water, a
        housekeeper delivers it, and the manager can see who owns the job.
      </p>
      <section className="arch-diagram" aria-label="System architecture">
        <div className="arch-chain">
          <Node
            icon={MonitorSmartphone}
            sub="React · TypeScript"
            title="Browser"
          >
            <p>
              Guests use a stay link. Staff open the manager, supervisor,
              reception or housekeeper view.
            </p>
            <code>GET /api/operations</code>
          </Node>
          <Connector label="HTTPS · JSON" />
          <Node icon={Server} sub="Python · Vercel" title="FastAPI">
            <p>
              Checks access, routes the request, selects an owner and validates
              every change.
            </p>
            <code>backend/main.py</code>
          </Node>
          <Connector label="SQLAlchemy" />
          <Node icon={Database} sub="PostgreSQL · Neon" title="Shared records">
            <p>
              Stores rooms, stays, requests, tasks, duty status, deadlines and
              handoff history.
            </p>
            <code>backend/db.py</code>
          </Node>
        </div>
        <div className="arch-branches">
          <div>
            <CalendarClock />
            <div>
              <b>GitHub Actions → FastAPI</b>
              <p>
                A scheduled call checks deadlines even when staff close their
                browsers.
              </p>
            </div>
          </div>
          <div>
            <Sparkles />
            <div>
              <b>FastAPI ↔ AI provider</b>
              <p>
                Interprets free text when a rule cannot resolve it. Python
                validates the result before saving work.
              </p>
            </div>
          </div>
        </div>
      </section>
      <p className="arch-callout">
        <ArrowRightLeft />
        Visible dashboards poll every five seconds. After a write, the
        initiating view requests fresh data immediately.
      </p>
    </>
  );
}

const paths = [
  {
    label: "Water bottle",
    steps: [
      [
        "Guest",
        "Tap Water bottle, then Send",
        "The browser sends a request ID and message to POST /api/guest. The X-Stay header identifies the current stay.",
      ],
      [
        "FastAPI",
        "Validate and match",
        "The server resolves the room from the stay, checks the request ID, and matches the entire message against the standard service rules.",
      ],
      [
        "PostgreSQL",
        "Save the work",
        "One transaction stores the request, guest receipt, delivery task, deadline and assignment. Two different requested items can produce two tasks.",
      ],
      [
        "Housekeeper",
        "Accept → Start → Finish",
        "The server checks ownership. Starting records the time and finishing closes the job. A delivery leaves the room occupied.",
      ],
      [
        "Guest",
        "See the outcome",
        "GET /api/guest reads updates for this stay. Completion appears when every task from the request is finished.",
      ],
    ],
  },
  {
    label: "Unclear message",
    steps: [
      [
        "Guest",
        "“Can you bring the same as yesterday?”",
        "The service is unclear. Butler saves the original message so staff can recover it even if interpretation fails.",
      ],
      [
        "FastAPI",
        "Classify the message",
        "Recognized complaints go to staff and financial exceptions go to the manager. Eligible free text is sent for structured interpretation outside the database transaction.",
      ],
      [
        "AI + rules",
        "Check the proposed result",
        "Python checks wording, timing and restrictions. A vague reference can trigger one predefined clarification question.",
      ],
      [
        "Guest",
        "Clarify once",
        "The reply goes to POST /api/guest/{id}/reply with the stay header. The server interprets the exchange and checks that the stay is still active.",
      ],
      [
        "Supervisor",
        "Resolve exceptions",
        "If the reply remains unclear, the provider fails or the quota runs out, staff can review the saved request and create tasks or notes.",
      ],
    ],
  },
  {
    label: "Checkout",
    steps: [
      [
        "Reception",
        "Confirm checkout",
        "A staff action or booking event reaches the API. The server locks the room and checks the current state.",
      ],
      [
        "FastAPI",
        "End guest access",
        "The stay link expires. Unfinished requests go to review. Closing a job at checkout does not count as delivery.",
      ],
      [
        "PostgreSQL",
        "Create a turnover",
        "The room becomes dirty. A partial unique index allows one open turnover per room, even when checkout is retried.",
      ],
      [
        "Housekeeper",
        "Clean the room",
        "The assigned employee starts and finishes the turnover. A cleaning request during a stay is a separate guest task.",
      ],
      [
        "Reception",
        "Check in the next guest",
        "Finishing the turnover marks the room ready. Check-in creates a fresh stay identity and a new guest link.",
      ],
    ],
  },
];

function RequestFlow() {
  const [index, setIndex] = useState(0);
  return (
    <>
      <h1>Follow a request</h1>
      <p className="arch-intro">
        Choose a scenario to trace the handoffs between the browser, the API and
        the database.
      </p>
      <div className="arch-options">
        {paths.map((p, i) => (
          <button
            key={p.label}
            aria-pressed={index === i}
            onClick={() => setIndex(i)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <ol className="arch-steps" key={index}>
        {paths[index].steps.map(([actor, title, description]) => (
          <li key={title}>
            <strong>{actor}</strong>
            <div>
              <h3>{title}</h3>
              <p>{description}</p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

function Dispatch() {
  return (
    <>
      <h1>Who takes the next job?</h1>
      <p className="arch-intro">
        Only on-duty staff qualify. The dispatcher adds estimated open work, the
        new task and two minutes per floor from each person's assigned floor.
        The lowest estimate wins, with staff ID breaking ties.
      </p>
      <section className="arch-example">
        <h2>Example · Water for room 407</h2>
        <div className="arch-candidates">
          <div>
            <strong>Maya · Floor 4</strong>
            <p>30 min cleaning + 5 min delivery</p>
            <b>35 min</b>
          </div>
          <div>
            <strong>Noah · Floor 5</strong>
            <p>5 min delivery + 2 min travel</p>
            <b>7 min · Assigned</b>
          </div>
          <div>
            <strong>Elena · Floor 4</strong>
            <p>On break</p>
            <b>Unavailable</b>
          </div>
        </div>
      </section>
      <h2>What if five jobs are still open?</h2>
      <div className="arch-grid">
        <Node
          icon={Timer}
          sub="5 min · Response window"
          title="No acknowledgement"
        >
          <p>
            On the next check, offer unstarted work to another eligible person.
            Avoid people who already missed that task. Keep the original
            deadline.
          </p>
        </Node>
        <Node
          icon={CalendarClock}
          sub="15 min delivery · 90 min cleaning"
          title="Deadline at risk"
        >
          <p>
            Move a queued task early if the projected finish reaches its
            deadline and another person saves more than three minutes. Flag
            uncovered work for staff.
          </p>
        </Node>
        <Node icon={Users} sub="Work already started" title="Confirm a handoff">
          <p>
            Keep the current owner while work is underway. A supervisor can
            confirm the person has stopped and transfer the job. The manager
            sees who took over and why.
          </p>
        </Node>
      </div>
      <p className="arch-callout">
        <CheckCircle2 />
        Example · If Maya goes off duty with five jobs, four queued jobs return
        to dispatch. Her active job waits for a confirmed handoff. All five keep
        their deadlines.
      </p>
    </>
  );
}

const groups = [
  [
    "Room and stay",
    "rooms · stay_info · events",
    "A room stores its current stay identifier, status, arrival date and version. Booking event IDs prevent duplicate processing.",
  ],
  [
    "Guest conversation",
    "requests · guest_receipts · guest_updates",
    "Each request belongs to a room and can record its stay. Only requests with a guest receipt appear through the guest link.",
  ],
  [
    "Exceptions",
    "notes · clarifications · escalations",
    "A request can produce instructions, one clarification exchange and a separate manager decision.",
  ],
  [
    "Staff",
    "cleaners · duty · workspaces",
    "Each housekeeper has a duty record and assigned floor. A demo workspace identifies a role and, when relevant, one housekeeper.",
  ],
  [
    "Work and deadlines",
    "tasks · service_tickets · dispatch_history",
    "A task holds the current owner. Its ticket holds the original deadline, most recent offer and acceptance. Each transfer adds a history row.",
  ],
  [
    "Execution",
    "work_started · job_completions · task_origins · cleaning_priority",
    "Separate records distinguish starting, finishing, prioritizing and processing. Explicit completion is different from administrative closure.",
  ],
  [
    "Operational controls",
    "submission_log · interpretation_usage · chat_usage · dispatch_schedule · demo_days",
    "These records enforce request limits, track AI usage, coordinate sweeps and initialize the simulated arrivals feed.",
  ],
];

function Data() {
  return (
    <>
      <h1>Inside PostgreSQL</h1>
      <p className="arch-intro">
        A guest request can create several tasks. Each task has its own owner
        and service clock. Turnovers can exist independently of guest requests.
      </p>
      <section className="arch-schema" aria-label="Core database relationships">
        <div className="arch-chain">
          <div>
            <b>rooms</b>
            <code>number · stay</code>
          </div>
          <Connector label="1 to many" oneWay />
          <div>
            <b>requests</b>
            <code>id · room</code>
          </div>
          <Connector label="1 to many" oneWay />
          <div>
            <b>tasks</b>
            <code>id · source · cleaner</code>
          </div>
        </div>
        <div className="arch-relations">
          <span>cleaners → many tasks</span>
          <span>task → one service ticket</span>
          <span>task → many handoffs</span>
        </div>
      </section>
      <h2>Explore the records</h2>
      <div className="arch-tables">
        {groups.map(([title, tables, text]) => (
          <details key={title}>
            <summary>
              {title}
              <code>{tables}</code>
            </summary>
            <p>{text}</p>
          </details>
        ))}
      </div>
    </>
  );
}

function Reliability() {
  return (
    <>
      <h1>Running a 500-room shift</h1>
      <p className="arch-intro">
        The demo uses ten floors and 40 staff profiles. One backend handles the
        property. PostgreSQL coordinates simultaneous changes across server
        instances.
      </p>
      <div className="arch-grid">
        <Node icon={MonitorSmartphone} sub="Read path" title="Find one room">
          <p>
            GET /api/inventory returns 20 filtered rooms per page. Opening room
            407 requests only its details and team workloads via GET
            /api/board?number=407.
          </p>
        </Node>
        <Node icon={Database} sub="Write path" title="Handle two updates">
          <p>
            Room row locks serialize writes. Version checks reject stale edits.
            A transaction-level advisory lock coordinates assignment decisions
            across rooms.
          </p>
        </Node>
        <Node
          icon={CalendarClock}
          sub="Deadline checks"
          title="Recover unattended work"
        >
          <p>
            GitHub Actions requests a sweep every five minutes. Active dashboard
            reads can trigger one every 45 seconds. Scheduled jobs can run late.
          </p>
        </Node>
        <Node
          icon={ArrowRightLeft}
          sub="Delivery guarantees"
          title="Retry safely"
        >
          <p>
            Request IDs identify repeat submissions. A task changes owners in
            place. Assignment history and room version changes commit together.
          </p>
        </Node>
        <Node
          icon={Sparkles}
          sub="Failure handling"
          title="Keep service available"
        >
          <p>
            Standard supplies and cleaning use code. Free-text interpretation
            can fail over to human review. Manager reports query saved data in
            Python.
          </p>
        </Node>
        <Node icon={Users} sub="Access model" title="Scope each view">
          <p>
            Staff requests use X-Workspace. Guest requests use X-Stay. The
            public role picker is for demonstrations. A hotel rollout would
            require employee authentication.
          </p>
        </Node>
      </div>
      <p className="arch-callout">
        <BookOpen />
        The demo uses manual duty changes and estimated durations. Before a
        hotel rollout, measure peak traffic and validate service targets against
        real shifts.
      </p>
    </>
  );
}

const views = [System, RequestFlow, Dispatch, Data, Reliability];
function currentChapter() {
  return Math.max(
    0,
    chapters.findIndex(([id]) => id === location.hash.slice(1)),
  );
}
export default function Explanation() {
  const [index, setIndex] = useState(currentChapter);
  useEffect(() => {
    document.title = "System architecture · Butler";
    const sync = () => {
      setIndex(currentChapter());
      window.scrollTo(0, 0);
    };
    const key = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const next =
        event.key === "ArrowRight"
          ? index + 1
          : event.key === "ArrowLeft"
            ? index - 1
            : index;
      if (next !== index && chapters[next]) location.hash = chapters[next][0];
    };
    window.addEventListener("hashchange", sync);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("keydown", key);
    };
  }, [index]);
  const View = views[index];
  return (
    <div className="architecture">
      <header>
        <div className="wrap bar">
          <a href="/" className="logo">
            <span>
              <ConciergeBell />
            </span>
            Butler
          </a>
          <span className="property">System architecture</span>
          <div className="space" />
          <a href="/">
            <ArrowLeft />
            Dashboard
          </a>
        </div>
      </header>
      <main className="wrap">
        <nav aria-label="Architecture chapters">
          {chapters.map(([id, label, Icon], i) => (
            <a
              key={id}
              href={"#" + id}
              aria-current={index === i ? "page" : undefined}
            >
              <Icon />
              {label}
            </a>
          ))}
        </nav>
        <section className="arch-page" key={index}>
          <View />
        </section>
        <div className="arch-pager">
          {index > 0 && (
            <a href={"#" + chapters[index - 1][0]}>
              <ChevronLeft />
              {chapters[index - 1][1]}
            </a>
          )}
          <div className="space" />
          <small>
            {index + 1} / {chapters.length}
          </small>
          <a
            className="primary"
            href={"#" + chapters[(index + 1) % chapters.length][0]}
          >
            {chapters[(index + 1) % chapters.length][1]}
            <ChevronRight />
          </a>
        </div>
      </main>
    </div>
  );
}
