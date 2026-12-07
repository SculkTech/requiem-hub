import { useEffect, useState, type ComponentType } from "react";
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
import { SPLASHES } from "../lib/mock";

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
  onLayout: (order: string[], hidden: string[]) => void;
  version: string;
  platform: string;
}) {
  const [splash, setSplash] = useState(() => Math.floor(Math.random() * SPLASHES.length));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    const id = window.setInterval(() => setSplash((s) => (s + 1) % SPLASHES.length), 20_000);
    return () => window.clearInterval(id);
  }, []);

  // A button that is new since you arranged them goes right after the one it follows by default.
  const order = props.order.filter((id, i, a) => NAV_DEFAULT.includes(id) && a.indexOf(id) === i);
  NAV_DEFAULT.forEach((id, i) => {
    if (!order.includes(id)) order.splice(i === 0 ? 0 : order.indexOf(NAV_DEFAULT[i - 1]) + 1, 0, id);
  });
  const items = order.map((id) => NAV_ITEMS.find((n) => n.id === id)).filter((n): n is (typeof NAV_ITEMS)[number] => !!n);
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

  const bg = { background: "color-mix(in srgb, var(--color-panel) 96%, transparent)" };

  // Folded: a slim rail of icons, so the screen gets the room.
  if (props.collapsed) {
    return (
      <aside
        className="screen-in relative z-10 flex h-full w-[56px] shrink-0 flex-col items-center gap-[4px] border-r-2 border-ink py-[10px]"
        style={bg}
        aria-label="Main (folded)"
      >
        <button type="button" className="nav-icon" onClick={props.onCollapse} title="Unfold the side panel">
          <PanelLeftOpen size={18} />
        </button>
        <div className="pixel my-2 text-[18px] leading-none text-brass-4" style={{ textShadow: "2px 2px 0 var(--color-brass-0)" }} aria-hidden="true">
          R
        </div>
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
    <aside className="panel-slide relative z-10 flex h-full w-[232px] shrink-0 flex-col border-r-2 border-ink" style={bg}>
      <div className="flex items-center gap-2 px-[12px] pt-[12px]">
        <div className="pixel text-[18px] leading-none text-brass-4" style={{ textShadow: "2px 2px 0 var(--color-brass-0)" }}>
          Requiem
        </div>
        <div className="pixel text-[10px] tracking-[0.3em] text-bone">Hub</div>
        <button type="button" className="nav-icon ml-auto" onClick={props.onCollapse} title="Fold the side panel away">
          <PanelLeftClose size={18} />
        </button>
      </div>
      <div className="splash pixel mt-1 truncate px-3 text-[10px] text-splash" title={SPLASHES[splash]}>
        {SPLASHES[splash]}
      </div>

      <nav aria-label="Main" className="mt-4 flex flex-col gap-[3px] px-[8px]">
        {shown.map((n, i) => {
          const I = iconOf(n);
          const off = props.hidden.includes(n.id);
          const first = i === 0;
          const last = i === shown.length - 1;
          // A thin line between the screens and the actions, when they're in the default groups.
          const gap = !editing && n.id === "settings" && i > 0 ? <div className="divider my-2" /> : null;
          return (
            <div key={n.id}>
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
                  <I size={18} strokeWidth={1.75} />
                  <span className="truncate">{n.label}</span>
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

      <div className="mt-auto px-[10px] pb-3">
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
        <div className="divider mb-2" />
        <div className="pixel text-[10px] text-steel-3">Requiem Hub {props.version}</div>
        <div className="pixel text-[10px] text-steel-2">{props.platform}</div>
      </div>
    </aside>
  );
}
