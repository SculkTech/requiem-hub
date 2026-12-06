import { useEffect, useState } from "react";
import type { BrowserMode, BrowserStatus, SystemInfo } from "../lib/types";
import { browserOpen, browserStatus, errorText } from "../lib/backend";
import { PageHeader, PlayButton } from "../components/Slab";

const MODES: { id: BrowserMode; title: string; body: string }[] = [
  { id: "external", title: "External Firefox", body: "Opens a separate Firefox window with its own profile, so it never touches your normal Firefox. Works everywhere. Recommended." },
  { id: "docked", title: "Docked (experimental)", body: "Keeps Firefox glued over this area. Only possible on Windows or X11, not on Wayland desktops like Bazzite's KDE. Not built yet." },
  { id: "disabled", title: "Disabled", body: "Never starts Firefox. Store links open in your normal default browser." },
];

export function Browser({ sys, mode, onMode, onError }: { sys: SystemInfo; mode: BrowserMode; onMode: (m: BrowserMode) => void; onError: (m: string) => void }) {
  const wayland = sys.sessionType === "wayland";
  const [status, setStatus] = useState<BrowserStatus | null>(null);
  const [url, setUrl] = useState("https://store.steampowered.com/");
  const refresh = () => browserStatus().then(setStatus).catch(() => {});
  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 4000);
    return () => window.clearInterval(id);
  }, []);

  const open = () =>
    browserOpen(url.trim() || undefined)
      .then(() => window.setTimeout(refresh, 1500))
      .catch((e) => onError(errorText(e)));

  const ff = status?.firefox;
  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader>Browser</PageHeader>
      <div className="grid grid-cols-3 gap-[10px]">
        {MODES.map((m) => {
          const blocked = m.id === "docked" && (wayland || ff?.flavor === "flatpak" || ff?.flavor === "snap");
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              disabled={blocked}
              onClick={() => onMode(m.id)}
              title={blocked ? "Not possible with this desktop or this kind of Firefox install." : undefined}
              className={`well flex flex-col gap-2 p-3 text-left ${active ? "outline-2 outline-tab" : "hover:outline-2 hover:outline-glow/55"} ${blocked ? "cursor-not-allowed opacity-45" : ""}`}
            >
              <span className={`pixel text-[11px] ${active ? "text-brass-4" : "text-bone"}`}>{m.title}</span>
              <span className="text-[12px] leading-relaxed text-steel-3">{m.body}</span>
              {blocked && <span className="text-[11px] text-danger">Not available here</span>}
            </button>
          );
        })}
      </div>
      <div className="content-well well flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-left text-[12px]">
          <dt className="text-steel-3">Firefox</dt>
          <dd>{ff ? (ff.found ? `${ff.flavor} · ${ff.path}` : "Not installed") : "…"}</dd>
          <dt className="text-steel-3">Hub window</dt>
          <dd>{status?.running ? <span className="text-ok">Open</span> : "Closed"}</dd>
          <dt className="text-steel-3">Profile folder</dt>
          <dd className="max-w-[420px] truncate font-mono text-[11px]" title={status?.profileDir ?? ""}>{status?.profileDir ?? "-"}</dd>
        </dl>
        <input className="field w-[460px]" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Address to open" onKeyDown={(e) => e.key === "Enter" && open()} />
        <PlayButton onClick={open} disabled={mode !== "disabled" && ff !== undefined && !ff.found} title={ff && !ff.found ? "Install Firefox first" : undefined}>
          {mode === "disabled" ? "Open link" : "Open Firefox"}
        </PlayButton>
        {mode === "docked" && <p className="text-[12px] text-steel-3">Docked isn't built yet, so this opens Firefox as a normal window for now.</p>}
      </div>
    </div>
  );
}
