import { useState } from "react";
import { errorText, steamCollections, type SteamCollection } from "../../lib/backend";
import { SMART_DEFAULT, type Collection } from "../../lib/userdata";
import { SmallButton } from "../Slab";

/** Hub collection id for a Steam collection, so importing again updates it instead of making a copy. */
const hubId = (c: SteamCollection) => `steam-${c.id.replace(/[^a-z0-9-]/gi, "_")}`;

/**
 * Copy Steam's own collections into the hub, one way. Steam's files are only read:
 * changes made here stay in the hub, and Steam's collections stay as they are.
 */
export function SteamImport({ collections, onCollections }: { collections: Collection[]; onCollections: (c: Collection[]) => void }) {
  const [list, setList] = useState<SteamCollection[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const open = () => {
    setError("");
    setNote("");
    steamCollections()
      .then((l) => {
        setList(l);
        setPick(new Set(l.map((c) => c.id)));
      })
      .catch((e) => setError(errorText(e)));
  };
  const run = () => {
    if (!list) return;
    const chosen = list.filter((c) => pick.has(c.id));
    const next = [...collections];
    let fresh = 0;
    for (const c of chosen) {
      const games = c.apps.map((a) => `steam:${a}`);
      const at = next.findIndex((x) => x.id === hubId(c));
      // Steam keeps no game list for a dynamic collection, only its filters, so it comes in as a smart collection of Steam games.
      const rule = c.dynamic ? { ...SMART_DEFAULT, source: "steam" } : undefined;
      if (at >= 0) next[at] = rule ? { ...next[at], rule: next[at].rule ?? rule } : { ...next[at], games: [...new Set([...next[at].games, ...games])] };
      else {
        next.push({ id: hubId(c), name: c.name.slice(0, 48), games, ...(rule && { rule }) });
        fresh++;
      }
    }
    onCollections(next);
    setList(null);
    setNote(`Imported ${chosen.length} collection${chosen.length === 1 ? "" : "s"} (${fresh} new). Steam's own collections weren't changed.`);
  };
  return (
    <>
      <SmallButton className="ml-auto shrink-0 whitespace-nowrap px-3" onClick={open} title="Copy your Steam collections into the hub (Steam isn't changed)">
        Import from Steam
      </SmallButton>
      {note && <span className="text-[11px] text-ok">{note}</span>}
      {error && <span className="text-[11px] text-brass-4">{error}</span>}
      {list && (
        <div className="modal-back" role="dialog" aria-label="Import Steam collections" onClick={() => setList(null)}>
          <div className="terminal solid flex max-h-[70vh] w-[440px] flex-col gap-3 p-4" onClick={(e) => e.stopPropagation()}>
            <div className="side-label">Import Steam collections</div>
            <p className="text-[12px] text-steel-3">
              Copies them into the hub once. Importing again adds new games to the same collections. Steam&apos;s own collections are never changed.
            </p>
            {list.length === 0 && <p className="text-[12px] text-bone">You don&apos;t have any Steam collections yet.</p>}
            <ul className="well min-h-0 divide-y divide-ink overflow-y-auto">
              {list.map((c) => (
                <li key={c.id} className="px-3 py-1">
                  <label
                    className="flex items-center gap-2 text-[12px] text-bone"
                    title={
                      c.dynamic ? "Steam saves only the filters of a dynamic collection, so it comes in as a smart collection of your Steam games. Set its rule after." : undefined
                    }
                  >
                    <input
                      type="checkbox"
                      checked={pick.has(c.id)}
                      onChange={(e) => {
                        const s = new Set(pick);
                        if (e.target.checked) s.add(c.id);
                        else s.delete(c.id);
                        setPick(s);
                      }}
                    />
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className="text-[11px] text-steel-3">
                      {c.dynamic ? "dynamic, comes in smart" : `${c.apps.length} games`}
                      {collections.some((x) => x.id === hubId(c)) && " · imported before"}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <SmallButton className="px-3" onClick={() => setList(null)}>
                Cancel
              </SmallButton>
              <SmallButton className="px-4" disabled={pick.size === 0} onClick={run}>
                Import
              </SmallButton>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
