import { useEffect, useState } from "react";
import type { TabId } from "../lib/types";
import { SPLASHES } from "../lib/mock";
import { RowButton, SmallButton } from "./Slab";

const NAV: { id: TabId; label: string; short: string }[] = [
  { id: "library", label: "Library", short: "LIB" },
  { id: "market", label: "Market", short: "MKT" },
  { id: "tools", label: "Mods & Tools", short: "MOD" },
  { id: "browser", label: "Browser", short: "WEB" },
  { id: "community", label: "Community", short: "COM" },
];

export function SidePanel(props: {
  tab: TabId;
  onTab: (t: TabId) => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onPopOut: () => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  collapsed: boolean;
  onCollapse: () => void;
  version: string;
  platform: string;
}) {
  const [splash, setSplash] = useState(() => Math.floor(Math.random() * SPLASHES.length));
  useEffect(() => {
    const id = window.setInterval(() => setSplash((s) => (s + 1) % SPLASHES.length), 20_000);
    return () => window.clearInterval(id);
  }, []);

  const bg = { background: "color-mix(in srgb, var(--color-panel) 96%, transparent)" };

  // Folded: a thin strip of short buttons, so the screen gets the room.
  if (props.collapsed) {
    const mini = (key: string, label: string, title: string, selected: boolean, onClick: () => void) => (
      <SmallButton key={key} className="w-full px-0" selected={selected} onClick={onClick} title={title}>
        {label}
      </SmallButton>
    );
    return (
      <aside className="screen-in relative z-10 flex h-full w-[64px] shrink-0 flex-col items-stretch gap-[6px] border-r-2 border-ink px-[6px] py-[12px]" style={bg} aria-label="Main (folded)">
        {mini("open", "»", "Unfold the side panel", false, props.onCollapse)}
        <div className="pixel my-2 text-center text-[18px] leading-none text-brass-4" style={{ textShadow: "2px 2px 0 var(--color-brass-0)" }}>
          R
        </div>
        <nav aria-label="Main" className="flex flex-col gap-[6px]">
          {NAV.map((n) => mini(n.id, n.short, n.label, props.tab === n.id, () => props.onTab(n.id)))}
          <div className="divider my-1" />
          {mini("settings", "SET", "Settings", props.tab === "settings", () => props.onTab("settings"))}
          {mini("discord", "DSC", "Show or hide Discord", props.drawerOpen, props.onToggleDrawer)}
          {mini("pop", "POP", "Pop this screen out into its own window", false, props.onPopOut)}
          {mini("full", "FS", "Fullscreen (F11)", props.fullscreen, props.onFullscreen)}
        </nav>
      </aside>
    );
  }

  return (
    <aside className="panel-slide relative z-10 flex h-full w-[240px] shrink-0 flex-col border-r-2 border-ink" style={bg}>
      <div className="absolute right-[4px] top-[4px] z-10">
        <SmallButton className="w-8 px-0" onClick={props.onCollapse} title="Fold the side panel away">
          «
        </SmallButton>
      </div>
      {/* Logo in a sunken well */}
      <div className="well mx-[10px] mt-[40px] flex flex-col items-center px-3 py-3">
        <div className="pixel text-[22px] leading-none text-brass-4" style={{ textShadow: "2px 2px 0 var(--color-brass-0)" }}>
          Requiem
        </div>
        <div className="pixel mt-1 text-[11px] tracking-[0.3em] text-bone">Hub</div>
      </div>
      <div className="splash pixel mt-2 truncate px-3 text-center text-[10px] text-splash" title={SPLASHES[splash]}>
        {SPLASHES[splash]}
      </div>

      <nav aria-label="Main" className="mt-6 flex flex-col gap-[6px] pl-[10px] pr-[16px]">
        {NAV.map((n) => (
          <RowButton key={n.id} selected={props.tab === n.id} onClick={() => props.onTab(n.id)}>
            {n.label}
          </RowButton>
        ))}
        <div className="divider my-2" />
        <div className="grid grid-cols-2 gap-[8px]">
          <SmallButton selected={props.tab === "settings"} onClick={() => props.onTab("settings")}>
            Settings
          </SmallButton>
          <SmallButton selected={props.drawerOpen} onClick={props.onToggleDrawer} title="Show or hide the Discord drawer">
            Discord
          </SmallButton>
          <SmallButton onClick={props.onPopOut} title="Open this screen in its own window (for a second monitor)">
            Pop out
          </SmallButton>
          <SmallButton selected={props.fullscreen} onClick={props.onFullscreen} title="Fullscreen (F11)">
            Fullscreen
          </SmallButton>
        </div>
      </nav>

      <div className="mt-auto px-[10px] pb-3">
        <div className="divider mb-2" />
        <div className="pixel text-[10px] text-steel-3">Requiem Hub {props.version}</div>
        <div className="pixel text-[10px] text-steel-2">{props.platform}</div>
      </div>
    </aside>
  );
}
