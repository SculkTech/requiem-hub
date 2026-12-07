import type { WishDeal } from "./types";

/** Today's price as a number: the cheapest legit store if compared, else the store's own price. */
export function priceAmount(d: WishDeal): number | null {
  if (d.compare?.best) return d.compare.best.amount;
  if (!d.price) return null;
  const m = /(\d+(?:[.,]\d{1,2})?)/.exec(d.price.replace(/\s/g, ""));
  return m ? Number(m[1].replace(",", ".")) : null;
}

/** Deals at or under the price you set. */
export function alertsHit(deals: WishDeal[], alerts: Record<string, number>): WishDeal[] {
  return deals.filter((d) => {
    const want = alerts[d.id];
    const now = priceAmount(d);
    return want !== undefined && now !== null && now <= want + 0.005;
  });
}
