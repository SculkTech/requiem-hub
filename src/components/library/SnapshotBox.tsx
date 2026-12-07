import { useEffect, useState } from "react";
import type { Game } from "../../lib/types";
import { errorText, modSnapshotList, modSnapshotRestore, modSnapshotTake } from "../../lib/backend";
import { SmallButton } from "../Slab";

/** "2026-12-07_20-14-03" -> "7 Dec 2026, 20:14". */
function when(name: string) {
  const m = /^(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)/.exec(name);
  if (!m) return name;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  return d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/**
 * "Last working mod setup": save a copy of a mod profile (r2modman) or modpack's mods and
 * configs (CurseForge) while it works, and put it back if an update breaks it.
 * Worlds and saves are never touched. A restore saves the current setup first.
 */
export function SnapshotBox({ game, onError }: { game: Game; onError: (m: string) => void }) {
  const [snaps, setSnaps] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    let live = true;
    setSnaps(null);
    setConfirm(null);
    setNote("");
    modSnapshotList(game.id)
      .then((s) => live && setSnaps(s))
      .catch(() => live && setSnaps([]));
    return () => {
      live = false;
    };
  }, [game.id]);
  const act = (p: Promise<string[]>, done: string) => {
    setBusy(true);
    setConfirm(null);
    p.then((s) => {
      setSnaps(s);
      setNote(done);
    })
      .catch((e) => onError(errorText(e)))
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="side-label">Last working mod setup</div>
      <div className="flex flex-wrap items-center gap-[8px]">
        <SmallButton
          className="px-4"
          disabled={busy}
          onClick={() => act(modSnapshotTake(game.id), "Saved. This setup can be put back any time.")}
          title="Save a copy of the mods and configs as they are now"
        >
          {busy ? "Working…" : "Save this setup"}
        </SmallButton>
        <span className="text-[11px] text-steel-3">Keeps the last 5. Saves and worlds aren't touched.</span>
      </div>
      {note && <div className="text-[11px] text-ok">{note}</div>}
      {snaps && snaps.length > 0 && (
        <ul className="well divide-y divide-ink">
          {snaps.map((s, i) => (
            <li key={s} className="flex items-center gap-2 px-3 py-1">
              <span className="flex-1 text-[12px] text-bone">
                {when(s)}
                {i === 0 && <span className="ml-2 text-[11px] text-steel-3">newest</span>}
              </span>
              {confirm === s ? (
                <>
                  <span className="text-[11px] text-brass-4">Replace the current mods with this?</span>
                  <SmallButton
                    className="px-3"
                    disabled={busy}
                    onClick={() => act(modSnapshotRestore(game.id, s), `Put back the setup from ${when(s)}. The one before was saved too.`)}
                  >
                    Yes, restore
                  </SmallButton>
                  <SmallButton className="px-3" onClick={() => setConfirm(null)}>
                    No
                  </SmallButton>
                </>
              ) : (
                <SmallButton className="px-3" disabled={busy} onClick={() => setConfirm(s)} title="Close the game and mod manager first">
                  Restore
                </SmallButton>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
