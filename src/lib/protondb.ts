// ProtonDB ratings, fetched in small batches in the background and kept for the session
// (the app also keeps them on disk for 7 days).
import { useEffect, useState } from "react";
import { protondbTiers, type ProtonTier } from "./backend";

const tiers = new Map<string, ProtonTier>();
const wanted: string[] = [];
const listeners = new Set<() => void>();
let running = false;

async function pump() {
  if (running) return;
  running = true;
  try {
    while (wanted.length) {
      const batch = wanted.splice(0, 20).filter((id) => !tiers.has(id));
      if (!batch.length) continue;
      try {
        const got = await protondbTiers(batch);
        for (const id of batch) tiers.set(id, got[id] ?? "");
      } catch {
        for (const id of batch) tiers.set(id, "");
      }
      listeners.forEach((l) => l());
    }
  } finally {
    running = false;
  }
}

/** Tiers for these Steam app ids; fills in as answers arrive. */
export function useProtonTiers(appIds: string[]): Map<string, ProtonTier> {
  const [, bump] = useState(0);
  const key = appIds.join(",");
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    const missing = key ? key.split(",").filter((id) => !tiers.has(id) && !wanted.includes(id)) : [];
    if (missing.length) {
      wanted.push(...missing);
      pump();
    }
    return () => {
      listeners.delete(l);
    };
  }, [key]);
  return tiers;
}

/** "Linux ready" means ProtonDB's Platinum or Gold, or a native Linux version. */
export const linuxReady = (t?: ProtonTier) => t === "platinum" || t === "gold" || t === "native";
export const TIER_NAME: Record<string, string> = { platinum: "Platinum", gold: "Gold", silver: "Silver", bronze: "Bronze", borked: "Borked", native: "Native" };
