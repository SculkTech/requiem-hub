import { useEffect } from "react";
import { marketWishlist } from "../lib/backend";
import { alertsHit } from "../lib/prices";
import { getUserData, loadUserData } from "../lib/userdata";

/** Once per start (after things settle), tell you if a wishlist game dropped below your price. */
export function PriceAlertCheck({ onAlert }: { onAlert: (m: string) => void }) {
  useEffect(() => {
    const t = window.setTimeout(async () => {
      await loadUserData();
      const alerts = getUserData<Record<string, number>>("priceAlerts", {});
      if (Object.keys(alerts).length === 0) return;
      try {
        const hit = alertsHit(await marketWishlist(), alerts);
        if (hit.length === 1) onAlert(`Price alert: ${hit[0].title} is at or under your price. See Market → Deals.`);
        else if (hit.length > 1) onAlert(`Price alert: ${hit.length} wishlist games are at or under your price. See Market → Deals.`);
      } catch {
        // no wishlist right now; try again next start
      }
    }, 20_000);
    return () => window.clearTimeout(t);
  }, [onAlert]);
  return null;
}
