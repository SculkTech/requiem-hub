import { useEffect, useState } from "react";
import { openNotifications } from "./Notifications";
import { useNotes } from "../lib/notify";
import type { TabId } from "../lib/types";

const DAY = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** Your computer's date and time, e.g. "Thu, Dec 10, 2026 • 6:20 PM". */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <time dateTime={now.toISOString()}>{`${DAY.format(now)} • ${TIME.format(now)}`}</time>;
}

export function StatusBar({ items, alert, onTab }: { items: string[]; alert?: boolean; onTab?: (t: TabId) => void }) {
  const unread = useNotes().filter((n) => !n.read).length;
  return (
    <footer className="pixel relative z-10 flex h-6 shrink-0 items-center gap-4 border-t-2 border-ink bg-panel px-3 text-[10px] text-steel-3" role="status">
      {items.map((s, i) => (
        <span key={i === 0 ? s : i} className={`flex min-w-0 items-center gap-1.5 ${i === 0 && alert ? "flash text-danger" : ""}`}>
          <span className={`inline-block h-1.5 w-1.5 shrink-0 ${i === 0 && alert ? "bg-danger" : "bg-steel-2"}`} />
          <span className="truncate">{s}</span>
        </span>
      ))}
      <span className="ml-auto flex shrink-0 items-center gap-4">
        {unread > 0 && onTab && (
          <button type="button" className="text-brass-4" onClick={() => openNotifications(onTab)} title="Open Settings → Notifications">
            {unread} new
          </button>
        )}
        <Clock />
      </span>
    </footer>
  );
}
