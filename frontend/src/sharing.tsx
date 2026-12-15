import { useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { ArrowUpRight, Check, Copy, QrCode, MessageCircle } from "lucide-react";
import { Room } from "./model";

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
        const greeting = r.guestName
          ? "Welcome, " + r.guestName + "!"
          : "Welcome!";
        const message =
          greeting +
          " We’re glad you’re staying at The Grand Hotel. Use this link to request housekeeping for room " +
          r.number +
          " and track your requests. It expires at checkout.\n\n" +
          url;
        return (
          <div key={path}>
            {r.guestName && <strong className="stay-name">{greeting}</strong>}
            <div className="linkrow">
              <a href={path}>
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
            <a
              className="action whatsapp"
              href={"https://wa.me/?text=" + encodeURIComponent(message)}
              target="_blank"
              rel="noopener noreferrer"
              title="Choose a recipient and review the greeting in WhatsApp"
            >
              <MessageCircle />
              Share on WhatsApp
            </a>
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
