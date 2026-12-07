import { useEffect, useState } from "react";
import { dealBundles, errorText, openInHubLink, type Bundle } from "../../lib/backend";
import type { WishDeal } from "../../lib/types";

/** Live bundles (Humble, Fanatical and others) that have games from your wishlists, from IsThereAnyDeal. */
export function Bundles({ deals }: { deals: WishDeal[] }) {
  const [list, setList] = useState<Bundle[] | null>(null);
  const [problem, setProblem] = useState("");
  const games: [string, string][] = deals.filter((d) => d.compare?.id).map((d) => [d.compare!.id!, d.title]);
  const key = games.map((g) => g[0]).join(",");
  useEffect(() => {
    setList(null);
    setProblem("");
    dealBundles(games)
      .then(setList)
      .catch((e) => {
        setProblem(errorText(e));
        setList([]);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const left = (t: number | null) => {
    if (!t) return "No end date";
    const d = Math.ceil((t * 1000 - Date.now()) / 86400000);
    return d <= 1 ? "Ends today" : `${d} days left`;
  };
  if (!games.length) return <p className="text-[12px] text-steel-3">Bundles need prices from IsThereAnyDeal: add the key in Settings → Market.</p>;
  if (!list) return <p className="text-[12px] text-steel-3">Looking for bundles with your wishlist games…</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-2">
      {problem && <p className="text-[12px] text-steel-3">{problem}</p>}
      {!problem && list.length === 0 && <p className="text-[12px] text-steel-3">None of your wishlist games are in a bundle right now.</p>}
      <ul className="well divide-y divide-ink">
        {list.map((b) => (
          <li key={b.id}>
            <button
              type="button"
              className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[var(--color-field)]"
              disabled={!b.url}
              onClick={() => b.url && openInHubLink(b.url)}
            >
              <span className="w-28 shrink-0 text-[11px] text-steel-3">{b.store}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-bone">{b.title}</span>
                <span className="block truncate text-[11px] text-ok">Has {b.wanted.join(", ")}</span>
              </span>
              <span className="text-right text-[12px]">
                <span className="block text-bone">{b.price ? `${b.price} tier` : ""}</span>
                <span className="block text-[11px] text-steel-3">
                  {b.games} games · {left(b.expiry)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-steel-3">From IsThereAnyDeal. The price is the cheapest tier that has your game. Opens the bundle in the Browser tab.</p>
    </div>
  );
}
