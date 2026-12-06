import { useEffect, useState } from "react";
import { packUpdate } from "../../lib/backend";

/** "Update available" note for a Modrinth App pack (checked on Modrinth when you open it). */
export function PackUpdate({ gameId }: { gameId: string }) {
  const [u, setU] = useState<[string, string] | null>(null);
  useEffect(() => {
    let live = true;
    setU(null);
    packUpdate(gameId).then((r) => live && setU(r));
    return () => {
      live = false;
    };
  }, [gameId]);
  if (!u) return null;
  return (
    <div className="rounded-[6px] border border-[var(--color-brass-3)] bg-[color-mix(in_srgb,var(--color-brass-3)_12%,transparent)] px-3 py-2 text-[12px] text-brass-4">
      Pack update: {u[0]} → {u[1]}. Update it in the Modrinth App.
    </div>
  );
}
