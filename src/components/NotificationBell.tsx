import { useState } from "react";
import { Bell } from "lucide-react";
import { clearNotes, markAllRead, useNotes } from "../lib/notify";
import type { TabId } from "../lib/types";

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60_000);
  return m < 1 ? "now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(ms).toLocaleDateString();
};

/** The bell in the status bar: unread count, and the list when opened. */
export function NotificationBell({ onTab }: { onTab?: (t: TabId) => void }) {
  const notes = useNotes();
  const [open, setOpen] = useState(false);
  const unread = notes.filter((n) => !n.read).length;
  const toggle = () => {
    if (open) markAllRead();
    setOpen(!open);
  };
  return (
    <div className="relative ml-auto">
      <button type="button" className={`flex items-center gap-1 ${unread ? "text-brass-4" : ""}`} onClick={toggle} aria-label={`Notifications, ${unread} new`} aria-expanded={open}>
        <Bell size={11} />
        {unread > 0 && <span>{unread}</span>}
      </button>
      {open && <div className="fixed inset-0 z-40" onClick={toggle} aria-hidden />}
      {open && (
        <div className="pop-in terminal solid absolute bottom-6 right-0 z-50 flex w-[340px] flex-col gap-1 p-2 font-sans text-[12px]" role="dialog" aria-label="Notifications">
          <div className="flex items-center justify-between px-1">
            <span className="side-label">Notifications</span>
            {notes.length > 0 && (
              <button type="button" className="text-[11px] text-steel-3 hover:text-bone" onClick={clearNotes}>
                Clear all
              </button>
            )}
          </div>
          <ul className="flex max-h-80 flex-col gap-[2px] overflow-y-auto">
            {notes.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={`quick-row w-full text-left ${n.read ? "opacity-70" : ""}`}
                  onClick={() => {
                    if (n.tab && onTab) onTab(n.tab);
                    markAllRead();
                    setOpen(false);
                  }}
                >
                  {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brass-3" />}
                  <span className="min-w-0 flex-1 text-bone">{n.text}</span>
                  <span className="shrink-0 text-[10px] text-steel-3">{ago(n.at)}</span>
                </button>
              </li>
            ))}
            {notes.length === 0 && <li className="p-2 text-steel-3">Nothing new. Price alerts, mod and pack updates, hub updates and friends who start a game show up here.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
