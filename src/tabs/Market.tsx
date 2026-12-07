import { useEffect, useMemo, useState } from "react";

import type { ShopPrice, Store, WishDeal } from "../lib/types";
import { errorText, marketWishlist } from "../lib/backend";

import { SmallButton } from "../components/Slab";
import { WebPanelView } from "../components/WebPanelView";

function WishTile({ deal, onOpen }: { deal: WishDeal; onOpen: (url: string) => void }) {
  const [imgFailed, setImgFailed] = useState(false);
  const c = deal.compare;
  const rows = c ? ([c.steam, c.gog, c.best && c.best.shop !== "Steam" && c.best.shop !== "GOG" ? c.best : null].filter(Boolean) as ShopPrice[]) : [];
  const cheapest = rows.length ? Math.min(...rows.map((r) => r.amount)) : null;
  const cheaperElsewhere = c?.steam && c.best && c.best.amount < c.steam.amount - 0.005;
  return (
    <div className="slot flex flex-col text-left">
      <button type="button" onClick={() => onOpen(deal.url)} title="Open the Steam store page" className="block">
        {deal.image && !imgFailed ? (
          <img src={deal.image} alt="" loading="lazy" onError={() => setImgFailed(true)} className="block aspect-[460/215] w-full object-cover" />
        ) : (
          <div className="pixel flex aspect-[460/215] w-full items-center justify-center bg-well p-2 text-center text-[11px] text-steel-3">{deal.title}</div>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-2 p-2">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] text-bone">{deal.title}</span>
          {cheaperElsewhere && <span className="ml-auto shrink-0 rounded bg-brass-2 px-1.5 text-[10px] text-ink">Cheaper at {c!.best!.shop}</span>}
        </div>
        {c && rows.length > 0 ? (
          <div className="mt-auto flex flex-col gap-[3px]">
            {rows.map((r) => (
              <button
                key={r.shop}
                type="button"
                disabled={!r.url}
                onClick={() => r.url && onOpen(r.url)}
                className={`price-row ${r.amount === cheapest ? "cheapest" : ""}`}
                title={r.url ? `Open ${r.shop}` : undefined}
              >
                <span className="w-20 truncate">{r.shop}</span>
                {r.cut > 0 && <span className="text-ok">-{r.cut}%</span>}
                {r.cut > 0 && r.regular && <span className="text-steel-3 line-through">{r.regular}</span>}
                <span className="ml-auto">{r.price}</span>
              </button>
            ))}
            {c.allTimeLow && (
              <div className="flex justify-between px-2 text-[11px] text-steel-3">
                <span>All-time low</span>
                <span>{c.allTimeLow.price}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-auto flex items-center gap-2 bg-field px-2 py-1 text-[12px]">
            <span className="tag w-12 text-center">{deal.store}</span>
            {deal.discountPct > 0 && <span className="text-ok">-{deal.discountPct}%</span>}
            {deal.original && <span className="text-steel-3 line-through">{deal.original}</span>}
            <span className="ml-auto text-pale">{deal.price ?? "No price yet"}</span>
          </div>
        )}
      </div>
    </div>
  );
}

type View = "steam" | "gog" | "itch" | "deals";

/**
 * MARKET: the real Steam, GOG and itch.io stores mounted inside the hub (sign in, wishlist,
 * buy, everything the sites do), plus a Steam-vs-GOG deals view.
 */
export function Market(props: { suspended: boolean; onError: (m: string) => void }) {
  const [view, setView] = useState<View>("steam");
  const [pending, setPending] = useState<{ store: Store; url: string } | null>(null);
  const openDeal = (url: string) => {
    const store: Store = url.includes("gog.com") ? "gog" : "steam";
    setView(store);
    setPending({ store, url });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-[8px] px-5 pt-4 pb-3">
        <span className="pixel mr-3 text-[12px] text-brass-4">Market</span>
        <SmallButton className="w-36" selected={view === "steam"} onClick={() => setView("steam")}>
          Steam Store
        </SmallButton>
        <SmallButton className="w-36" selected={view === "gog"} onClick={() => setView("gog")}>
          GOG Store
        </SmallButton>
        <SmallButton className="w-36" selected={view === "itch"} onClick={() => setView("itch")}>
          itch.io
        </SmallButton>
        <SmallButton className="w-36" selected={view === "deals"} onClick={() => setView("deals")}>
          Deals
        </SmallButton>
      </div>
      <div key={view} className="screen-in flex min-h-0 flex-1 flex-col">
        {view === "steam" && (
          <WebPanelView
            name="steam"
            home="https://store.steampowered.com/"
            addressBar={false}
            suspended={props.suspended}
            onError={props.onError}
            pendingUrl={pending?.store === "steam" ? pending.url : null}
            onPendingDone={() => setPending(null)}
          />
        )}
        {view === "gog" && (
          <WebPanelView
            name="gog"
            home="https://www.gog.com/"
            addressBar={false}
            suspended={props.suspended}
            onError={props.onError}
            pendingUrl={pending?.store === "gog" ? pending.url : null}
            onPendingDone={() => setPending(null)}
          />
        )}
        {view === "itch" && <WebPanelView name="itch" home="https://itch.io/" addressBar={false} suspended={props.suspended} onError={props.onError} />}
        {view === "deals" && <Deals onOpen={openDeal} />}
      </div>
    </div>
  );
}

type Sort = "wishlist" | "discount" | "name" | "price";

/** Your own Steam wishlist with today's prices. Click a game to open it in the Steam Store tab. */
function Deals({ onOpen }: { onOpen: (url: string) => void }) {
  const [deals, setDeals] = useState<WishDeal[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saleOnly, setSaleOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("wishlist");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setDeals(null);
    setProblem(null);
    marketWishlist()
      .then(setDeals)
      .catch((e) => {
        setProblem(errorText(e));
        setDeals([]);
      });
  }, [tick]);

  const shown = useMemo(() => {
    const list = (deals ?? []).filter((d) => !saleOnly || d.discountPct > 0);
    if (sort === "discount") return [...list].sort((a, b) => b.discountPct - a.discountPct);
    if (sort === "name") return [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "price") return [...list].sort((a, b) => (a.compare?.best?.amount ?? 1e9) - (b.compare?.best?.amount ?? 1e9));
    return list;
  }, [deals, saleOnly, sort]);
  const onSale = deals?.filter((d) => d.discountPct > 0).length ?? 0;
  const compared = deals?.some((d) => d.compare) ?? false;

  return (
    <div className="flex h-full flex-col gap-4 px-5 pb-5">
      <div className="flex flex-wrap items-center gap-[8px]">
        <span className="pixel text-[11px] text-brass-4">Your Steam wishlist</span>
        <span className="text-[12px] text-steel-3">{deals ? `${deals.length} games · ${onSale} on sale` : "Loading…"}</span>
        <SmallButton className="ml-4 w-28" selected={!saleOnly} onClick={() => setSaleOnly(false)}>
          All
        </SmallButton>
        <SmallButton className="w-28" selected={saleOnly} onClick={() => setSaleOnly(true)}>
          On sale
        </SmallButton>
        <select className="field" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="wishlist">Wishlist order</option>
          <option value="discount">Biggest discount</option>
          <option value="name">Name</option>
          {compared && <option value="price">Cheapest anywhere</option>}
        </select>
        <SmallButton className="ml-auto w-28" onClick={() => setTick((t) => t + 1)} disabled={!deals}>
          Refresh
        </SmallButton>
      </div>
      {problem && (
        <div className="well p-3 text-[12px] leading-relaxed text-bone">
          <span className="pixel mr-2 text-[11px] text-brass-4">Couldn't load it</span>
          {problem} The wishlist only shows when your Steam profile's <b>Game details</b> are set to Public (Steam → Profile → Edit Profile → Privacy Settings).
        </div>
      )}
      <div className="stagger grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-[10px] overflow-x-hidden overflow-y-auto p-1 pr-2">
        {shown.map((d) => (
          <WishTile key={d.id} deal={d} onOpen={onOpen} />
        ))}
        {deals && !problem && shown.length === 0 && (
          <div className="col-span-full p-4 text-[12px] text-steel-3">{deals.length ? "Nothing on your wishlist is on sale right now." : "Your Steam wishlist is empty."}</div>
        )}
      </div>
      <p className="text-[11px] text-steel-3">
        {compared
          ? "Prices from IsThereAnyDeal: Steam, GOG and the cheapest legit store, with the lowest price ever seen. "
          : "Add your free IsThereAnyDeal key in Settings → Market to compare Steam with GOG and other stores. "}
      </p>
      <p className="text-[11px] text-steel-3">GOG keeps your GOG wishlist private to its own site: open GOG Store → Wishlist to see it there.</p>
    </div>
  );
}
