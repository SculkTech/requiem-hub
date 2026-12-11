import { clearNotes, useNotes } from "../lib/notify";
import type { TabId } from "../lib/types";

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60_000);
  return m < 1 ? "now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(ms).toLocaleDateString();
};

/** Settings → Notifications: price alerts, mod and pack updates, hub updates, friends playing. Opening it marks them read. */
export function NotificationList({ onTab }: { onTab?: (t: TabId) => void }) {
  const notes = useNotes();
  return (
    <div className="flex flex-col gap-1 text-[12px]">
      {notes.length > 0 && (
        <button type="button" className="self-end text-[11px] text-steel-3 hover:text-bone" onClick={clearNotes}>
          Clear all
        </button>
      )}
      <ul className="flex flex-col gap-[2px]">
        {notes.map((n) => (
          <li key={n.id}>
            <button type="button" className={`quick-row w-full text-left ${n.read ? "opacity-70" : ""}`} onClick={() => n.tab && onTab?.(n.tab)}>
              {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brass-3" />}
              <span className="min-w-0 flex-1 text-bone">{n.text}</span>
              <span className="shrink-0 text-[10px] text-steel-3">{ago(n.at)}</span>
            </button>
          </li>
        ))}
        {notes.length === 0 && <li className="p-2 text-steel-3">Nothing new. Price alerts, mod and pack updates, hub updates and friends who start a game show up here.</li>}
      </ul>
    </div>
  );
}

/** Opens Settings → Notifications (and marks everything read once it's shown). */
export function openNotifications(onTab: (t: TabId) => void) {
  sessionStorage.setItem("settings.cat", "notifications");
  onTab("settings");
}
