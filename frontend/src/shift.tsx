import { useEffect, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";

const storage = "butler.shift.v1";
function saved() {
  try {
    const value = JSON.parse(localStorage.getItem(storage) || "null");
    if (value?.key && value.expires > Date.now())
      return value as { key: string; expires: number };
  } catch {
    return undefined;
  }
}
let shift = saved();
export function shiftKey() {
  return shift?.key;
}
async function create(previous?: string) {
  const response = await fetch("/api/sample", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ previous }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("Could not prepare sample shift");
  const result = await response.json();
  localStorage.setItem(storage, JSON.stringify(result));
  shift = result;
}
export function Sample({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!!shift);
  const [failed, setFailed] = useState(false);
  async function prepare() {
    setFailed(false);
    try {
      await navigator.locks.request(storage, async () => {
        shift = saved();
        if (!shift) await create();
      });
      setReady(true);
    } catch {
      setFailed(true);
    }
  }
  useEffect(() => {
    if (!ready) {
      void prepare();
      return;
    }
    function sync(event: StorageEvent) {
      if (event.key === storage && saved()?.key !== shiftKey())
        location.reload();
    }
    window.addEventListener("storage", sync);
    const timeout = window.setTimeout(
      () => location.reload(),
      Math.max(0, shift!.expires - Date.now()),
    );
    return () => {
      window.removeEventListener("storage", sync);
      clearTimeout(timeout);
    };
  }, [ready]);
  return ready ? (
    children
  ) : (
    <main className="wrap" role="status">
      <h1>Butler</h1>
      {failed ? (
        <>
          <p>
            Couldn’t load this sample shift. Check your connection and browser
            storage.
          </p>
          <button className="primary" onClick={prepare}>
            Try again
          </button>
        </>
      ) : (
        <p>Preparing your sample shift · 500 rooms and 40 housekeepers…</p>
      )}
    </main>
  );
}
export function Restart() {
  const [busy, setBusy] = useState(false);
  async function reset() {
    if (
      !confirm(
        "Restart this sample shift? This resets your changes across all staff tabs and closes the current guest links.",
      )
    )
      return;
    setBusy(true);
    try {
      await navigator.locks.request(storage, async () => {
        if (shiftKey() === saved()?.key) await create(shiftKey());
      });
      location.replace("/");
    } catch {
      setBusy(false);
      alert("Couldn’t confirm the restart. Refresh and try again.");
    }
  }
  return (
    <button disabled={busy} className="restart-shift" onClick={reset}>
      <RotateCcw />
      {busy ? "Restarting…" : "Restart sample shift"}
    </button>
  );
}
