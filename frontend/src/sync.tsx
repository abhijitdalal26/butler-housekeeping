import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./model";

export function useSnapshot<T>(path: string | null, revision = 0) {
  const [data, setData] = useState<T>();
  const [loadedPath, setLoadedPath] = useState<string>();
  const [updated, setUpdated] = useState<Date>();
  const [failure, setFailure] = useState("");
  const sequence = useRef(0);
  const currentPath = useRef(path);
  const pending = useRef<AbortController | undefined>(undefined);
  const expired = failure.includes("expired");
  const refresh = useCallback(async () => {
    // A write can finish after its tab or modal has closed.
    if (!path || expired || path !== currentPath.current) return;
    const id = ++sequence.current;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    try {
      const result = await api(path, undefined, controller.signal);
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
      if (sequence.current === id) pending.current = undefined;
    }
  }, [path, expired]);

  useEffect(() => {
    currentPath.current = path;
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
      currentPath.current = null;
      sequence.current++;
      pending.current?.abort();
      pending.current = undefined;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
      window.removeEventListener("pageshow", poll);
      window.removeEventListener("online", reconnect);
    };
  }, [path, expired, refresh, revision]);
  return { data, setData, loadedPath, updated, failure, refresh };
}

export function LastUpdated({ at }: { at?: Date }) {
  return at ? (
    <small className="last-updated">
      Last updated{" "}
      <time dateTime={at.toISOString()}>{at.toLocaleTimeString()}</time>
    </small>
  ) : null;
}

export function useDebouncedSearch(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), 120);
    return () => window.clearTimeout(timer);
  }, [value]);
  return value ? settled : "";
}
