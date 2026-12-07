import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Maximize, Share2, Trash2, X } from "lucide-react";
import { coverSrc, errorText, screenshotCopy, screenshotDelete, windowFullscreen } from "../lib/backend";
import { SmallButton } from "./Slab";

export type ViewShot = { path: string; taken: number; label: string };
const when = (s: number) => new Date(s * 1000).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Full-screen picture viewer: ← → (or the on-screen arrows) step, C copies the picture,
 * Delete sends it to the Recycle Bin after you confirm, F toggles full screen, Esc closes.
 * `pad` lets couch mode drive it with a controller (it passes the same actions in).
 */
export function ShotViewer({
  shots,
  index,
  onIndex,
  onClose,
  onDeleted,
  onError,
  onShare,
}: {
  shots: ViewShot[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onDeleted?: (path: string) => void;
  onError: (m: string) => void;
  /** Open Discord in the hub (the picture is copied first, ready to paste). */
  onShare?: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState("");
  const cur = shots[index];
  const step = (d: number) => {
    setConfirm(false);
    onIndex(Math.max(0, Math.min(shots.length - 1, index + d)));
  };
  const copy = () =>
    cur &&
    screenshotCopy(cur.path)
      .then(() => setNote("Copied. Paste it anywhere (Ctrl+V)."))
      .catch((e) => onError(errorText(e)));
  const share = () =>
    cur &&
    onShare &&
    screenshotCopy(cur.path)
      .then(() => {
        onShare();
        onClose();
      })
      .catch((e) => onError(errorText(e)));
  const del = () => {
    if (!cur || !onDeleted) return;
    if (!confirm) return setConfirm(true);
    setConfirm(false);
    screenshotDelete(cur.path)
      .then(() => {
        setNote("Moved to the Recycle Bin.");
        onDeleted(cur.path);
      })
      .catch((e) => onError(errorText(e)));
  };
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(""), 2500);
    return () => window.clearTimeout(t);
  }, [note]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (k === "escape") confirm ? setConfirm(false) : onClose();
      else if (k === "arrowright") step(1);
      else if (k === "arrowleft") step(-1);
      else if (k === "c" && !e.ctrlKey) copy();
      else if (e.ctrlKey && k === "c") copy();
      else if (k === "delete") del();
      else if (k === "enter" && confirm) del();
      else if (k === "f") windowFullscreen().catch(() => {});
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  if (!cur) return null;
  return (
    <div className="viewer screen-in" role="dialog" aria-label="Screenshot viewer">
      <div className="flex items-center gap-3 px-4 py-2 text-[12px] text-bone">
        <span className="truncate">
          <span className="text-brass-4">{cur.label}</span> · {when(cur.taken)} · {index + 1} of {shots.length}
        </span>
        <span className="ml-auto flex items-center gap-[6px]">
          <SmallButton className="px-3" onClick={copy} title="Copy the picture (C)">
            <span className="inline-flex items-center gap-1.5">
              <Copy size={14} /> Copy
            </span>
          </SmallButton>
          {onShare && (
            <SmallButton className="px-3" onClick={share} title="Copy the picture and open Discord, then paste it into any chat with Ctrl+V">
              <span className="inline-flex items-center gap-1.5">
                <Share2 size={14} /> Share to Discord
              </span>
            </SmallButton>
          )}
          {onDeleted && (
            <SmallButton className="px-3" onClick={del} title="Send it to the Recycle Bin (Delete)">
              <span className={`inline-flex items-center gap-1.5 ${confirm ? "text-[#f0a0a0]" : ""}`}>
                <Trash2 size={14} /> {confirm ? "Press again to delete" : "Delete"}
              </span>
            </SmallButton>
          )}
          <SmallButton className="px-3" onClick={() => windowFullscreen().catch(() => {})} title="Full screen (F)">
            <Maximize size={14} />
          </SmallButton>
          <SmallButton className="px-3" onClick={onClose} title="Close (Esc)">
            <X size={14} />
          </SmallButton>
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-16 pb-6" onClick={onClose}>
        <img key={cur.path} src={coverSrc(cur.path)} alt="" className="pop-in rounded-md shadow-2xl" onClick={(e) => e.stopPropagation()} />
        <button
          type="button"
          className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-bone hover:bg-black/80 disabled:opacity-20"
          disabled={index === 0}
          onClick={(e) => {
            e.stopPropagation();
            step(-1);
          }}
          aria-label="Newer picture"
        >
          <ChevronLeft size={28} />
        </button>
        <button
          type="button"
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-bone hover:bg-black/80 disabled:opacity-20"
          disabled={index === shots.length - 1}
          onClick={(e) => {
            e.stopPropagation();
            step(1);
          }}
          aria-label="Older picture"
        >
          <ChevronRight size={28} />
        </button>
        {note && <div className="pop-in absolute bottom-8 rounded-md bg-black/80 px-3 py-1.5 text-[12px] text-bone">{note}</div>}
      </div>
    </div>
  );
}
