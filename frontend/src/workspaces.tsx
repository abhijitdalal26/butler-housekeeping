import { useState, useEffect, useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowUpRight,
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  ConciergeBell,
  Send,
  Clock3,
  CircleCheck,
  StickyNote,
} from "lucide-react";
import { api, Board, demo, initials, Room, Run, role } from "./model";

export function Back() {
  return demo ? (
    <a className="back" href="/">
      <ArrowLeft /> Manager
    </a>
  ) : null;
}
function Header() {
  return (
    <header>
      <div className="wrap bar">
        <div className="logo">
          <span>
            <ConciergeBell />
          </span>
          Butler
        </div>
        <div className="property">The Grand Hotel</div>
        <div className="space" />
        <Back />
      </div>
    </header>
  );
}

export function Workspaces({ choose }: { choose: () => void }) {
  const links = [
    ["Supervisor", "Assign & review", "/supervisor?demo=1"],
    ["Cleaner", "My tasks", "/cleaner?demo=1"],
    ["Reception", "Check in & out", "/reception?demo=1"],
    ["Guest", "Request service", ""],
  ];
  return (
    <div className="switchboard" aria-label="Explore workspaces">
      {links.map(([name, label, url], i) => (
        <button
          key={name}
          onClick={() => (url ? location.assign(url) : choose())}
        >
          <span className={"art art" + i} aria-hidden="true" />
          <span>
            {name}
            <small>{label}</small>
          </span>
          <ArrowUpRight />
        </button>
      ))}
    </div>
  );
}

export function GuestLinks({ rooms }: { rooms: Room[] }) {
  const [show, setShow] = useState("");
  const [copied, setCopied] = useState("");
  const links = rooms.filter((r) => r.guestLink);
  return (
    <>
      {links.length === 0 && <p>Check in a guest to create a room link.</p>}
      {links.map((r) => (
        <div key={r.guestLink}>
          <div className="linkrow">
            <a
              href={
                role === "manager"
                  ? r.guestLink!.replace("#", "?demo=1#")
                  : r.guestLink
              }
            >
              Room {r.number} <ArrowUpRight />
            </a>
            <button
              className="action"
              aria-expanded={show === r.guestLink}
              onClick={() => setShow(show === r.guestLink ? "" : r.guestLink!)}
            >
              QR code
            </button>
            <button
              className="action"
              onClick={async () => {
                const url = location.origin + r.guestLink;
                try {
                  await navigator.clipboard.writeText(url);
                  setCopied(url);
                } catch {
                  window.prompt("Copy this guest link", url);
                }
              }}
            >
              {copied === location.origin + r.guestLink ? (
                <>
                  <Check />
                  Copied
                </>
              ) : (
                <>
                  <Copy />
                  Copy link
                </>
              )}
            </button>
          </div>
          {show === r.guestLink && (
            <div className="guestqr">
              <QRCodeSVG
                size={208}
                level="M"
                marginSize={4}
                value={location.origin + r.guestLink}
                title={"Guest link for room " + r.number}
              />
              <strong>Scan for room {r.number}</strong>
              <p>Request service and check progress until checkout.</p>
            </div>
          )}
        </div>
      ))}
    </>
  );
}

export function Picker() {
  const [people, setPeople] = useState<Board["cleaners"]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api("demo/cleaner")
      .then((data) => setPeople(data.cleaners))
      .catch(() => setFailed(true));
  }, []);
  return (
    <>
      <Header />
      <main className="narrow">
        <h1>Choose your profile</h1>
        <p>View your assigned rooms and deliveries.</p>
        {failed ? (
          <button className="action" onClick={() => location.reload()}>
            Couldn’t load profiles. Retry
          </button>
        ) : !people ? (
          "Loading team…"
        ) : (
          people.map((c) => (
            <a
              key={c.id}
              className="profile"
              href={"/cleaner?id=" + c.id + (demo ? "&demo=1" : "")}
            >
              <i className={"avatar a" + c.id}>{initials(c.name)}</i>
              {c.name}
              <ChevronRight />
            </a>
          ))
        )}
      </main>
    </>
  );
}

export function Tasks({
  board,
  run,
  busy,
}: {
  board: Board;
  run: Run;
  busy: boolean;
}) {
  const person = board.cleaners[0];
  const count = board.rooms.reduce((n, r) => n + r.tasks.length, 0);
  return (
    <div className="narrow shift">
      <a className="back" href={demo ? "/cleaner?demo=1" : "/cleaner"}>
        <ArrowLeft />
        Change profile
      </a>
      <h1>{person.name.split(" ")[0]}’s tasks</h1>
      <p>
        {count} open · {board.rooms.length}{" "}
        {board.rooms.length === 1 ? "room" : "rooms"}
      </p>
      {!count && (
        <div className="caught">
          <CircleCheck />
          All caught up<small>New assignments will appear here.</small>
        </div>
      )}
      {board.rooms.map((r) => (
        <article key={r.number} className="job">
          <div className={"room-meta " + r.status}>
            <strong>Room {r.number}</strong>
            {r.status}
            {r.arrival && (
              <span className="arrival">
                <Clock3 />
                Arrival today
              </span>
            )}
          </div>
          {r.notes.map((n, i) => (
            <p key={i} className="instructions">
              <StickyNote /> {n}
            </p>
          ))}
          {r.tasks.map((t) => (
            <div className="jobline" key={t.id}>
              <strong>{t.description}</strong>
              <button
                disabled={busy}
                className="primary"
                onClick={() =>
                  run(
                    "tasks/" + t.id + "/complete?version=" + r.version,
                    undefined,
                    "Room " +
                      r.number +
                      (t.kind === "turnover"
                        ? " is ready"
                        : " · Task completed"),
                  )
                }
              >
                <Check />
                {t.kind === "turnover" ? "Mark cleaned" : "Done"}
              </button>
            </div>
          ))}
        </article>
      ))}
    </div>
  );
}

export function Guest() {
  const [room, setRoom] = useState<
    Pick<Room, "number" | "category"> & {
      history: { message: string; status: string; time: string }[];
    }
  >();
  const [offline, setOffline] = useState(false);
  const seq = useRef(0);
  async function refresh() {
    const n = ++seq.current;
    try {
      const info = await api("guest");
      if (n !== seq.current) return;
      setRoom(info);
      setOffline(false);
    } catch (e) {
      if (n !== seq.current) return;
      const expired = e instanceof Error && e.message.includes("expired");
      if (expired) setRoom(undefined);
      setOffline(true);
      setError(
        expired ? e.message : "Unable to refresh your requests. Please retry.",
      );
    }
  }
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, edit] = useState("");
  const [receipt, confirm] = useState("");
  const id = useRef("");
  function change(text: string) {
    edit(text);
    id.current = "";
    setError("");
  }
  useEffect(() => {
    const reload = () => location.reload();
    window.addEventListener("hashchange", reload);
    if (!/^#[0-9a-f-]{36}$/i.test(location.hash))
      setError("Ask reception for your room’s guest link.");
    else refresh();
    const poll = () => {
      if (!document.hidden && location.hash) refresh();
    };
    const timer = setInterval(poll, 15000);
    window.addEventListener("focus", poll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", poll);
      window.removeEventListener("hashchange", reload);
    };
  }, []);
  async function send() {
    setBusy(true);
    setError("");
    try {
      id.current ||= crypto.randomUUID();
      const result = await api("guest", { id: id.current, message });
      refresh();
      confirm(
        result.escalated
          ? "Your request is with the manager for review."
          : result.status === "done"
            ? "Housekeeping has received your request."
            : "Our team will review your message.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Header />
      <main className="narrow stay">
        {!room ? (
          error ? (
            <div role="alert" className="warning">
              {error}
              <button onClick={() => location.reload()}>Retry</button>
            </div>
          ) : (
            "Opening your room…"
          )
        ) : (
          <>
            <div className="welcome">
              <div>
                <span>
                  Room {room.number} · {room.category}
                </span>
                <h1>{receipt ? "Request sent" : "How can we help?"}</h1>
              </div>
              <span className="art art3" />
            </div>
            {receipt ? (
              <div className="guestbody" role="status">
                <CircleCheck />
                <p>{receipt}</p>
                <button
                  className="action"
                  onClick={() => {
                    change("");
                    confirm("");
                  }}
                >
                  New request
                </button>
              </div>
            ) : (
              <form
                className="guestbody"
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
              >
                <label>
                  Message housekeeping
                  <textarea
                    rows={4}
                    required
                    maxLength={800}
                    placeholder="Could we have two extra towels?"
                    value={message}
                    disabled={busy}
                    onChange={(e) => change(e.target.value)}
                  />
                </label>
                <div className="examples">
                  {[
                    "Extra towels",
                    "Two pillows",
                    "Water",
                    "Skip cleaning today",
                  ].map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={
                        busy ||
                        message.toLowerCase().includes(v.toLowerCase()) ||
                        message.length + v.length + 6 > 800
                      }
                      onClick={() =>
                        change(
                          message.trim()
                            ? message.trim() + ", and " + v.toLowerCase()
                            : v,
                        )
                      }
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <p>Shared demo · Please use fictional requests only.</p>
                {error && (
                  <p role="alert" className="warning">
                    {error}
                  </p>
                )}
                <button className="primary" disabled={busy || !message.trim()}>
                  <Send />
                  {busy ? "Sending…" : "Send request"}
                </button>
              </form>
            )}
            <div className="guesthistory">
              <div>
                <h2>My requests</h2>
                <button onClick={refresh}>Refresh</button>
              </div>
              {offline && (
                <p role="alert">Updates paused. Tap Refresh to retry.</p>
              )}
              {!room.history.length && (
                <p>Requests sent from this link will appear here.</p>
              )}
              {room.history.map((item, i) => (
                <article key={i}>
                  <small>{item.time}</small>
                  <p>{item.message}</p>
                  <strong>{item.status}</strong>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}
