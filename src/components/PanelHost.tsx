import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { useModalOpen } from "./Modal";
import { uiScale } from "../lib/theme";
import { dockPlace, panelHide, panelShow, type DockSlot, type PanelName } from "../lib/backend";

type Box = { x: number; y: number; w: number; h: number };

/**
 * Calls `show` with the element's box whenever it may have moved, and `hide` when
 * `off` turns on, a dialog opens or the element goes away. Native windows (web panels, docked tools)
 * sit on top of the hub UI, so they follow this box instead of the DOM.
 */
function useTrackedBox(ref: RefObject<HTMLDivElement | null>, off: boolean | undefined, show: (b: Box) => void, hide: () => void) {
  const covered = useModalOpen();
  const hidden = off || covered;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (hidden) {
      hide();
      return;
    }
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        // The page may be zoomed (Appearance → Size); native windows are placed in unzoomed pixels.
        const z = uiScale;
        show({ x: r.left * z, y: r.top * z, w: r.width * z, h: r.height * z });
      });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    ro.observe(document.body);
    window.addEventListener("resize", place);
    // Screen and drawer animations move the box without resizing it: re-place when they finish.
    document.addEventListener("animationend", place);
    const settle = window.setTimeout(place, 320);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      ro.disconnect();
      window.removeEventListener("resize", place);
      document.removeEventListener("animationend", place);
      hide();
    };
    // show/hide are rebuilt each render; the box only depends on the element and `hidden`.
  }, [ref, hidden]);
}

/** Reserves a spot in the layout for a mounted web panel (Discord, the browser, a store). */
export function PanelHost({ name, hidden, className }: { name: PanelName; hidden?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useTrackedBox(
    ref,
    hidden,
    (b) => panelShow(name, b).catch(() => {}),
    () => panelHide(name).catch(() => {}),
  );
  return (
    <div ref={ref} className={`relative bg-ink ${className ?? ""}`}>
      <div className="pixel absolute inset-0 flex items-center justify-center text-[10px] text-steel-3">{hidden ? "" : "Loading…"}</div>
    </div>
  );
}

/** Reserves the spot a docked tool's own window is held over (Windows snap-dock). */
export function DockHost({ slot, hidden, className, children }: { slot: DockSlot; hidden?: boolean; className?: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useTrackedBox(
    ref,
    hidden,
    (b) => dockPlace(slot, b).catch(() => {}),
    () => dockPlace(slot, null).catch(() => {}),
  );
  return (
    <div ref={ref} className={`relative bg-ink ${className ?? ""}`}>
      <div className="pixel absolute inset-0 flex items-center justify-center p-6 text-center text-[10px] text-steel-3">{children}</div>
    </div>
  );
}
