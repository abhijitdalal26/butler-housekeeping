export type TaskOrigin = {
  processed: "ai" | "staff" | null;
  assignment: "auto" | "reassigned" | "manual" | null;
};
export type Task = {
  priority: boolean;
  origin?: TaskOrigin;
  id: number;
  started: string | null;
  kind: "guest" | "turnover";
  description: string;
  cleaner: number | null;
};
export type Room = {
  completed?: {
    origin?: TaskOrigin;
    id: number;
    description: string;
    cleaner: string | null;
    time: string;
  }[];
  guestLink?: string;
  guestName?: string;
  outstanding?: number;
  number: number;
  category: string;
  status: "dirty" | "ready" | "occupied";
  version: number;
  arrival: boolean;
  tasks: Task[];
  notes: string[];
  messages: {
    id: string;
    text: string;
    received: string;
    status: "done" | "review" | "processing" | "waiting";
    resolution: string;
    decision: string;
  }[];
};
export type Review = {
  decision: string;
  assigned: string[];
  received: string;
  previous: boolean;
  id: string;
  room: number;
  message: string;
  current: boolean;
  reason: string;
};
export type Board = {
  team?: {
    id: number | null;
    name: string;
    jobs: {id:number;room:number;label:string;started:boolean;priority:boolean}[];
  }[];
  approvals: Omit<Review, "decision" | "current">[];
  date: string;
  rooms: Room[];
  reviews: Review[];
  cleaners: { id: number; name: string }[];
};
export type Panel =
  | { type: "approvals"; id?: string }
  | { type: "guest" | "queue" | "links" | "views" }
  | { type: "review"; id: string }
  | {
      type: "detail" | "checkin" | "checkout" | "assign";
      room: number;
      welcome?: boolean;
      task?: number;
      version?: number;
    };
export type Run = (
  url: string,
  body: unknown,
  notice: string,
) => Promise<boolean>;
const [section, profile] = location.pathname.split("/").slice(1);
export const role = section === "housekeeping" ? "cleaner" : section || "manager";
const label = role === "cleaner" ? "Housekeeping" : role[0].toUpperCase() + role.slice(1);
document.title = label + " · Butler";
const legacyId = new URLSearchParams(location.search).get("id");
let cleanerId: number | undefined;

// Keep access scoped to this browser history entry, including reloads.
// Opening /guest directly must never reuse another tab's stay.
const stayToken =
  role === "guest"
    ? ((location.hash ? location.hash.slice(1) : history.state?.stay) ?? "")
    : "";
export const stay: string =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(stayToken)
    ? stayToken
    : "";
if (role === "guest") {
  history.replaceState(stay ? { stay } : null, "", location.pathname);
} else if (role !== "cleaner") {
  history.replaceState(
    null,
    "",
    role === "manager" ? "/" : "/" + role,
  );
}

type Cleaner = Board["cleaners"][number];
const firstName = (c: Cleaner) => c.name.trim().split(/\s+/)[0];
const slugOf = (c: Cleaner) =>
  firstName(c)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
export function cleanerPath(c: Cleaner, team: Cleaner[]) {
  const slug = slugOf(c);
  const duplicate = team.some(
    (other) => other.id !== c.id && slugOf(other) === slug,
  );
  return (
    "/housekeeping/" + (slug && !duplicate ? slug : (slug || "staff") + "-" + c.id)
  );
}

export function selectCleaner(team: Cleaner[]) {
  const match = team.find((c) =>
    profile
      ? cleanerPath(c, team) === "/housekeeping/" + profile.toLowerCase()
      : String(c.id) === legacyId,
  );
  cleanerId = match?.id;
  history.replaceState(null, "", match ? cleanerPath(match, team) : "/housekeeping");
  if (match) document.title = firstName(match) + " · Butler";
  return Boolean(match);
}

export const desk = role === "reception";
export const supervisor = role === "supervisor";
let workspace: Promise<string> | undefined;
export async function api(path: string, body?: unknown): Promise<any> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (path === "guest" || path.startsWith("guest/")) headers["X-Stay"] = stay;
  else if (!path.startsWith("demo/")) {
    const cleaner = role === "cleaner" ? "?cleaner=" + cleanerId : "";
    workspace ??= api("demo/" + role + cleaner)
      .then((r) => r.token)
      .catch((e) => {
        workspace = undefined;
        throw e;
      });
    headers["X-Workspace"] = await workspace;
  }
  const res = await fetch("/api/" + path, {
    cache: "no-store",
    method:
      path === "board" ||
      path.startsWith("history?") ||
      path.startsWith("manager/requests?") ||
      path.startsWith("demo/") ||
      (path === "guest" && !body)
        ? "GET"
        : path.includes("assignee") || path.endsWith("/arrival")
          ? "PATCH"
          : "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(26000),
  });
  const data = await res.json();
  if (res.status === 403) workspace = undefined;
  if (!res.ok)
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : "Please check your entries and try again.",
    );
  return data;
}
export const initials = (name: string) =>
  name
    .split(" ")
    .map((w) => w[0])
    .join("");
