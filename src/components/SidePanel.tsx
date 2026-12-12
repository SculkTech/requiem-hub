import { useState, type ComponentType } from "react";
import { SideNotes } from "./Notifications";
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Gamepad2,
  Globe,
  Maximize,
  MessageSquare,
  Minimize,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Puzzle,
  RotateCcw,
  Settings,
  Store,
  Tv,
  Users,
  Wrench,
  BarChart3,
  Images,
} from "lucide-react";
import type { TabId } from "../lib/types";
import { useMusic } from "../lib/music";
import { useLookArt } from "../lib/lookArt";

/** The hub's mark: a brass gear with the teal eye in the middle (the Donut Shop theme swaps in a frosted donut, by CSS). */
function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="side-mark">
      <g className="mark-gear">
        <g fill="var(--color-brass-3)">
          {Array.from({ length: 8 }, (_, i) => (
            <rect key={i} x="14" y="1.5" width="4" height="6" rx="1" transform={`rotate(${i * 45} 16 16)`} />
          ))}
        </g>
        <circle cx="16" cy="16" r="10.5" fill="var(--color-brass-2)" stroke="var(--color-brass-4)" strokeWidth="1.2" />
        <circle cx="16" cy="16" r="6.6" fill="#0f2b2c" />
        <circle cx="16" cy="16" r="5.2" fill="var(--color-eye-teal, #3fc7b8)" opacity="0.9" />
        <rect x="15" y="11.5" width="2" height="9" rx="1" fill="#0b1416" />
      </g>
      <g className="mark-seal" fill="none" stroke="var(--c-text)" strokeWidth="1.3">
        <circle cx="16" cy="16" r="13.5" />
        <circle cx="16" cy="16" r="10.5" strokeOpacity="0.5" />
        <path d="M16 5.5L25.1 21.25H6.9Z" />
        <path d="M16 1v4M16 27v4M1 16h4M27 16h4" strokeOpacity="0.7" />
        <circle cx="16" cy="16" r="3.4" fill="var(--c-accent)" stroke="none" />
        <circle cx="16" cy="16" r="1.2" fill="var(--c-bg)" stroke="none" />
      </g>
      <g className="mark-donut">
        <circle cx="16" cy="16" r="14" fill="#e9a35c" />
        <path
          d="M16 3.5c2.2 0 3 1.4 4.6 1.9s3.2-.2 4.5 1.3.6 3 1.3 4.6 2.1 2.2 2.1 4.7-1.6 3-2 4.6.3 3.3-1.2 4.6-3.1.6-4.7 1.3-2.4 2-4.6 2-3-1.5-4.6-2-3.3.3-4.6-1.2-.6-3.1-1.3-4.7S3.5 18.2 3.5 16s1.5-3 2-4.6-.3-3.3 1.2-4.6 3.1-.6 4.7-1.3S13.8 3.5 16 3.5z"
          fill="#ff4f9a"
        />
        <circle cx="16" cy="16" r="4.6" fill="var(--color-ink, #2a0f1c)" stroke="#fff3e6" strokeWidth="1.4" />
        <g strokeLinecap="round" strokeWidth="1.6">
          <path d="M9 10.5l2 .8" stroke="#fff3e6" />
          <path d="M20.5 8.5l1.2 1.6" stroke="#c9f0ff" />
          <path d="M23.4 17.2l-.4 2" stroke="#fff3e6" />
          <path d="M8.6 19.4l1.9-.6" stroke="#ffd166" />
          <path d="M15.4 24.2l1.8.8" stroke="#c9f0ff" />
          <path d="M14.2 7.6l1.8-.4" stroke="#ffd166" />
        </g>
      </g>
    </svg>
  );
}

/** Three little bars that bounce while the hub's music player is playing. */
function Playing() {
  return (
    <span className="eq" aria-label="Music playing">
      <i />
      <i />
      <i />
    </span>
  );
}

type Icon = ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

/** Every side panel button. Screens switch tabs; the rest are actions. */
export const NAV_ITEMS: { id: string; label: string; icon: Icon; tab?: TabId; hint?: string }[] = [
  { id: "library", label: "Library", icon: Gamepad2, tab: "library" },
  { id: "market", label: "Market", icon: Store, tab: "market" },
  { id: "mods", label: "Mods", icon: Puzzle, tab: "mods" },
  { id: "tools", label: "Tools", icon: Wrench, tab: "tools" },
  { id: "music", label: "Music", icon: Music, tab: "music" },
  { id: "stats", label: "Stats", icon: BarChart3, tab: "stats" },
  { id: "gallery", label: "Screenshots", icon: Images, tab: "gallery" },
  { id: "browser", label: "Browser", icon: Globe, tab: "browser" },
  { id: "community", label: "Community", icon: Users, tab: "community" },
  { id: "settings", label: "Settings", icon: Settings, tab: "settings" },
  { id: "discord", label: "Discord", icon: MessageSquare, hint: "Show or hide the Discord panel" },
  { id: "pop", label: "Pop out", icon: ExternalLink, hint: "Open this screen in its own window (for a second monitor)" },
  { id: "full", label: "Fullscreen", icon: Maximize, hint: "Fullscreen (F11)" },
  { id: "couch", label: "Couch mode", icon: Tv, hint: "Big-screen mode for a controller (Ctrl+B, or Start on a controller)" },
];
export const NAV_DEFAULT = NAV_ITEMS.map((n) => n.id);

export function SidePanel(props: {
  tab: TabId;
  onTab: (t: TabId) => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onPopOut: () => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  onCouch: () => void;
  collapsed: boolean;
  onCollapse: () => void;
  order: string[];
  hidden: string[];
  /** Features switched off in Settings: not shown at all, not even while arranging. */
  off: string[];
  onLayout: (order: string[], hidden: string[]) => void;
  version: string;
  platform: string;
  /** Appearance → side menu title and subtitle (empty = Requiem / Game hub). */
  title?: string;
  subtitle?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const logo = useLookArt("logo");
  const playing = useMusic().playing;

  // A button that is new since you arranged them goes right after the one it follows by default.
  const order = props.order.filter((id, i, a) => NAV_DEFAULT.includes(id) && a.indexOf(id) === i);
  NAV_DEFAULT.forEach((id, i) => {
    if (!order.includes(id)) order.splice(i === 0 ? 0 : order.indexOf(NAV_DEFAULT[i - 1]) + 1, 0, id);
  });
  const items = order.map((id) => NAV_ITEMS.find((n) => n.id === id)).filter((n): n is (typeof NAV_ITEMS)[number] => !!n && !props.off.includes(n.id));
  const shown = editing ? items : items.filter((n) => !props.hidden.includes(n.id));
  const isOn = (id: string) => {
    const n = NAV_ITEMS.find((x) => x.id === id);
    return n?.tab ? props.tab === n.tab : id === "discord" ? props.drawerOpen : id === "full" && props.fullscreen;
  };
  const press = (id: string) => {
    const n = NAV_ITEMS.find((x) => x.id === id);
    if (n?.tab) props.onTab(n.tab);
    else if (id === "discord") props.onToggleDrawer();
    else if (id === "pop") props.onPopOut();
    else if (id === "full") props.onFullscreen();
    else if (id === "couch") props.onCouch();
  };
  const iconOf = (n: (typeof NAV_ITEMS)[number]) => (n.id === "full" && props.fullscreen ? Minimize : n.icon);
  const move = (id: string, by: number) => {
    const o = [...order];
    const i = o.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    props.onLayout(o, props.hidden);
  };
  const toggleHidden = (id: string) => props.onLayout(order, props.hidden.includes(id) ? props.hidden.filter((h) => h !== id) : [...props.hidden, id]);

  // Folded: a slim rail of icons, so the screen gets the room.
  if (props.collapsed) {
    return (
      <aside className="side-nav screen-in relative z-10 flex h-full w-[60px] shrink-0 flex-col items-center gap-[4px] py-[10px]" aria-label="Main (folded)">
        <button type="button" className="nav-icon" onClick={props.onCollapse} title="Unfold the side panel">
          <PanelLeftOpen size={18} />
        </button>
        <div className="my-2">{logo ? <img src={logo} alt="" className="side-logo h-7 w-7" /> : <Mark size={28} />}</div>
        <nav aria-label="Main" className="flex flex-col items-center gap-[4px]">
          {shown.map((n) => {
            const I = iconOf(n);
            return (
              <button
                key={n.id}
                type="button"
                className={`nav-icon ${isOn(n.id) ? "on" : ""}`}
                aria-current={n.tab && isOn(n.id) ? "page" : undefined}
                aria-label={n.label}
                title={n.hint ?? n.label}
                onClick={() => press(n.id)}
              >
                <I size={20} strokeWidth={1.75} />
              </button>
            );
          })}
        </nav>
      </aside>
    );
  }

  return (
    <aside className="side-nav panel-slide relative z-10 flex h-full w-[236px] shrink-0 flex-col">
      <div className="side-brand flex items-center gap-[10px] px-[14px] pt-[14px] pb-[12px]">
        {logo ? <img src={logo} alt="" className="side-logo h-9 w-9" /> : <Mark />}
        <div className="min-w-0 leading-none">
          <div className="pixel truncate text-[17px] text-brass-4" style={{ textShadow: "2px 2px 0 var(--color-brass-0)" }}>
            {props.title || "Requiem"}
          </div>
          <div className="pixel mt-[5px] truncate text-[9px] tracking-[0.42em] text-steel-3">{props.subtitle || "Game hub"}</div>
        </div>
        <button type="button" className="nav-icon ml-auto" onClick={props.onCollapse} title="Fold the side panel away">
          <PanelLeftClose size={18} />
        </button>
      </div>

      <nav aria-label="Main" className="mt-2 flex min-h-0 shrink flex-col gap-[2px] overflow-y-auto px-[10px]">
        {!editing && <div className="side-section">Menu</div>}
        {shown.map((n, i) => {
          const I = iconOf(n);
          const off = props.hidden.includes(n.id);
          const first = i === 0;
          const last = i === shown.length - 1;
          // A thin line between the screens and the actions, when they're in the default groups.
          const gap = !editing && n.id === "settings" && i > 0 ? <div className="side-section mt-3">App</div> : null;
          return (
            <div
              key={n.id}
              draggable={editing}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", n.id);
                setDragging(n.id);
              }}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => dragging && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragging && dragging !== n.id) {
                  const o = order.filter((id) => id !== dragging);
                  o.splice(o.indexOf(n.id) + (order.indexOf(dragging) < order.indexOf(n.id) ? 1 : 0), 0, dragging);
                  props.onLayout(o, props.hidden);
                }
                setDragging(null);
              }}
              className={editing ? `cursor-grab ${dragging === n.id ? "opacity-50" : ""}` : undefined}
              title={editing ? "Drag to move" : undefined}
            >
              {gap}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className={`nav-row ${isOn(n.id) ? "on" : ""} ${off ? "opacity-40" : ""}`}
                  aria-current={n.tab && isOn(n.id) ? "page" : undefined}
                  title={n.hint}
                  onClick={() => !editing && press(n.id)}
                  disabled={editing}
                >
                  <span className="nav-ico">
                    <I size={17} strokeWidth={1.8} />
                  </span>
                  <span className="truncate">{n.label}</span>
                  {n.id === "music" && playing && <Playing />}
                </button>
                {editing && (
                  <>
                    <button type="button" className="nav-icon sm" onClick={() => move(n.id, -1)} disabled={first} title="Move up" aria-label={`Move ${n.label} up`}>
                      <ChevronUp size={14} />
                    </button>
                    <button type="button" className="nav-icon sm" onClick={() => move(n.id, 1)} disabled={last} title="Move down" aria-label={`Move ${n.label} down`}>
                      <ChevronDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="nav-icon sm"
                      onClick={() => toggleHidden(n.id)}
                      disabled={n.id === "settings"}
                      title={n.id === "settings" ? "Settings always stays, so you can get back here" : off ? "Show this button" : "Hide this button"}
                      aria-label={`${off ? "Show" : "Hide"} ${n.label}`}
                    >
                      {off ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </nav>

      {!editing && <SideNotes onTab={props.onTab} />}

      <div className="mt-auto px-[10px] pb-3 pt-2">
        <div className="mb-2 flex gap-1">
          <button type="button" className={`nav-row flex-1 ${editing ? "on" : ""}`} onClick={() => setEditing(!editing)} title="Move or hide side panel buttons">
            {editing ? <Check size={16} /> : <Pencil size={16} />}
            <span>{editing ? "Done" : "Edit buttons"}</span>
          </button>
          {editing && (
            <button type="button" className="nav-icon" onClick={() => props.onLayout(NAV_DEFAULT, [])} title="Put every button back the way it was">
              <RotateCcw size={16} />
            </button>
          )}
        </div>
        <div className="side-foot">
          <span className="side-ver">v{props.version}</span>
          <span className="pixel min-w-0 truncate text-[9px] text-steel-2">{props.platform}</span>
        </div>
      </div>
    </aside>
  );
}
