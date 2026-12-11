import { useEffect, useMemo, useState } from "react";

import type { Game, ShopPrice, Store, WishDeal } from "../lib/types";
import {
  errorText,
  gogWishlist,
  itadStatus,
  marketSpecials,
  marketWishlist,
  priceHistory,
  type PriceHistory,
} from "../lib/backend";
import { Bundles } from "../components/market/Bundles";
import { SaleCalendar } from "../components/market/SaleCalendar";
import { StepChart } from "../components/Charts";

import { SmallButton } from "../components/Slab";
import { WebPanelView } from "../components/WebPanelView";
import { useUserData } from "../lib/userdata";
import { Bell } from "lucide-react";
import { alertsHit, priceAmount } from "../lib/prices";

/** "Tell me when it's under X": set on a deal, checked here and when the hub starts. */
function AlertRow({
  deal,
  target,
  onTarget,
}: {
  deal: WishDeal;
  target?: number;
  onTarget: (v: number | null) => void;
}) {
  const [edit, setEdit] = useState<string | null>(null);
  const now = priceAmount(deal);
  const hit = target !== undefined && now !== null && now <= target + 0.005;
  const save = () => {
    const v = Number((edit ?? "").replace(",", "."));
    onTarget(edit && v > 0 ? Math.round(v * 100) / 100 : null);
    setEdit(null);
  };
  if (edit !== null)
    return (
      <div className="flex items-center gap-1 text-[11px] text-steel-3">
        Alert at or under
        <input
          className="field w-20"
          autoFocus
          inputMode="decimal"
          value={edit}
          aria-label="Alert price"
          onChange={(e) => setEdit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setEdit(null);
          }}
          onBlur={save}
        />
      </div>
    );
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1 text-left text-[11px] ${hit ? "text-ok" : target !== undefined ? "text-brass-4" : "text-steel-3 hover:text-bone"}`}
      onClick={() =>
        setEdit(
          target !== undefined
            ? String(target)
            : now !== null
              ? String(Math.floor(now * 0.75))
              : "",
        )
      }
      title="Get told when this game is at or under a price you pick (empty = no alert)"
    >
      <Bell size={12} />
      {target === undefined
        ? "Set a price alert"
        : hit
          ? `Under your ${target} alert!`
          : `Alert at ${target} (change)`}
    </button>
  );
}

function WishTile({
  deal,
  onOpen,
  target,
  onTarget,
  onHistory,
}: {
  deal: WishDeal;
  onOpen: (url: string) => void;
  target?: number;
  onTarget: (v: number | null) => void;
  onHistory: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const c = deal.compare;
  const rows = c
    ? ([
        c.steam,
        c.gog,
        c.best && c.best.shop !== "Steam" && c.best.shop !== "GOG"
          ? c.best
          : null,
      ].filter(Boolean) as ShopPrice[])
    : [];
  const cheapest = rows.length ? Math.min(...rows.map((r) => r.amount)) : null;
  const home = deal.store === "gog" ? c?.gog : c?.steam;
  const cheaperElsewhere =
    home && c?.best && c.best.amount < home.amount - 0.005;
  const lowest = !!(
    c?.best &&
    c.allTimeLow &&
    c.best.amount <= c.allTimeLow.amount + 0.005 &&
    (c.best.cut > 0 || deal.discountPct > 0)
  );
  return (
    <div className="slot flex flex-col text-left">
      <button
        type="button"
        onClick={() => onOpen(deal.url)}
        title={
          deal.store === "gog"
            ? "Open the GOG store page"
            : "Open the Steam store page"
        }
        className="block"
      >
        {deal.image && !imgFailed ? (
          <img
            src={deal.image}
            alt=""
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="block aspect-[460/215] w-full object-cover"
          />
        ) : (
          <div className="pixel flex aspect-[460/215] w-full items-center justify-center bg-well p-2 text-center text-[11px] text-steel-3">
            {deal.title}
          </div>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-2 p-2">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] text-bone">{deal.title}</span>
          {deal.store === "gog" && (
            <span className="tag shrink-0 px-1 text-[10px]">GOG DRM-Free</span>
          )}
          {lowest && (
            <span
              className="ml-auto shrink-0 rounded bg-[#33b5a0] px-1.5 text-[10px] text-ink"
              title="Today's best price matches the lowest ever seen"
            >
              Lowest ever
            </span>
          )}
          {cheaperElsewhere && (
            <span
              className={`${lowest ? "" : "ml-auto "}shrink-0 rounded bg-brass-2 px-1.5 text-[10px] text-ink`}
            >
              Cheaper at {c!.best!.shop}
            </span>
          )}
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
                {r.cut > 0 && r.regular && (
                  <span className="text-steel-3 line-through">{r.regular}</span>
                )}
                <span className="ml-auto">{r.price}</span>
              </button>
            ))}
            {c.allTimeLow && (
              <button
                type="button"
                className="flex justify-between px-2 text-[11px] text-steel-3 hover:text-bone"
                onClick={onHistory}
                title="See how the price changed over the last two years"
              >
                <span>All-time low · price history</span>
                <span>{c.allTimeLow.price}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mt-auto flex items-center gap-2 bg-field px-2 py-1 text-[12px]">
            <span className="tag w-12 text-center">{deal.store}</span>
            {deal.discountPct > 0 && (
              <span className="text-ok">-{deal.discountPct}%</span>
            )}
            {deal.original && (
              <span className="text-steel-3 line-through">{deal.original}</span>
            )}
            <span className="ml-auto text-pale">
              {deal.price ?? "No price yet"}
            </span>
          </div>
        )}
        <AlertRow deal={deal} target={target} onTarget={onTarget} />
      </div>
    </div>
  );
}

type View = "steam" | "gog" | "itch" | "deals";

/**
 * MARKET: the real Steam, GOG and itch.io stores mounted inside the hub (sign in, wishlist,
 * buy, everything the sites do), plus a Steam-vs-GOG deals view.
 */
export function Market(props: {
  games: Game[];
  suspended: boolean;
  onError: (m: string) => void;
}) {
  const [view, setView] = useState<View>("steam");
  const [pending, setPending] = useState<{ store: Store; url: string } | null>(
    null,
  );
  const openDeal = (url: string) => {
    let host = "";
    try {
      host = new URL(url).hostname;
    } catch {
      /* not a web link: treat as Steam */
    }
    const store: Store =
      host === "gog.com" || host.endsWith(".gog.com") ? "gog" : "steam";
    setView(store);
    setPending({ store, url });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-[8px] px-5 pt-4 pb-3">
        <span className="pixel mr-3 text-[12px] text-brass-4">Market</span>
        <SmallButton
          className="w-36"
          selected={view === "steam"}
          onClick={() => setView("steam")}
        >
          Steam Store
        </SmallButton>
        <SmallButton
          className="w-36"
          selected={view === "gog"}
          onClick={() => setView("gog")}
        >
          GOG Store
        </SmallButton>
        <SmallButton
          className="w-36"
          selected={view === "itch"}
          onClick={() => setView("itch")}
        >
          itch.io
        </SmallButton>
        <SmallButton
          className="w-36"
          selected={view === "deals"}
          onClick={() => setView("deals")}
        >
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
        {view === "itch" && (
          <WebPanelView
            name="itch"
            home="https://itch.io/"
            addressBar={false}
            suspended={props.suspended}
            onError={props.onError}
          />
        )}
        {view === "deals" && <Deals onOpen={openDeal} games={props.games} />}
      </div>
    </div>
  );
}

type Sort = "wishlist" | "discount" | "name" | "price" | "alerts";
type DealsView = "wishlist" | "specials" | "bundles" | "calendar";
type Filters = {
  deck: 0 | 2 | 3;
  tag: string;
  minCut: number;
  maxPrice: string;
  hideOwned: boolean;
};
const NO_FILTERS: Filters = {
  deck: 0,
  tag: "",
  minCut: 0,
  maxPrice: "",
  hideOwned: true,
};
const DECK_NAME = [
  "",
  "Unsupported on Deck",
  "Playable on Deck",
  "Verified on Deck",
];

/** "The Witcher® 3: Wild Hunt" -> "the witcher 3 wild hunt", to spot the same game across stores. */
const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/[®™©]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Your Steam (and GOG) wishlist with today's prices, bundles and Steam's sale dates. */
function Deals({
  onOpen,
  games,
}: {
  onOpen: (url: string) => void;
  games: Game[];
}) {
  const [deals, setDeals] = useState<WishDeal[] | null>(null);
  const [gog, setGog] = useState<WishDeal[]>([]);
  const [gogNote, setGogNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [itadNote, setItadNote] = useState("");
  const [saleOnly, setSaleOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("wishlist");
  const [tick, setTick] = useState(0);
  const [view, setView] = useState<DealsView>("wishlist");
  const [filters, setFilters] = useUserData<Filters>("dealFilters", NO_FILTERS);
  const f = { ...NO_FILTERS, ...filters };
  const setF = (patch: Partial<Filters>) => setFilters({ ...f, ...patch });
  const [alerts, setAlerts] = useUserData<Record<string, number>>(
    "priceAlerts",
    {},
  );
  const [historyFor, setHistoryFor] = useState<WishDeal | null>(null);
  const setAlert = (id: string, v: number | null) => {
    const next = { ...alerts };
    if (v === null) delete next[id];
    else next[id] = v;
    setAlerts(next);
  };

  useEffect(() => {
    setDeals(null);
    setProblem(null);
    setItadNote("");
    marketWishlist()
      .then((d) => {
        setDeals(d);
        itadStatus().then(setItadNote);
      })
      .catch((e) => {
        setProblem(errorText(e));
        setDeals([]);
      });
  }, [tick]);
  const loadGog = () => {
    setGogNote("Reading your GOG wishlist…");
    gogWishlist()
      .then((g) => {
        setGog(g);
        setGogNote(g.length ? "" : "Your GOG wishlist is empty.");
      })
      .catch((e) => setGogNote(errorText(e)));
  };

  // Games you own anywhere (by Steam id and by name), so they can be hidden.
  const owned = useMemo(() => {
    const s = new Set<string>();
    for (const g of games) {
      if (g.source === "steam") s.add(`steam:${g.nativeId}`);
      s.add(norm(g.title));
    }
    return s;
  }, [games]);
  const all = useMemo(() => {
    const steam = deals ?? [];
    const names = new Set(steam.map((d) => norm(d.title)));
    // A game on both wishlists shows once (the Steam tile already compares GOG).
    return [...steam, ...gog.filter((g) => !names.has(norm(g.title)))];
  }, [deals, gog]);
  const tags = useMemo(() => {
    const n = new Map<string, number>();
    for (const d of all)
      for (const t of d.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1);
    return [...n]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([t]) => t);
  }, [all]);
  const bestAmount = (d: WishDeal) => d.compare?.best?.amount ?? priceAmount(d);
  const isOwned = (d: WishDeal) => owned.has(d.id) || owned.has(norm(d.title));
  const ownedCount = all.filter(isOwned).length;
  const max = Number(f.maxPrice.replace(",", "."));
  const shown = useMemo(() => {
    const list = all.filter((d) => {
      const cut = Math.max(d.discountPct, d.compare?.best?.cut ?? 0);
      if (saleOnly && cut === 0) return false;
      if (f.hideOwned && isOwned(d)) return false;
      if (f.deck && (d.deck ?? 0) < f.deck) return false;
      if (f.tag && !(d.tags ?? []).includes(f.tag)) return false;
      if (f.minCut && cut < f.minCut) return false;
      const amt = bestAmount(d);
      if (f.maxPrice && max > 0 && (amt === null || amt > max + 0.005))
        return false;
      return true;
    });
    if (sort === "alerts")
      return list.filter((d) => alerts[d.id] !== undefined);
    if (sort === "discount")
      return [...list].sort((a, b) => b.discountPct - a.discountPct);
    if (sort === "name")
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "price")
      return [...list].sort(
        (a, b) => (bestAmount(a) ?? 1e9) - (bestAmount(b) ?? 1e9),
      );
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    all,
    saleOnly,
    sort,
    alerts,
    f.deck,
    f.tag,
    f.minCut,
    f.maxPrice,
    f.hideOwned,
    owned,
  ]);
  const hits = deals ? alertsHit(all, alerts).length : 0;
  const onSale = all.filter((d) => d.discountPct > 0).length;
  const compared = all.some((d) => d.compare);
  const filtered = f.deck || f.tag || f.minCut || f.maxPrice;

  return (
    <div className="flex h-full flex-col gap-3 px-5 pb-5">
      <div className="flex flex-wrap items-center gap-[8px]">
        {(["wishlist", "specials", "bundles", "calendar"] as DealsView[]).map((v) => (
          <SmallButton
            key={v}
            className={v === "specials" ? "w-44" : "w-32"}
            selected={view === v}
            onClick={() => setView(v)}
          >
            {
              {
                wishlist: "Wishlist",
                specials: "Steam + GOG sales",
                bundles: "Bundles",
                calendar: "Sale calendar",
              }[v]
            }
          </SmallButton>
        ))}
        {view === "wishlist" && (
          <>
            <span className="ml-3 text-[12px] text-steel-3">
              {deals
                ? `${all.length} games · ${onSale} on sale${shown.length !== all.length ? ` · ${shown.length} shown` : ""}`
                : "Loading…"}
            </span>
            {hits > 0 && (
              <span className="text-[12px] text-ok">
                · {hits} under your alert price
              </span>
            )}
          </>
        )}
        <SmallButton
          className="ml-auto w-28"
          onClick={() => setTick((t) => t + 1)}
          disabled={!deals}
        >
          Refresh
        </SmallButton>
      </div>
      {view === "wishlist" && (
        <div className="flex flex-wrap items-center gap-[8px] text-[12px]">
          <SmallButton
            className="w-20"
            selected={!saleOnly}
            onClick={() => setSaleOnly(false)}
          >
            All
          </SmallButton>
          <SmallButton
            className="w-20"
            selected={saleOnly}
            onClick={() => setSaleOnly(true)}
          >
            On sale
          </SmallButton>
          <select
            className="field"
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            aria-label="Sort"
          >
            <option value="wishlist">Wishlist order</option>
            <option value="discount">Biggest discount</option>
            <option value="name">Name</option>
            {compared && <option value="price">Cheapest anywhere</option>}
            <option value="alerts">With price alerts</option>
          </select>
          <select
            className="field"
            value={f.deck}
            onChange={(e) =>
              setF({ deck: Number(e.target.value) as Filters["deck"] })
            }
            aria-label="Steam Deck"
          >
            <option value={0}>Any Deck rating</option>
            <option value={2}>Playable on Deck or better</option>
            <option value={3}>Verified on Deck</option>
          </select>
          <select
            className="field max-w-44"
            value={f.tag}
            onChange={(e) => setF({ tag: e.target.value })}
            aria-label="Genre"
          >
            <option value="">Any genre</option>
            {tags.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            className="field"
            value={f.minCut}
            onChange={(e) => setF({ minCut: Number(e.target.value) })}
            aria-label="Discount"
          >
            <option value={0}>Any discount</option>
            {[25, 50, 75, 90].map((n) => (
              <option key={n} value={n}>
                {n}% off or more
              </option>
            ))}
          </select>
          <input
            className="field w-28"
            inputMode="decimal"
            placeholder="Max price"
            value={f.maxPrice}
            onChange={(e) => setF({ maxPrice: e.target.value.slice(0, 8) })}
            aria-label="Max price"
          />
          {filtered ? (
            <button
              type="button"
              className="text-[11px] text-steel-3 underline hover:text-bone"
              onClick={() =>
                setF({ deck: 0, tag: "", minCut: 0, maxPrice: "" })
              }
            >
              Clear filters
            </button>
          ) : null}
          <label
            className="ml-auto flex items-center gap-1.5 text-steel-3"
            title="Hide wishlist games you already own on any store in your Library"
          >
            <input
              type="checkbox"
              checked={f.hideOwned}
              onChange={(e) => setF({ hideOwned: e.target.checked })}
            />{" "}
            Hide games I own{ownedCount ? ` (${ownedCount})` : ""}
          </label>
          <SmallButton
            className="px-3"
            onClick={loadGog}
            title="Reads your GOG wishlist through the GOG Store tab's sign-in"
          >
            {gog.length ? "Reload GOG wishlist" : "Add GOG wishlist"}
          </SmallButton>
        </div>
      )}
      {view === "wishlist" && gogNote && (
        <div className="text-[12px] text-steel-3">{gogNote}</div>
      )}
      {view === "wishlist" && itadNote && (
        <div className="well p-3 text-[12px] leading-relaxed text-bone">
          <span className="pixel mr-2 text-[11px] text-brass-4">
            Other stores' prices
          </span>
          {itadNote}
        </div>
      )}
      {view === "wishlist" && problem && (
        <div className="well p-3 text-[12px] leading-relaxed text-bone">
          <span className="pixel mr-2 text-[11px] text-brass-4">
            Couldn't load it
          </span>
          {problem} The wishlist only shows when your Steam profile's{" "}
          <b>Game details</b> are set to Public (Steam → Profile → Edit Profile
          → Privacy Settings).
        </div>
      )}
      {view === "wishlist" && (
        <div className="stagger grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-[10px] overflow-x-hidden overflow-y-auto p-1 pr-2">
          {shown.map((d) => (
            <WishTile
              key={d.id}
              deal={d}
              onOpen={onOpen}
              target={alerts[d.id]}
              onTarget={(v) => setAlert(d.id, v)}
              onHistory={() => setHistoryFor(d)}
            />
          ))}
          {deals && !problem && shown.length === 0 && (
            <div className="col-span-full p-4 text-[12px] text-steel-3">
              {all.length
                ? "Nothing matches these filters right now."
                : "Your Steam wishlist is empty."}
            </div>
          )}
        </div>
      )}
      {view === "bundles" &&
        (deals ? (
          <Bundles deals={all.filter((d) => !(f.hideOwned && isOwned(d)))} />
        ) : (
          <p className="text-[12px] text-steel-3">Loading your wishlist…</p>
        ))}
      {view === "calendar" && <SaleCalendar onOpen={onOpen} />}
      {view === "specials" && <Specials onOpen={onOpen} alerts={alerts} setAlert={setAlert} />}
      {view === "wishlist" && (
        <p className="text-[11px] text-steel-3">
          {compared
            ? "Prices from IsThereAnyDeal: Steam, GOG and the cheapest legit store, with the lowest price ever seen. It lists official stores only, so key resellers never show up. "
            : "Add your free IsThereAnyDeal key in Settings → Market to compare Steam with GOG and other stores. "}
          {DECK_NAME[f.deck] ? `Deck ratings are Steam's own. ` : ""}
        </p>
      )}
      {historyFor && (
        <PriceHistoryDialog
          deal={historyFor}
          target={alerts[historyFor.id]}
          onClose={() => setHistoryFor(null)}
        />
      )}
    </div>
  );
}

/** Steam's and GOG's current sales side by side, biggest discount first (no account needed). */
function Specials({ onOpen, alerts, setAlert }: { onOpen: (url: string) => void; alerts: Record<string, number>; setAlert: (id: string, v: number | null) => void }) {
  const [list, setList] = useState<WishDeal[] | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    marketSpecials()
      .then(setList)
      .catch((e) => setProblem(errorText(e)));
  }, []);
  if (problem) return <p className="text-[12px] text-steel-3">Couldn't load the sales: {problem}</p>;
  if (!list) return <p className="text-[12px] text-steel-3">Loading Steam and GOG sales…</p>;
  return (
    <div className="stagger grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-[10px] overflow-x-hidden overflow-y-auto p-1 pr-2">
      {list.map((d) => (
        <WishTile key={d.id} deal={d} onOpen={onOpen} target={alerts[d.id]} onTarget={(v) => setAlert(d.id, v)} onHistory={() => {}} />
      ))}
    </div>
  );
}

/** Cheapest legit price over the last two years (IsThereAnyDeal), with your alert price if set. */
function PriceHistoryDialog({
  deal,
  target,
  onClose,
}: {
  deal: WishDeal;
  target?: number;
  onClose: () => void;
}) {
  const [data, setData] = useState<PriceHistory | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    priceHistory(deal.id.replace(/^steam:/, ""))
      .then(setData)
      .catch((e) => setProblem(errorText(e)));
  }, [deal.id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const fmt = (v: number) => {
    const c = data?.currency ?? "USD";
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: c,
        maximumFractionDigits: v >= 100 ? 0 : 2,
      }).format(v);
    } catch {
      return v.toFixed(2);
    }
  };
  const now = Date.now() / 1000;
  return (
    <div className="modal-back" onClick={onClose}>
      <div
        className="terminal solid w-[min(760px,92vw)] p-4"
        role="dialog"
        aria-label={`Price history: ${deal.title}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2">
          <span className="text-[15px] text-bone">{deal.title}</span>
          <SmallButton className="ml-auto px-3" onClick={onClose}>
            Close
          </SmallButton>
        </div>
        {problem && <p className="text-[12px] text-steel-3">{problem}</p>}
        {!problem && !data && (
          <p className="text-[12px] text-steel-3">Loading price history…</p>
        )}
        {data && data.points.length === 0 && (
          <p className="text-[12px] text-steel-3">
            IsThereAnyDeal has no price changes for this game in the last two
            years.
          </p>
        )}
        {data && data.points.length > 0 && (
          <StepChart
            title="Cheapest legit store price"
            note={`last 2 years${target !== undefined ? ` · your alert at ${fmt(target)}` : ""}`}
            points={data.points.map((p) => ({
              t: p.t,
              v: p.amount,
              label: p.cut > 0 ? `${p.shop}, -${p.cut}%` : p.shop,
            }))}
            end={now}
            fmt={fmt}
          />
        )}
        <p className="mt-2 text-[11px] text-steel-3">
          From IsThereAnyDeal, which tracks official stores only (no key
          resellers).
        </p>
      </div>
    </div>
  );
}
