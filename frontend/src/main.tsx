import { Sample } from "./shift";
import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/dm-sans";
import "./styles.css";
import "./workspaces.css";
import { api, role, type Panel, type Board, type Run } from "./model";
import { Guest, Picker } from "./workspaces";
import { Operations } from "./Operations";
import { Panels } from "./forms";
import { useSnapshot } from "./sync";

function Staff() {
  const [desk, setDesk] = useState<{ room?: number; panel: Panel } | null>(
    null,
  );
  const [message, setMessage] = useState("");
  useEffect(() => {
    function restore() {
      setDesk(history.state?.desk ?? null);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  return (
    <>
      <div inert={!!desk}>
        <Operations
          message={message}
          active={!desk}
          openDesk={(room, panel) => {
            setMessage("");
            history.pushState({ desk: { room, panel } }, "", location.href);
            setDesk({ room, panel });
          }}
        />
      </div>
      {desk && (
        <StaffPanel
          initial={desk.room}
          initialPanel={desk.panel}
          back={(notice = "") => {
            setMessage(notice);
            if (history.state?.desk) history.back();
            else setDesk(null);
          }}
        />
      )}
    </>
  );
}

function StaffPanel({
  initial,
  initialPanel,
  back,
}: {
  initial?: number;
  initialPanel: Panel;
  back: (notice?: string) => void;
}) {
  const [panel, setPanel] = useState(initialPanel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path =
    panel.type === "views"
      ? null
      : initial === undefined
        ? "board"
        : "board?number=" + initial;
  const { data, refresh, failure } = useSnapshot<Board>(path);
  const run: Run = async (url, body, notice) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      const result = await api(url, body);
      if (result.moved && result.status === "occupied") {
        await refresh();
        setPanel({ type: "detail", room: result.moved, welcome: true });
      } else back(notice);
      return true;
    } catch (e) {
      setError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Connection interrupted. Check the latest status before retrying.",
      );
      void refresh();
      return false;
    } finally {
      setBusy(false);
    }
  };
  if (!data && path)
    return (
      <div className="toast" role="status">
        {failure ||
          (initial ? "Opening room " + initial + "…" : "Loading details…")}
        {failure && <button onClick={() => refresh()}>Retry</button>}
        <button onClick={() => back()}>Cancel</button>
      </div>
    );
  return (
    <Panels
      panel={panel}
      board={
        data ?? {
          rooms: [],
          cleaners: [],
          reviews: [],
          approvals: [],
          date: "",
        }
      }
      run={run}
      open={(next) => {
        setError("");
        if (next) setPanel(next);
        else back();
      }}
      error={error || failure}
      busy={busy}
    />
  );
}
const Explanation = lazy(() => import("./Explanation"));
createRoot(document.getElementById("root")!).render(
  role === "explanation" ? (
    <Suspense fallback={<main className="wrap">Loading architecture…</main>}>
      <Explanation />
    </Suspense>
  ) : role === "guest" ? (
    <Guest />
  ) : (
    <Sample>
      {role === "cleaner" ? (
        <Picker>
          <Staff />
        </Picker>
      ) : (
        <Staff />
      )}
    </Sample>
  ),
);
