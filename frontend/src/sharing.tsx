import { useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { ArrowUpRight, Check, Copy, QrCode } from "lucide-react";
import { Room, role } from "./model";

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
  if (!links.length)
    return (
      <p>No active guest links. Check in a guest in a ready room first.</p>
    );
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
                QR code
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
              <div className="shareintro">
                <QRCodeCanvas
                  value={url}
                  size={512}
                  level="M"
                  marginSize={4}
                  title={"Guest link for room " + r.number}
                  style={{ width: "100%", height: "auto" }}
                />
                <div>
                  <strong>Scan for room {r.number}</strong>
                  <p>This link expires at checkout.</p>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
