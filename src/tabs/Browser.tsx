import type { BrowserMode, SystemInfo } from "../lib/types";
import { PageHeader, PlayButton } from "../components/Slab";

const MODES: { id: BrowserMode; title: string; body: string }[] = [
  { id: "external", title: "External Firefox", body: "Opens a separate Firefox window with its own profile, so it never touches your normal Firefox. Works everywhere. Recommended." },
  { id: "docked", title: "Docked (experimental)", body: "Keeps Firefox glued over this area. Only possible on Windows or X11, not on Wayland desktops like Bazzite's KDE." },
  { id: "disabled", title: "Disabled", body: "Never starts Firefox. Store links open in your normal default browser." },
];

export function Browser({ sys, mode, onMode }: { sys: SystemInfo; mode: BrowserMode; onMode: (m: BrowserMode) => void }) {
  const wayland = sys.sessionType === "wayland";
  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader>Browser</PageHeader>
      <div className="grid grid-cols-3 gap-[10px]">
        {MODES.map((m) => {
          const blocked = m.id === "docked" && wayland;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              disabled={blocked}
              onClick={() => onMode(m.id)}
              title={blocked ? "Wayland doesn't let one app hold another app's window." : undefined}
              className={`well flex flex-col gap-2 p-3 text-left ${active ? "outline-2 outline-tab" : "hover:outline-2 hover:outline-glow/55"} ${blocked ? "cursor-not-allowed opacity-45" : ""}`}
            >
              <span className={`pixel text-[11px] ${active ? "text-brass-4" : "text-bone"}`}>{m.title}</span>
              <span className="text-[12px] leading-relaxed text-steel-3">{m.body}</span>
              {blocked && <span className="text-[11px] text-danger">Not available on Wayland</span>}
            </button>
          );
        })}
      </div>
      <div className="content-well well flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="max-w-md text-[13px] leading-relaxed text-bone">
          {mode === "disabled"
            ? "The browser is off. Store links will open in your default browser."
            : "Firefox opens in its own window. The launch button gets wired up in step 2."}
        </p>
        <PlayButton disabled title="Arrives in step 2">Open Firefox</PlayButton>
      </div>
    </div>
  );
}
