import { useEffect, useState } from "react";

const KEY = "hub.detailsWidth";
const MIN = 280;
const MAX = 760;
export const DEFAULT_DETAILS_WIDTH = 340;
const clamp = (w: number) => Math.round(Math.min(MAX, Math.max(MIN, w)));

/** Width of the right-hand details panel, remembered between runs. */
export function useDetailsWidth(): [number, (w: number) => void] {
  const [width, setWidth] = useState(() => clamp(Number(localStorage.getItem(KEY)) || DEFAULT_DETAILS_WIDTH));
  useEffect(() => {
    localStorage.setItem(KEY, String(width));
  }, [width]);
  return [width, (w) => setWidth(clamp(w))];
}

/** Drag bar between the library grid and the details panel. Double-click resets it; arrow keys nudge it. */
export function Splitter({ width, onWidth }: { width: number; onWidth: (w: number) => void }) {
  const [drag, setDrag] = useState(false);
  const start = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = width;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    setDrag(true);
    const move = (ev: PointerEvent) => onWidth(w0 + (x0 - ev.clientX));
    const up = () => {
      setDrag(false);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the game details"
      aria-valuenow={width}
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      tabIndex={0}
      title="Drag to resize (double-click to reset)"
      className={`splitter ${drag ? "dragging" : ""}`}
      onPointerDown={start}
      onDoubleClick={() => onWidth(DEFAULT_DETAILS_WIDTH)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") onWidth(width + 20);
        else if (e.key === "ArrowRight") onWidth(width - 20);
        else return;
        e.preventDefault();
      }}
    />
  );
}
