import { useState } from "react";

import type { Deal, Money, Store } from "../lib/types";
import { MOCK_DEALS } from "../lib/mock";
import { browserOpen, openUrl } from "../lib/backend";
import { PageHeader, SmallButton } from "../components/Slab";

const fmt = (m: Money) => new Intl.NumberFormat(undefined, { style: "currency", currency: m.currency }).format(m.amountMinor / 100);

function DealTile({ deal, only }: { deal: Deal; only?: Store }) {
  const [imgFailed, setImgFailed] = useState(false);
  const listings = deal.listings.filter((l) => !only || l.store === only);
  if (listings.length === 0) return null;
  const appid = deal.listings.find((l) => l.store === "steam")?.storeId;
  return (
    <div className="well flex flex-col">
      {appid && !imgFailed ? (
        <img
          src={`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`}
          alt=""
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="block aspect-[460/215] w-full object-cover"
        />
      ) : (
        <div className="pixel flex aspect-[460/215] w-full items-center justify-center bg-well p-2 text-center text-[11px] text-steel-3">{deal.title}</div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-2">
        <div className="truncate text-[13px] text-bone">{deal.title}</div>
        {listings.map((l) => (
          <button
            key={l.store}
            type="button"
            onClick={() => browserOpen(l.url).catch(() => openUrl(l.url))}
            className="flex items-center gap-2 bg-field px-2 py-1 text-left text-[12px] hover:outline-2 hover:outline-glow/55"
            title={`Open the ${l.store === "steam" ? "Steam" : "GOG"} store page`}
          >
            <span className="tag w-12 text-center">{l.store}</span>
            {l.discountPercent > 0 && <span className="text-ok">-{l.discountPercent}%</span>}
            {l.discountPercent > 0 && <span className="text-steel-3 line-through">{fmt(l.basePrice)}</span>}
            <span className="ml-auto text-pale">{fmt(l.price)}</span>
            {!only && deal.bestStore === l.store && <span className="pixel text-[9px] text-ok">Best</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Market() {
  const [view, setView] = useState<"unified" | Store>("unified");
  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader>Market</PageHeader>
      <div className="flex gap-[8px]">
        <SmallButton className="w-44" selected={view === "unified"} onClick={() => setView("unified")}>Unified Deals</SmallButton>
        <SmallButton className="w-32" selected={view === "steam"} onClick={() => setView("steam")}>Steam</SmallButton>
        <SmallButton className="w-32" selected={view === "gog"} onClick={() => setView("gog")}>GOG</SmallButton>
      </div>
      <div className="well p-3 text-[12px] leading-relaxed">
        <span className="pixel text-[11px] text-brass-4">Sample prices</span>
        <span className="ml-2 text-bone">
          Live deals come from IsThereAnyDeal in step 3, using your own free key. Buying always happens on the real store page, never inside this app.
        </span>
      </div>
      <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-[10px] overflow-y-auto pr-2">
        {MOCK_DEALS.map((d) => (
          <DealTile key={d.gameKey} deal={d} only={view === "unified" ? undefined : view} />
        ))}
      </div>
      <button type="button" className="self-start text-[11px] text-steel-3 underline hover:text-bone" onClick={() => openUrl("https://isthereanydeal.com/")}>
        Price data by IsThereAnyDeal
      </button>
    </div>
  );
}
