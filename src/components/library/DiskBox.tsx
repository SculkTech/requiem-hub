import { useEffect, useState } from "react";
import type { Game } from "../../lib/types";
import { gameDisk, snapshotsPurge, type DiskUse } from "../../lib/backend";
import { useUserData } from "../../lib/userdata";
import { SmallButton } from "../Slab";

export type Sessions = Record<string, { count: number; secs: number; last: number }>;
const gb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);

/** Disk used by the game and its mod snapshots, plus the play sessions the hub followed. */
export function DiskBox({ game }: { game: Game }) {
  const [disk, setDisk] = useState<DiskUse | null>(null);
  const [sessions] = useUserData<Sessions>("sessions", {});
  const s = sessions[game.id];
  const load = () => gameDisk(game.id).then(setDisk).catch(() => setDisk(null));
  useEffect(() => {
    setDisk(null);
  }, [game.id]);
  const total = disk ? disk.game + disk.snapshots : 0;
  return (
    <section className="flex flex-col gap-2 text-[12px]" aria-label="Disk use">
      <div className="flex items-center justify-between">
        <span className="side-label">Disk use</span>
        {!disk && (
          <button type="button" className="text-[11px] text-steel-3 hover:text-bone" onClick={load}>
            Measure
          </button>
        )}
      </div>
      {disk && total > 0 && (
        <>
          <div className="flex h-2 overflow-hidden bg-well" title={`Game ${gb(disk.game)} · snapshots ${gb(disk.snapshots)}`}>
            <div className="bg-brass-3" style={{ width: `${(disk.game / total) * 100}%` }} />
            <div className="bg-tab" style={{ width: `${(disk.snapshots / total) * 100}%` }} />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-steel-3">
            <span>
              <span className="text-brass-4">■</span> Game {gb(disk.game)}
            </span>
            <span>
              <span className="text-tab">■</span> Mod snapshots {gb(disk.snapshots)} ({disk.snapshotCount})
            </span>
            {disk.snapshotCount > 1 && (
              <SmallButton className="ml-auto" onClick={() => snapshotsPurge(game.id).then(load)} title="Delete every snapshot except the newest">
                Purge old snapshots
              </SmallButton>
            )}
          </div>
        </>
      )}
      {s && (
        <p className="text-steel-3">
          Started from the hub {s.count} {s.count === 1 ? "time" : "times"}, {(s.secs / 3600).toFixed(1)} h in all.
        </p>
      )}
    </section>
  );
}
