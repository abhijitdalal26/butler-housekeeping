import { useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  MessageCircle,
  QrCode,
  Share2,
} from "lucide-react";
import { Room, role } from "./model";

function welcome(room: number, name: string, url: string) {
  const greeting = name.trim() ? "Hello " + name.trim() + "! " : "";
  return (
    greeting +
    "Welcome to The Grand Hotel.\n\nFor room " +
    room +
    ", use this link to request towels or amenities, arrange or skip cleaning, and track your requests.\n\n" +
    url +
    "\n\nYour link expires at checkout. Enjoy your stay!\nThe Grand Hotel team"
  );
}

function SharePanel({
  room,
  url,
  firstName,
}: {
  room: number;
  url: string;
  firstName?: string;
}) {
  const [name, setName] = useState(firstName ?? "");
  const [feedback, setFeedback] = useState("");
  const [manual, setManual] = useState(false);
  const qr = useRef<HTMLCanvasElement>(null);
  const message = welcome(room, name, url);
  function fallback() {
    setManual(true);
    setFeedback("Select the message below and copy it to your preferred app.");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setFeedback("Welcome message copied.");
    } catch {
      fallback();
    }
  }
  async function share() {
    setFeedback("");
    if (!navigator.share) {
      fallback();
      return;
    }
    try {
      await navigator.share({ text: message });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) fallback();
    }
  }
  function download() {
    if (!qr.current) return;
    const a = document.createElement("a");
    a.href = qr.current.toDataURL("image/png");
    a.download = "grand-hotel-room-" + room + ".png";
    a.click();
  }
  return (
    <div className="sharepanel">
      <div className="shareintro">
        <QRCodeCanvas
          ref={qr}
          size={512}
          level="M"
          marginSize={4}
          value={url}
          title={"Guest link for room " + room}
          style={{ width: "100%", height: "auto" }}
        />
        <div>
          <strong>Scan for room {room}</strong>
          <p>Share privately with this guest. Access ends at checkout.</p>
        </div>
      </div>
      <label>
        Guest first name <small>(optional)</small>
        <input
          maxLength={36}
          autoComplete="off"
          placeholder="Fictional name for this demo"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setFeedback("");
          }}
        />
      </label>
      <div className="shareactions">
        <a
          className="action filled"
          href={"https://wa.me/?text=" + encodeURIComponent(message)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle />
          WhatsApp
        </a>
        <button className="action" onClick={share}>
          <Share2 />
          Share
        </button>
        <button className="action" onClick={copy}>
          <Copy />
          Copy message
        </button>
        <button className="action" onClick={download}>
          <Download />
          Download QR
        </button>
      </div>
      <div role="status">{feedback}</div>
      <details open={manual} onToggle={(e) => setManual(e.currentTarget.open)}>
        <summary>Preview welcome message</summary>
        <textarea
          aria-label="Welcome message"
          readOnly
          rows={9}
          value={message}
          onFocus={(e) => e.target.select()}
        />
      </details>
    </div>
  );
}

export function GuestLinks({
  rooms,
  welcome = false,
}: {
  rooms: Room[];
  welcome?: boolean;
}) {
  const [show, setShow] = useState(welcome ? (rooms[0]?.guestLink ?? "") : "");
  const [copied, setCopied] = useState("");
  const links = rooms.filter((r) => r.guestLink);
  if (!links.length) return <p>Check in a guest to create a room link.</p>;
  return (
    <>
      {links.map((r) => {
        const path = r.guestLink!;
        const url = location.origin + path;
        const expanded = show === path;
        return (
          <div key={path}>
            <div className="linkrow">
              <a
                href={role === "manager" ? path.replace("#", "?demo=1#") : path}
              >
                Room {r.number}
                <ArrowUpRight />
              </a>
              <button
                className="action"
                aria-expanded={expanded}
                onClick={() => setShow(expanded ? "" : path)}
              >
                <QrCode />
                Share &amp; QR
              </button>
              <button
                className="action"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    setCopied(url);
                  } catch {
                    window.prompt("Copy this guest link", url);
                  }
                }}
              >
                {copied === url ? (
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
            {expanded && (
              <SharePanel
                room={r.number}
                url={url}
                firstName={r.reservation?.name.split(/\s+/)[0]}
              />
            )}
          </div>
        );
      })}
    </>
  );
}
