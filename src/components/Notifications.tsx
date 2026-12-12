import { clearNotes, markAllRead, useNotes } from "../lib/notify";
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

/** The notification center at the bottom of the side panel: newest first, fills the free space. */
export function SideNotes({ onTab }: { onTab: (t: TabId) => void }) {
  const notes = useNotes();
  const unread = notes.filter((n) => !n.read).length;
  return (
    <section aria-label="Notifications" className="side-notes mx-[10px] mt-3 flex min-h-[120px] flex-1 flex-col">
      <div className="side-section flex items-center gap-2 whitespace-nowrap">
        <span className="flex-1">Notifications</span>
        {unread > 0 && <span className="rounded-full bg-brass-3 px-1.5 text-[9px] tracking-normal text-ink">{unread}</span>}
        {unread > 0 && (
          <button type="button" className="normal-case tracking-normal hover:text-bone" onClick={markAllRead} title="Mark all as read">
            Read
          </button>
        )}
        {notes.length > 0 && (
          <button type="button" className="normal-case tracking-normal hover:text-bone" onClick={clearNotes} title="Clear all">
            Clear
          </button>
        )}
      </div>
      <ul className="mt-1 flex min-h-0 flex-1 flex-col gap-[2px] overflow-y-auto text-[11px]">
        {notes.map((n) => (
          <li key={n.id}>
            <button type="button" className={`quick-row w-full text-left ${n.read ? "opacity-60" : ""}`} onClick={() => n.tab && onTab(n.tab)} title={n.text}>
              {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brass-3" />}
              <span className="line-clamp-2 min-w-0 flex-1 text-bone">{n.text}</span>
              <span className="shrink-0 text-[10px] text-steel-3">{ago(n.at)}</span>
            </button>
          </li>
        ))}
        {notes.length === 0 && <li className="px-2 py-1 text-steel-3">Nothing new.</li>}
      </ul>
    </section>
  );
}
