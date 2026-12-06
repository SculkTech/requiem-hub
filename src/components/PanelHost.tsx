import { useEffect, useRef } from "react";
import { panelHide, panelShow, type PanelName } from "../lib/backend";

/**
 * Reserves a spot in the layout for a mounted web panel (Discord or the browser).
 * The real page is a separate native webview that Rust keeps exactly over this box.
 * Native webviews sit on top of the hub UI, so hide the panel whenever something
 * (a dialog, a drag) needs to be drawn over it.
 */
export function PanelHost({ name, hidden, className }: { name: PanelName; hidden?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (hidden) {
      panelHide(name).catch(() => {});
      return;
    }
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        panelShow(name, { x: r.left, y: r.top, w: r.width, h: r.height }).catch(() => {});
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
      panelHide(name).catch(() => {});
    };
  }, [name, hidden]);

  return (
    <div ref={ref} className={`relative bg-ink ${className ?? ""}`}>
      <div className="pixel absolute inset-0 flex items-center justify-center text-[10px] text-steel-3">{hidden ? "" : "Loading…"}</div>
    </div>
  );
}
