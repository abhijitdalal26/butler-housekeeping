export type Task = {
  id: number;
  kind: "guest" | "turnover";
  description: string;
  cleaner: number | null;
};
export type Room = {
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
  }[];
};
export type Review = {
  received: string;
  previous: boolean;
  id: string;
  room: number;
  message: string;
  current: boolean;
  reason: string;
};
export type Board = {
  date: string;
  rooms: Room[];
  reviews: Review[];
  cleaners: { id: number; name: string }[];
};
export type Panel =
  | { type: "guest" | "queue" }
  | { type: "review"; id: string }
  | {
      type: "detail" | "checkout" | "assign";
      room: number;
      task?: number;
      version?: number;
    };
export type Run = (
  url: string,
  body: unknown,
  notice: string,
) => Promise<boolean>;
export async function api(path: string, body?: unknown) {
  const res = await fetch("/api/" + path, {
    method:
      path === "board" ? "GET" : path.includes("assignee") ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(26000),
  });
  const data = await res.json();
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
