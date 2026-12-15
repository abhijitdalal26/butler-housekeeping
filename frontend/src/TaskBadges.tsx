import { Sparkles, UserCheck, Workflow, ArrowRightLeft } from "lucide-react";
import type { TaskOrigin } from "./model";

export function TaskBadges({ origin }: { origin?: TaskOrigin }) {
  if (!origin) return null;
  const { processed, assignment } = origin;
  return (
    <div className="task-badges">
      {processed === "ai" && (
        <span className="ai">
          <Sparkles />
          AI processed
        </span>
      )}
      {processed === "staff" && (
        <span>
          <UserCheck />
          Staff reviewed
        </span>
      )}
      {assignment === "auto" && (
        <span>
          <Workflow />
          Auto-assigned
        </span>
      )}
      {assignment === "reassigned" && (
        <span className="changed">
          <ArrowRightLeft />
          Reassigned
        </span>
      )}
      {assignment === "manual" && (
        <span>
          <UserCheck />
          Staff assigned
        </span>
      )}
    </div>
  );
}
