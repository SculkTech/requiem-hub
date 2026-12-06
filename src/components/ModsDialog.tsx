import { useEffect, useMemo, useState } from "react";
import type { Game, ModInfo } from "../lib/types";
import { errorText, modSet, modsList, modsOpenFolder } from "../lib/backend";
import { SmallButton } from "./Slab";

const mb = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * The mods inside one Minecraft pack. Switching a mod off renames it to
 * "name.jar.disabled", the same way CurseForge, Prism and Modrinth do it,
 * so the launcher sees the change too.
 */
export function ModsDialog({ game, onClose, onError }: { game: Game; onClose: () => void; onError: (m: string) => void }) {
  const [mods, setMods] = useState<ModInfo[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    modsList(game.id)
      .then(setMods)
      .catch((e) => onError(errorText(e)));
  }, [game.id, onError]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const shown = useMemo(() => {
    const q = query.toLowerCase();
    return (mods ?? []).filter((m) => m.name.toLowerCase().includes(q) || m.file.toLowerCase().includes(q));
  }, [mods, query]);
  const on = mods?.filter((m) => m.enabled).length ?? 0;
  // r2modman tracks its own mod switches; the hub only shows them.
  const readOnly = game.source === "r2modman";

  const toggle = (m: ModInfo) => {
    setBusy(m.file);
    modSet(game.id, m.file, !m.enabled)
      .then(setMods)
      .catch((e) => onError(errorText(e)))
      .finally(() => setBusy(null));
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/70" onClick={onClose}>
      <div className="pop-in flex h-[78vh] border-2 border-ink bg-panel w-[720px] max-w-[92vw] flex-col gap-3 p-4" style={{ boxShadow: "inset 2px 2px 0 var(--color-bevel-hi), inset -2px -2px 0 var(--color-bevel-lo)" }} role="dialog" aria-label={`Mods in ${game.title}`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <div className="min-w-0">
            <div className="pixel truncate text-[13px] text-brass-4">{game.title}</div>
            <div className="text-[12px] text-steel-3">{mods ? `${on} of ${mods.length} mods on` : "Reading mods…"}</div>
          </div>
          <div className="ml-auto flex gap-[6px]">
            <SmallButton className="w-36" onClick={() => modsOpenFolder(game.id).catch((e) => onError(errorText(e)))}>Open mods folder</SmallButton>
            <SmallButton className="w-20" onClick={onClose}>Close</SmallButton>
          </div>
        </div>
        <input className="field" placeholder="Search mods…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search mods" autoFocus />
        <p className="text-[11px] text-steel-3">
          {readOnly ? "This is the r2modman profile's mod list. Add, update or switch mods in r2modman." : "Close the game before switching mods. Turning a mod off doesn't delete it."}
        </p>
        <ul className="stagger well min-h-0 flex-1 divide-y divide-ink overflow-y-auto">
          {shown.map((m) => (
            <li key={m.file} className={`flex items-center gap-3 px-3 py-2 ${m.enabled ? "" : "opacity-55"}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] text-bone">{m.name}</div>
                <div className="truncate text-[11px] text-steel-3">
                  {m.file}
                  {m.sizeBytes ? ` · ${mb(m.sizeBytes)}` : ""}
                </div>
              </div>
              {readOnly ? (
                <span className={`pixel w-16 text-center text-[10px] ${m.enabled ? "text-ok" : "text-steel-3"}`}>{m.enabled ? "On" : "Off"}</span>
              ) : (
                <SmallButton className="w-16" selected={m.enabled} disabled={busy === m.file} onClick={() => toggle(m)} title={m.enabled ? "Turn this mod off" : "Turn this mod on"}>
                  {m.enabled ? "On" : "Off"}
                </SmallButton>
              )}
            </li>
          ))}
          {mods && shown.length === 0 && <li className="p-4 text-[12px] text-steel-3">{mods.length ? "No mods match." : readOnly ? "This profile has no mods yet." : "This pack has no mods folder yet. Start it once first."}</li>}
        </ul>
      </div>
    </div>
  );
}
