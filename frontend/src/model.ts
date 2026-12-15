export type Task = {
  id: number;
  started: string | null;
  kind: "guest" | "turnover";
  description: string;
  cleaner: number | null;
};
export type Room = {
  checkedIn?: string;
  completed?: {
    id: number;
    description: string;
    cleaner: string | null;
    time: string;
  }[];
  reservation?: { name: string; contact: string; departure: string | null };
  guestLink?: string;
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
    status: "done" | "review" | "processing";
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
  approvals: Omit<Review, "decision" | "current">[];
  date: string;
  rooms: Room[];
  reviews: Review[];
  cleaners: { id: number; name: string }[];
};
export type Panel =
  | { type: "approvals"; id?: string }
  | { type: "guest" | "queue" | "links" }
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
export const role = location.pathname.slice(1) || "manager";
export const params = new URLSearchParams(location.search);
export const demo = params.has("demo");
export const desk = role === "reception";
export const supervisor = role === "supervisor";
let workspace: Promise<string> | undefined;
export async function api(path: string, body?: unknown): Promise<any> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (path === "guest") headers["X-Stay"] = location.hash.slice(1);
  else if (!path.startsWith("demo/")) {
    const cleaner =
      role === "cleaner" ? "?cleaner=" + Number(params.get("id")) : "";
    workspace ??= api("demo/" + role + cleaner)
      .then((r) => r.token)
      .catch((e) => {
        workspace = undefined;
        throw e;
      });
    headers["X-Workspace"] = await workspace;
  }
  const res = await fetch("/api/" + path, {
    method:
      path === "board" ||
      path.startsWith("history?") ||
      path.startsWith("demo/") ||
      (path === "guest" && !body)
        ? "GET"
        : path.includes("assignee")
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
