import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, X, Download } from "lucide-react";

const film = "/reports/Butler-in-60-seconds.mp4";

export function DiagramTour() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [architecture, setArchitecture] = useState(false);
  function play(seconds: number) {
    const player = video.current!;
    if (!dialog.current!.open) dialog.current!.showModal();
    if (!player.hasAttribute("src")) player.src = film;
    player.currentTime = seconds;
    void player.play().catch(() => {
      /* Native playback controls remain available. */
    });
  }
  return (
    <>
      <button
        className="tour-trigger"
        onClick={() => play(0)}
        aria-label="Play 60-second video tour"
        aria-haspopup="dialog"
      >
        <Play size={15} fill="currentColor" /> <span>Play tour</span> 60s
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          aria-label="How Butler works in 60 seconds"
          className="diagram-tour"
          onClose={() => video.current?.pause()}
        >
          <div className="tour-title">
            <strong>How Butler works</strong>
            <a href={film} download>
              <Download />
              Video
            </a>
            <button
              aria-label="Close video"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <video
            controls
            playsInline
            preload="none"
            ref={video}
            aria-label="Silent walkthrough with on-screen captions"
            onTimeUpdate={(e) =>
              setArchitecture(e.currentTarget.currentTime >= 30)
            }
          />
          <div className="tour-chapters">
            <button
              onClick={() => play(0)}
              aria-current={!architecture ? "step" : undefined}
            >
              0:00 · Guest stay
            </button>
            <button
              onClick={() => play(30)}
              aria-current={architecture ? "step" : undefined}
            >
              0:30 · Architecture
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
