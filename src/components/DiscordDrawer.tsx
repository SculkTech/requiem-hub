import { useRef, useState } from "react";
import { openUrl } from "../lib/backend";
import { PanelHost } from "./PanelHost";
import { SmallButton } from "./Slab";

const MIN = 320;
const MAX = 1100;

/**
 * Discord's official web app, mounted inside the hub. Drag the left edge to resize.
 * While dragging, the Discord page is hidden so the mouse isn't swallowed by it.
 */
export function DiscordDrawer(props: { width: number; onWidth: (w: number) => void; onClose: () => void; onPopOut: () => void; suspended: boolean }) {
  const [width, setWidth] = useState(props.width);
  const [dragging, setDragging] = useState(false);
  const start = useRef({ x: 0, w: 0 });

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, w: width };
    setDragging(true);
  };
  const move = (e: React.PointerEvent) => {
    if (!dragging) return;
    const w = Math.round(start.current.w + (start.current.x - e.clientX));
    setWidth(Math.min(MAX, Math.max(MIN, Math.min(w, window.innerWidth - 600))));
  };
  const up = () => {
    if (!dragging) return;
    setDragging(false);
    props.onWidth(width);
  };

  return (
    <aside className="relative z-10 flex shrink-0 flex-col border-l-2 border-ink" style={{ width, background: "color-mix(in srgb, var(--color-panel) 96%, transparent)" }}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize Discord panel"
        title="Drag to resize"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        className={`absolute -left-[5px] top-0 bottom-0 z-20 w-[8px] cursor-col-resize ${dragging ? "bg-tab/60" : "hover:bg-tab/40"}`}
      />
      <div className="flex h-12 shrink-0 items-center gap-2 border-b-2 border-ink px-3">
        <span className="pixel text-[11px] text-brass-4">Discord</span>
        <span className="text-[11px] text-steel-3">{dragging ? `${width}px` : ""}</span>
        <div className="ml-auto flex gap-[6px]">
          <SmallButton className="w-16" onClick={() => openUrl("discord://")} title="Open the Discord desktop app">App</SmallButton>
          <SmallButton className="w-20" onClick={props.onPopOut} title="Move Discord to its own window (for a second monitor)">Pop out</SmallButton>
          <SmallButton className="w-16" onClick={props.onClose} title="Hide the Discord panel">Hide</SmallButton>
        </div>
      </div>
      <PanelHost name="discord" hidden={dragging || props.suspended} className="min-h-0 flex-1" />
    </aside>
  );
}
