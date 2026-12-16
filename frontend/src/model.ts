import { shiftKey } from "./shift";
export type TaskOrigin = {
  processed: "standard" | "ai" | "staff" | null;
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
  saving?: boolean;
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
  arrivalDate?: string | null;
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
    jobs: {
      id: number;
      room: number;
      label: string;
      started: boolean;
      priority: boolean;
    }[];
  }[];
  approvals: Omit<Review, "decision" | "current">[];
  date: string;
  rooms: Room[];
  reviews: Review[];
  cleaners: { id: number; name: string; openJobs?: number; onDuty?: boolean }[];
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
export type RoomEdit =
  | { room: Room; arrival: boolean }
  | { room: Room; task: number; cleaner: number }
  | { room: Room; task: number; started: string };

// Apply only to the snapshot the user edited. A newer server version wins.
export function applyEdit(
  board: Board,
  edit: RoomEdit,
  saving: boolean,
): Board {
  const target = board.rooms.find((r) => r.number === edit.room.number);
  if (!target || target.version !== edit.room.version) return board;
  const room = {
    ...target,
    saving,
    version: target.version + (saving ? 0 : 1),
  };
  let team = board.team;
  if ("arrival" in edit) {
    room.arrival = edit.arrival;
  } else {
    room.tasks = room.tasks.map((t): Task => {
      if (t.id !== edit.task) return t;
      if ("started" in edit) return { ...t, started: edit.started };
      if (edit.cleaner === t.cleaner) return t;
      return {
        ...t,
        cleaner: edit.cleaner,
        started: null,
        origin: {
          processed: t.origin?.processed ?? null,
          assignment: t.cleaner == null ? "manual" : "reassigned",
        },
      };
    });
    if ("started" in edit) {
      team = team?.map((person) => ({
        ...person,
        jobs: person.jobs.map((job) =>
          job.id === edit.task ? { ...job, started: true } : job,
        ),
      }));
    }
  }
  const rooms = board.rooms.map((r) => (r === target ? room : r));
  if ("arrival" in edit)
    rooms.sort(
      (a, b) => Number(b.arrival) - Number(a.arrival) || a.number - b.number,
    );
  return { ...board, rooms, team };
}

export type Run = (
  url: string,
  body: unknown,
  notice: string,
  edit?: RoomEdit,
) => Promise<boolean>;
const [section, profile] = location.pathname.split("/").slice(1);
export const role =
  section === "housekeeping" ? "cleaner" : section || "manager";
const label =
  role === "cleaner" ? "Housekeeping" : role[0].toUpperCase() + role.slice(1);
document.title = label + " · Butler";
const legacyId = new URLSearchParams(location.search).get("id");
let cleanerId: number | undefined;

// Keep access scoped to this browser history entry, including reloads.
// Opening /guest directly must never reuse another tab's stay.
const guestCode =
  role === "guest"
    ? ((location.hash ? location.hash.slice(1) : history.state?.stay) ?? "")
    : "";
const [stayToken, hotel] = String(guestCode).split(".");
export const stay: string =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(stayToken)
    ? stayToken
    : "";
if (role === "guest") {
  history.replaceState(
    stay ? { stay: guestCode } : null,
    "",
    location.pathname,
  );
} else if (role !== "cleaner" && role !== "explanation") {
  const tab = new URLSearchParams(location.search).get("tab");
  const path = role === "manager" ? "/" : "/" + role;
  history.replaceState(
    null,
    "",
    path +
      (tab &&
      /^(overview|activity|requests|rooms|team|reports|history)$/.test(tab)
        ? "?tab=" + tab
        : ""),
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
    "/housekeeping/" +
    (slug && !duplicate ? slug : (slug || "staff") + "-" + c.id)
  );
}

export function selectCleaner(team: Cleaner[]) {
  const match = team.find((c) =>
    profile
      ? cleanerPath(c, team) === "/housekeeping/" + profile.toLowerCase()
      : String(c.id) === legacyId,
  );
  cleanerId = match?.id;
  history.replaceState(
    null,
    "",
    match ? cleanerPath(match, team) : "/housekeeping",
  );
  if (match) document.title = firstName(match) + " · Butler";
  return Boolean(match);
}

export const desk = role === "reception";
export const supervisor = role === "supervisor";
let workspace: Promise<string> | undefined;
export async function api(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<any> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (path === "guest" || path.startsWith("guest/")) {
    headers["X-Stay"] = stay;
    if (hotel) headers["X-Guest-Hotel"] = hotel;
  } else if (!path.startsWith("demo/")) {
    const cleaner = role === "cleaner" ? "?cleaner=" + cleanerId : "";
    workspace ??= api("demo/" + role + cleaner)
      .then((r) => r.token)
      .catch((e) => {
        workspace = undefined;
        throw e;
      });
    headers["X-Workspace"] = await workspace;
  }
  if (role !== "guest" && shiftKey()) headers["X-Sample"] = shiftKey()!;
  const options: RequestInit = {
    cache: "no-store",
    method:
      path === "board" ||
      path.startsWith("board?") ||
      path === "operations" ||
      path.startsWith("operations?") ||
      path.startsWith("inventory?") ||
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
  };
  const read = (ms: number) =>
    fetch("/api/" + path, {
      ...options,
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(ms)])
        : AbortSignal.timeout(ms),
    });
  // Only retry a timed-out dashboard read. Never replay a staff action.
  const dashboardRead =
    signal && options.method === "GET" && path.startsWith("operations?");
  let res: Response;
  try {
    res = await read(dashboardRead ? 4000 : signal ? 12000 : 26000);
  } catch (error) {
    if (
      !dashboardRead ||
      signal?.aborted ||
      !(error instanceof DOMException) ||
      error.name !== "TimeoutError"
    )
      throw error;
    res = await read(8000);
  }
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

export function staffAvailability(person: {
  status: string;
  jobs: { started: boolean | string | null }[];
}) {
  if (person.status !== "On duty") return person.status;
  if (person.jobs.some((job) => job.started)) return "Working";
  return person.jobs.length ? "Queued" : "Available";
}

export const employeeNumber = (id: number) =>
  "HK-" + String(id).padStart(3, "0");
export function matchesEmployee(
  p: { id: number; name: string },
  input: string,
) {
  const q = input.trim().toLowerCase();
  if (/^(hk-?)?\d+$/.test(q)) return p.id === Number(q.replace(/^hk-?/, ""));
  return (
    p.name.toLowerCase().includes(q) ||
    employeeNumber(p.id).toLowerCase().includes(q)
  );
}
