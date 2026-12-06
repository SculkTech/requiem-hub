import { useEffect, useState } from "react";
import type { TabId } from "../lib/types";
import { SPLASHES } from "../lib/mock";
import { RowButton, SmallButton } from "./Slab";

const NAV: { id: TabId; label: string }[] = [
  { id: "library", label: "Library" },
  { id: "market", label: "Market" },
  { id: "tools", label: "Mods & Tools" },
  { id: "browser", label: "Browser" },
  { id: "community", label: "Community" },
];

export function SidePanel(props: {
  tab: TabId;
  onTab: (t: TabId) => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onPopOut: () => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  version: string;
  platform: string;
}) {
  const [splash, setSplash] = useState(() => Math.floor(Math.random() * SPLASHES.length));
  useEffect(() => {
    const id = window.setInterval(() => setSplash((s) => (s + 1) % SPLASHES.length), 20_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <aside className="panel-slide relative z-10 flex h-full w-[240px] shrink-0 flex-col border-r-2 border-ink" style={{ background: "color-mix(in srgb, var(--color-panel) 96%, transparent)" }}>
      {/* Logo in a sunken well */}
      <div className="well mx-[10px] mt-[16px] flex flex-col items-center px-3 py-3">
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
