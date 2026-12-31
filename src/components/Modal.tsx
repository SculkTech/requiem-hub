import { useEffect, useSyncExternalStore, type ReactNode } from "react";

let open = 0;
const watchers = new Set<() => void>();
const count = (n: number) => {
  open += n;
  watchers.forEach((w) => w());
};
const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};
/** True while a dialog is open. Native panels (Discord, the browser) would cover it, so they hide meanwhile. */
export const useModalOpen = () => useSyncExternalStore(watch, () => open > 0);

/** A dialog over the hub: click outside or press Esc to close. */
export function Modal({ label, onClose, children, className = "w-[720px]" }: { label: string; onClose: () => void; children: ReactNode; className?: string }) {
  useEffect(() => {
    count(1);
    return () => count(-1);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/70" onClick={onClose}>
      <div
        className={`pop-in flex max-h-[84vh] max-w-[92vw] flex-col gap-3 border-2 border-ink bg-panel p-4 ${className}`}
        style={{ boxShadow: "inset 2px 2px 0 var(--color-bevel-hi), inset -2px -2px 0 var(--color-bevel-lo)" }}
        role="dialog"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
