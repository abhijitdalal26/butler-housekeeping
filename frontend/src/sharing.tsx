import { useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { ArrowUpRight, Check, Copy, QrCode, MessageCircle } from "lucide-react";
import { Room } from "./model";

function welcomeImage(qr: HTMLCanvasElement, greeting: string, room: number) {
  const card = document.createElement("canvas");
  card.width = 800;
  card.height = 960;
  const ctx = card.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 800, 960);
  ctx.fillStyle = "#183f34";
  ctx.textAlign = "center";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText("The Grand Hotel · Room " + room, 400, 68);
  ctx.font = "bold 46px sans-serif";
  ctx.fillText(greeting, 400, 140, 736);
  ctx.drawImage(qr, 80, 166, 640, 640);
  ctx.font = "30px sans-serif";
  ctx.fillText("Scan to request housekeeping", 400, 855);
  ctx.font = "24px sans-serif";
  ctx.fillText("Private guest link · Expires at checkout", 400, 907);
  return new Promise<File>((resolve, reject) =>
    card.toBlob((blob) =>
      blob
        ? resolve(
            new File([blob], "room-" + room + ".png", { type: "image/png" }),
          )
        : reject(new Error("Image unavailable")),
    ),
  );
}

function WelcomeShare({
  room,
  greeting,
  message,
  url,
  expanded,
}: {
  room: number;
  greeting: string;
  message: string;
  url: string;
  expanded: boolean;
}) {
  const qr = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const canShareImage = navigator.canShare?.({
    files: [new File(["png"], "room.png", { type: "image/png" })],
  });
  async function share() {
    setFailed(false);
    try {
      const file = await welcomeImage(qr.current!, greeting, room);
      await navigator.share({ files: [file], text: message });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setFailed(true);
    }
  }
  return (
    <>
      {canShareImage && (
        <>
          <button className="primary" onClick={share}>
            <QrCode /> Share QR + message
          </button>
          <small className="share-help">
            {failed
              ? "Image unavailable. Use the WhatsApp link below."
              : "Choose WhatsApp. If the caption is missing, paste the message."}
          </small>
        </>
      )}
      <a
        className="action whatsapp"
        href={"https://wa.me/?text=" + encodeURIComponent(message)}
        target="_blank"
        rel="noopener noreferrer"
      >
        <MessageCircle /> WhatsApp · text + link
      </a>
      <div hidden={!expanded}>
        <div className="shareintro">
          <QRCodeCanvas
            ref={qr}
            value={url}
            size={640}
            level="M"
            marginSize={4}
            title={"Guest link for room " + room}
            style={{ width: "100%", height: "auto" }}
          />
          <div>
            <strong>Scan for room {room}</strong>
            <p>This link expires at checkout.</p>
          </div>
        </div>
      </div>
      {canShareImage && (
        <button
          className="action copy-welcome"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(message);
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            } catch {
              window.prompt("Copy welcome message", message);
            }
          }}
        >
          <Copy /> {copied ? "Copied" : "Copy welcome message"}
        </button>
      )}
    </>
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
              <a href={path} target="_blank" rel="noopener noreferrer">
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
            <WelcomeShare
              room={r.number}
              {...{ greeting, message, url, expanded }}
            />
          </div>
        );
      })}
    </>
  );
}
