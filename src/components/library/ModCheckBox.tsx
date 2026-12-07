import { useEffect, useState } from "react";
import { errorText, modCheck, type ModCheck } from "../../lib/backend";
import { SmallButton } from "../Slab";

/**
 * "Check mods" for a Minecraft pack: looks every mod file up on Modrinth (read-only) and
 * lists newer versions for this Minecraft version and loader, required mods that are
 * missing, and mods that say they don't work together. Fixing stays in your launcher.
 */
export function ModCheckBox({ gameId, app }: { gameId: string; app: string }) {
  const [c, setC] = useState<ModCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setC(null);
    setError("");
  }, [gameId]);
  const run = () => {
    setBusy(true);
    setError("");
    modCheck(gameId)
      .then(setC)
      .catch((e) => setError(errorText(e)))
      .finally(() => setBusy(false));
  };
  const clean = c && !c.updates.length && !c.missing.length && !c.clashes.length;
  return (
    <div className="flex flex-col gap-1">
      <div className="side-label">Mod check</div>
      <div className="flex flex-wrap items-center gap-[8px]">
        <SmallButton className="px-4" disabled={busy} onClick={run} title="Look up every mod on Modrinth">
          {busy ? "Checking…" : c ? "Check again" : "Check mods"}
        </SmallButton>
        <span className="text-[11px] text-steel-3">{c ? `Modrinth knows ${c.known} of ${c.total} mods.` : "Updates, missing mods and clashes, from Modrinth."}</span>
      </div>
      {error && <div className="text-[11px] text-brass-4">{error}</div>}
      {clean && <div className="text-[11px] text-ok">All good: nothing missing, no clashes, no updates.</div>}
      {c && c.missing.length > 0 && (
        <ul className="well divide-y divide-ink" aria-label="Missing mods">
          {c.missing.map(([need, by]) => (
            <li key={need + by} className="px-3 py-1 text-[12px] text-bone">
              <span className="text-brass-4">Missing:</span> {need} <span className="text-steel-3">(needed by {by})</span>
            </li>
          ))}
        </ul>
      )}
      {c && c.clashes.length > 0 && (
        <ul className="well divide-y divide-ink" aria-label="Clashing mods">
          {c.clashes.map(([a, b]) => (
            <li key={a + b} className="px-3 py-1 text-[12px] text-bone">
              <span className="text-brass-4">Clash:</span> {a} and {b} say they don&apos;t work together
            </li>
          ))}
        </ul>
      )}
      {c && c.updates.length > 0 && (
        <>
          <ul className="well divide-y divide-ink" aria-label="Mod updates">
            {c.updates.map((u) => (
              <li key={u.file} className="flex gap-2 px-3 py-1 text-[12px]">
                <span className="flex-1 truncate text-bone">{u.name}</span>
                <span className="text-steel-3">
                  {u.installed} → <span className="text-ok">{u.latest}</span>
                </span>
              </li>
            ))}
          </ul>
          <span className="text-[11px] text-steel-3">Update them in {app}. Modpacks often pin versions on purpose, so updating one mod can break a pack.</span>
        </>
      )}
    </div>
  );
}
