import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./model";

export function useSnapshot<T>(path: string | null) {
  const [data, setData] = useState<T>();
  const [loadedPath, setLoadedPath] = useState<string>();
  const [updated, setUpdated] = useState<Date>();
  const [failure, setFailure] = useState("");
  const sequence = useRef(0);
  const pending = useRef(false);
  const expired = failure.includes("expired");
  const refresh = useCallback(async () => {
    if (!path || expired) return;
    const id = ++sequence.current;
    pending.current = true;
    try {
      const result = await api(path);
      if (sequence.current !== id) return;
      setData(result);
      setLoadedPath(path);
      setUpdated(new Date());
      setFailure("");
    } catch (error) {
      if (sequence.current !== id) return;
      const message = error instanceof Error ? error.message : "";
      if (path === "guest" && message.includes("expired")) {
        setData(undefined);
        history.replaceState(null, "", "/guest");
        setFailure(message);
      } else setFailure("Unable to refresh. Please retry.");
    } finally {
      if (sequence.current === id) pending.current = false;
    }
  }, [path, expired]);

  useEffect(() => {
    if (!path || expired) return;
    const poll = () => {
      if (!document.hidden && !pending.current) refresh();
    };
    const reconnect = () => {
      if (!document.hidden) refresh();
    };
    refresh();
    const timer = window.setInterval(poll, 5000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("focus", poll);
    window.addEventListener("pageshow", poll);
    window.addEventListener("online", reconnect);
    return () => {
      sequence.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
      window.removeEventListener("pageshow", poll);
      window.removeEventListener("online", reconnect);
    };
  }, [path, expired, refresh]);
  return { data, setData, loadedPath, updated, failure, refresh };
}

export function LastUpdated({ at }: { at?: Date }) {
  return at ? (
    <small className="last-updated">
      Last updated <time dateTime={at.toISOString()}>{at.toLocaleTimeString()}</time>
    </small>
  ) : null;
}
