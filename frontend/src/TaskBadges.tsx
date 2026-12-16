import {
  Bot,
  UserCheck,
  Workflow,
  ArrowRightLeft,
  Clock3,
  Info,
  ChevronDown,
} from "lucide-react";
import type { TaskOrigin } from "./model";

const badges = {
  standard: {
    icon: Workflow,
    label: "Standard request",
    description: "A preset service matched the full request and created this task directly.",
  },
  ai: {
    icon: Bot,
    label: "AI processed",
    description:
      "AI interpreted the guest’s message and the system created this task.",
  },
  staff: {
    icon: UserCheck,
    label: "Staff reviewed",
    description: "A staff member reviewed the request and created this task.",
  },
  auto: {
    icon: Workflow,
    label: "Auto-assigned",
    description: "The system chose a housekeeper based on open jobs.",
  },
  manual: {
    icon: UserCheck,
    label: "Staff assigned",
    description: "A staff member chose the first housekeeper for this task.",
  },
  reassigned: {
    icon: ArrowRightLeft,
    label: "Reassigned",
    description: "The task moved to another housekeeper.",
  },
} as const;

type Kind = keyof typeof badges;
function Badge({ kind }: { kind: Kind }) {
  const { icon: Icon, label, description } = badges[kind];
  return (
    <span className={kind} title={description}>
      <Icon aria-hidden="true" />
      {label}
    </span>
  );
}

export function TaskBadges({ origin }: { origin?: TaskOrigin }) {
  if (!origin) return null;
  const { processed, assignment } = origin;
  return (
    <div className="task-badges">
      {processed && <Badge kind={processed} />}
      {assignment && <Badge kind={assignment} />}
    </div>
  );
}

export function BadgeGuide() {
  return (
    <details className="badge-guide">
      <summary>
        <Info aria-hidden="true" />
        What do these badges mean?
        <ChevronDown aria-hidden="true" />
      </summary>
      <dl>
        {(Object.keys(badges) as Kind[]).map((kind) => (
          <div key={kind}>
            <dt className="task-badges">
              <Badge kind={kind} />
            </dt>
            <dd>{badges[kind].description}</dd>
          </div>
        ))}
        <div>
          <dt>
            <span className="arrival">
              <Clock3 aria-hidden="true" />
              Arrival today
            </span>
          </dt>
          <dd>A guest is expected to check in today.</dd>
        </div>
        <div>
          <dt className="priority-label">Priority cleaning</dt>
          <dd>
            A manager moved this room to the top of the housekeeper’s pending list.
          </dd>
        </div>
      </dl>
    </details>
  );
}
