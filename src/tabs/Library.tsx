import { useEffect, useMemo, useState } from "react";
import type { Game, LibraryResult, SourceKind, ToolInfo } from "../lib/types";
import { coverSrc, errorText, gameLaunch, gameOpenFolder, toolLaunch } from "../lib/backend";
import { PageHeader, PlayButton, SmallButton } from "../components/Slab";

const SOURCES: { id: SourceKind | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "steam", label: "Steam" },
  { id: "gog", label: "GOG" },
  { id: "curseforge", label: "CurseForge" },
];
type Sort = "recent" | "name" | "hours";

const hours = (m?: number | null) => (!m ? "None yet" : m < 60 ? `${m} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`);
const since = (secs?: number | null) => {
  if (!secs) return "Never";
  const days = Math.floor((Date.now() / 1000 - secs) / 86400);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 60 ? `${days} days ago` : new Date(secs * 1000).toLocaleDateString();
};

/** Local cover from Steam's cache, then Steam's CDN, then a text tile. */
function Cover({ game, wide }: { game: Game; wide?: boolean }) {
  const sources = useMemo(() => {
    const s: string[] = [];
    if (!wide && game.coverPath) s.push(coverSrc(game.coverPath)!);
    if (wide && game.headerPath) s.push(coverSrc(game.headerPath)!);
    if (game.coverUrl) s.push(game.coverUrl);
    if (game.source === "steam") {
      const base = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.nativeId}`;
      s.push(wide ? `${base}/header.jpg` : `${base}/library_600x900.jpg`);
      if (!wide) s.push(`${base}/header.jpg`);
    }
    return s;
  }, [game, wide]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [sources]);
  const aspect = wide ? "aspect-[460/215]" : "aspect-[2/3]";
  const square = game.source === "curseforge"; // modpack logos are square
  if (i >= sources.length) {
    return <div className={`pixel flex ${aspect} w-full items-center justify-center bg-well p-2 text-center text-[11px] text-steel-3`}>{game.title}</div>;
  }
  return (
    <img
      src={sources[i]}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setI((n) => n + 1)}
      className={`block ${aspect} w-full bg-well ${square ? "object-contain p-3" : "object-cover"}`}
    />
  );
}

export function Library(props: {
  result: LibraryResult | null;
  loading: boolean;
  tools: ToolInfo[];
  onRescan: () => void;
  onError: (msg: string) => void;
}) {
  const [filter, setFilter] = useState<SourceKind | "all">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [installedOnly, setInstalledOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [via, setVia] = useState("default");

  const all = props.result?.games ?? [];
  const games = useMemo(() => {
    const q = query.toLowerCase();
    const list = all.filter((g) => (filter === "all" || g.source === filter) && (!installedOnly || g.installed) && g.title.toLowerCase().includes(q));
    const by: Record<Sort, (a: Game, b: Game) => number> = {
      recent: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.title.localeCompare(b.title),
      name: (a, b) => a.title.localeCompare(b.title),
      hours: (a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0),
    };
    return [...list].sort(by[sort]);
  }, [all, filter, query, sort, installedOnly]);

  const selected = all.find((g) => g.id === selectedId) ?? games[0];
  useEffect(() => setVia("default"), [selected?.id]);
  const bound = props.tools.filter((t) => selected?.boundToolIds.includes(t.id));
  const pinned = props.tools.filter((t) => t.pinned && t.detected);

  const run = (p: Promise<void>) => p.catch((e) => props.onError(errorText(e)));
  const play = () => selected && run(gameLaunch(selected.id, via === "default" ? undefined : via));

  return (
    <div className="flex h-full flex-col gap-3">
      <PageHeader right={<input className="field w-64" placeholder="Search library…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search library" />}>
        Library{all.length ? ` · ${all.length}` : ""}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-[8px]">
        {SOURCES.map((s) => (
          <SmallButton key={s.id} selected={filter === s.id} onClick={() => setFilter(s.id)} className="w-28">
            {s.label}
          </SmallButton>
        ))}
        <select className="field ml-2" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="recent">Recently played</option>
          <option value="name">Name</option>
          <option value="hours">Most played</option>
        </select>
        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-steel-3">
          <input type="checkbox" checked={installedOnly} onChange={(e) => setInstalledOnly(e.target.checked)} className="accent-[var(--color-brass-3)]" />
          Installed only
        </label>
        <SmallButton className="ml-auto w-28" onClick={props.onRescan} disabled={props.loading}>
          {props.loading ? "Scanning" : "Rescan"}
        </SmallButton>
      </div>

      {pinned.length > 0 && (
        <div className="flex flex-wrap items-center gap-[8px]">
          <span className="pixel text-[10px] text-steel-3">Quick bar</span>
          {pinned.map((t) => (
            <SmallButton key={t.id} className="px-4" onClick={() => run(toolLaunch(t.id))}>
              {t.name}
            </SmallButton>
          ))}
        </div>
      )}

      {props.result?.warnings.map((w) => (
        <div key={w} className="text-[12px] text-steel-3">
          {w}
        </div>
      ))}

      <div className="flex min-h-0 flex-1 gap-4">
        <div key={`${filter}-${sort}-${installedOnly}`} className="stagger grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-[10px] overflow-y-auto p-1 pr-2">
          {games.map((g) => (
            <button
              key={g.id}
              type="button"
              title={g.title}
              onClick={() => setSelectedId(g.id)}
              onDoubleClick={() => g.installed && run(gameLaunch(g.id))}
              style={{ contentVisibility: "auto", containIntrinsicSize: "130px 230px" }}
              className={`tile well text-left ${g.id === selected?.id ? "outline-2 outline-tab" : "hover:outline-2 hover:outline-glow/55"}`}
            >
              <div className={g.installed ? "" : "opacity-45 grayscale"}>
                <Cover game={g} />
              </div>
              <div className="truncate px-2 py-1.5 text-[12px] text-bone">{g.title}</div>
            </button>
          ))}
          {props.result && !props.loading && games.length === 0 && (
            <div className="col-span-full p-4 text-steel-3">{all.length ? "No games match." : "No games found. Check Settings → Library if Steam is somewhere unusual."}</div>
          )}
          {props.loading && all.length === 0 && <div className="pixel col-span-full p-4 text-[11px] text-steel-3">Reading your Steam library…</div>}
        </div>

        {selected && (
          <section key={selected.id} className="screen-in well flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto p-3" aria-label="Game details">
            <Cover game={selected} wide />
            <div className="pixel text-[13px] leading-snug text-brass-4">{selected.title}</div>
            {selected.subtitle && <div className="-mt-2 text-[12px] text-steel-3">{selected.subtitle}</div>}
            <dl className="grid grid-cols-[100px_1fr] gap-y-1 text-[12px]">
              <dt className="text-steel-3">Playtime</dt>
              <dd>{hours(selected.playtimeMinutes)}</dd>
              <dt className="text-steel-3">Last played</dt>
              <dd>{since(selected.lastPlayed)}</dd>
              <dt className="text-steel-3">Status</dt>
              <dd>{selected.installed ? "Installed" : "Not installed"}</dd>
              <dt className="text-steel-3">Source</dt>
              <dd className="capitalize">{selected.source}</dd>
            </dl>
            <label className="text-[12px] text-steel-3">
              Launch via
              <select className="field mt-1 w-full" value={via} onChange={(e) => setVia(e.target.value)}>
                <option value="default">{selected.source === "steam" ? "Steam" : selected.source === "curseforge" ? "CurseForge app" : "Default"}</option>
                {bound.map((t) => (
                  <option key={t.id} value={t.id} disabled={!t.detected}>
                    {t.name}
                    {t.detected ? "" : " (not found)"}
                  </option>
                ))}
              </select>
            </label>
            {selected.installDir && (
              <SmallButton onClick={() => run(gameOpenFolder(selected.id))}>Open folder</SmallButton>
            )}
            {selected.source === "curseforge" && (
              <p className="text-[11px] leading-relaxed text-steel-3">PLAY opens the CurseForge app. Pick the pack there and press Play. CurseForge doesn't let other apps start one pack directly.</p>
            )}
            <div className="mt-auto">
              <PlayButton className="w-full" onClick={play} disabled={!selected.installed && via === "default"} title={selected.installed ? undefined : "Install this game in Steam first"}>
                {via === "default" ? "Play" : "Launch"}
              </PlayButton>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
