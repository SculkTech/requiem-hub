import { linuxReady, TIER_NAME, useProtonTiers } from "../../lib/protondb";

/** Small "Linux ready" mark from the game's ProtonDB rating. `tile` = the corner of a cover. */
export function LinuxBadge({ appId, tile }: { appId: string; tile?: boolean }) {
  const tier = useProtonTiers(appId ? [appId] : []).get(appId);
  if (!tier) return null;
  const ready = linuxReady(tier);
  if (tile && !ready) return null;
  const text = tier === "native" ? "Runs natively on Linux" : `ProtonDB: ${TIER_NAME[tier]}${ready ? " (Linux ready)" : ""}`;
  return (
    <span className={`linux-badge tier-${tier} ${tile ? "on-tile" : ""}`} title={text}>
      {tile ? "Linux" : ready ? `Linux ready · ${TIER_NAME[tier]}` : `Linux: ${TIER_NAME[tier]}`}
    </span>
  );
}
