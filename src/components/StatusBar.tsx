import { NotificationBell } from "./NotificationBell";
import type { TabId } from "../lib/types";
export function StatusBar({ items, alert, onTab }: { items: string[]; alert?: boolean; onTab?: (t: TabId) => void }) {
  return (
    <footer className="pixel relative z-10 flex h-6 shrink-0 items-center gap-4 border-t-2 border-ink bg-panel px-3 text-[10px] text-steel-3" role="status">
      {items.map((s, i) => (
        <span key={i === 0 ? s : i} className={`flex min-w-0 items-center gap-1.5 ${i === 0 && alert ? "flash text-danger" : ""}`}>
          <span className={`inline-block h-1.5 w-1.5 shrink-0 ${i === 0 && alert ? "bg-danger" : "bg-steel-2"}`} />
          <span className="truncate">{s}</span>
        </span>
      ))}
      <NotificationBell onTab={onTab} />
    </footer>
  );
}
