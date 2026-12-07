import { useEffect, useState } from "react";
import type { Game } from "../../lib/types";
import { errorText, modProfileDelete, modProfileList, modProfileSave, modProfileSwitch } from "../../lib/backend";
import { useUserData } from "../../lib/userdata";
import { SmallButton } from "../Slab";

const BAD = /[/\\:*?"<>|]/;

/**
 * Named mod profiles ("Co-op", "Vanilla+"): save the current mods and configs under a
 * name and switch between them. Switching saves the current setup as a dated copy
 * under "Last working mod setup" first, so it can always be undone.
 */
export function ProfileBox({ game, onError }: { game: Game; onError: (m: string) => void }) {
  const [names, setNames] = useState<string[] | null>(null);
  const [active, setActive] = useUserData<Record<string, string>>("modProfileActive", {});
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<{ what: "switch" | "delete" | "replace"; name: string } | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    let live = true;
    setNames(null);
    setConfirm(null);
    setNote("");
    modProfileList(game.id)
      .then((n) => live && setNames(n))
      .catch(() => live && setNames([]));
    return () => {
      live = false;
    };
  }, [game.id]);
  const current = active[game.id];
  const markActive = (n: string | undefined) => {
    const next = { ...active };
    if (n) next[game.id] = n;
    else delete next[game.id];
    setActive(next);
  };
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setConfirm(null);
    try {
      await f();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = (n: string) =>
    run(async () => {
      setNames(await modProfileSave(game.id, n));
      markActive(n);
      setName("");
      setNote(`Saved the current mods as "${n}".`);
    });
  const trimmed = name.trim();
  const nameOk = trimmed.length > 0 && trimmed.length <= 60 && !BAD.test(trimmed) && !trimmed.startsWith(".");
  return (
    <div className="flex flex-col gap-1">
      <div className="side-label">Mod profiles</div>
      <form
        className="flex flex-wrap items-center gap-[8px]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nameOk || busy) return;
          if (names?.includes(trimmed)) setConfirm({ what: "replace", name: trimmed });
          else save(trimmed);
        }}
      >
        <input className="field h-8 w-48 px-2 text-[12px]" placeholder="Profile name, e.g. Co-op" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <SmallButton className="px-4" disabled={busy || !nameOk} title="Save the mods and configs as they are now under this name">
          {busy ? "Working…" : "Save as profile"}
        </SmallButton>
      </form>
      {trimmed && !nameOk && <div className="text-[11px] text-brass-4">Names can't use / \ : * ? " &lt; &gt; |</div>}
      {note && <div className="text-[11px] text-ok">{note}</div>}
      {confirm?.what === "replace" && (
        <div className="flex items-center gap-2 text-[11px] text-brass-4">
          "{confirm.name}" exists. Replace it with the current mods?
          <SmallButton className="px-3" onClick={() => save(confirm.name)}>
            Replace
          </SmallButton>
          <SmallButton className="px-3" onClick={() => setConfirm(null)}>
            No
          </SmallButton>
        </div>
      )}
      {names && names.length > 0 && (
        <ul className="well divide-y divide-ink">
          {names.map((n) => (
            <li key={n} className="flex items-center gap-2 px-3 py-1">
              <span className="flex-1 truncate text-[12px] text-bone">
                {n}
                {n === current && <span className="ml-2 text-[11px] text-ok">in use</span>}
              </span>
              {confirm?.name === n && confirm.what !== "replace" ? (
                <>
                  <span className="text-[11px] text-brass-4">{confirm.what === "switch" ? "Swap the current mods for this profile?" : "Delete this profile?"}</span>
                  <SmallButton
                    className="px-3"
                    disabled={busy}
                    onClick={() =>
                      confirm.what === "switch"
                        ? run(async () => {
                            await modProfileSwitch(game.id, n);
                            markActive(n);
                            setNote(`Switched to "${n}". The setup before was saved under Last working mod setup.`);
                          })
                        : run(async () => {
                            setNames(await modProfileDelete(game.id, n));
                            if (current === n) markActive(undefined);
                            setNote(`Deleted "${n}". Your current mods weren't changed.`);
                          })
                    }
                  >
                    Yes
                  </SmallButton>
                  <SmallButton className="px-3" onClick={() => setConfirm(null)}>
                    No
                  </SmallButton>
                </>
              ) : (
                <>
                  <SmallButton className="px-3" disabled={busy} onClick={() => setConfirm({ what: "switch", name: n })} title="Close the game and mod manager first">
                    Use
                  </SmallButton>
                  <SmallButton className="px-3" disabled={busy} onClick={() => setConfirm({ what: "delete", name: n })} title="Delete the saved profile (your current mods stay)">
                    Delete
                  </SmallButton>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
