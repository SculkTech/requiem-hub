import { useMemo, useState } from "react";
import type { Game, SourceKind } from "../lib/types";
import { MOCK_GAMES, MOCK_TOOLS } from "../lib/mock";
import { openUrl } from "../lib/backend";
import { PageHeader, PlayButton, SmallButton } from "../components/Slab";

const SOURCES: { id: SourceKind | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "steam", label: "Steam" },
  { id: "gog", label: "GOG" },
  { id: "curseforge", label: "CurseForge" },
];

const hours = (m?: number) => (m === undefined ? "-" : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`);

function Cover({ game }: { game: Game }) {
  const [failed, setFailed] = useState(false);
  if (game.source === "steam" && !failed) {
    return (
      <img
        src={`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.nativeId}/header.jpg`}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="block aspect-[460/215] w-full object-cover"
      />
    );
  }
  return (
    <div className="pixel flex aspect-[460/215] w-full items-center justify-center bg-well p-2 text-center text-[11px] text-steel-3">{game.title}</div>
  );
}

export function Library() {
  const [filter, setFilter] = useState<SourceKind | "all">("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(MOCK_GAMES[0].id);
  const [via, setVia] = useState("default");

  const games = useMemo(
    () => MOCK_GAMES.filter((g) => (filter === "all" || g.source === filter) && g.title.toLowerCase().includes(query.toLowerCase())),
    [filter, query],
  );
  const selected = MOCK_GAMES.find((g) => g.id === selectedId) ?? MOCK_GAMES[0];
  const tools = MOCK_TOOLS.filter((t) => selected.boundToolIds.includes(t.id));

  const play = () => {
    if (selected.launch.type === "uri") openUrl(selected.launch.uri);
  };

  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader right={<input className="field w-64" placeholder="Search library…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search library" />}>
        Library
      </PageHeader>

      <div className="flex gap-[8px]">
        {SOURCES.map((s) => (
          <SmallButton key={s.id} selected={filter === s.id} onClick={() => setFilter(s.id)} className="w-28">
            {s.label}
          </SmallButton>
        ))}
        <span className="ml-auto self-center text-[12px] text-steel-3">Sample data. Your real Steam library arrives in step 2.</span>
      </div>

      <div className="flex min-h-0 flex-1 gap-4">
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-[10px] overflow-y-auto pr-2">
          {games.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedId(g.id)}
              onDoubleClick={() => g.launch.type === "uri" && openUrl(g.launch.uri)}
              className={`well group text-left ${g.id === selected.id ? "outline-2 outline-tab" : "hover:outline-2 hover:outline-glow/55"}`}
            >
              <div className={g.installed ? "" : "opacity-50 grayscale"}>
                <Cover game={g} />
              </div>
              <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                <span className="truncate text-[12px] text-bone">{g.title}</span>
                <span className="tag shrink-0">{g.source === "curseforge" ? "CF" : g.source}</span>
              </div>
            </button>
          ))}
          {games.length === 0 && <div className="text-steel-3">No games match.</div>}
        </div>

        {/* Details panel: the brass PLAY is this screen's one main action */}
        <section className="well flex w-[300px] shrink-0 flex-col gap-3 p-3" aria-label="Game details">
          <Cover game={selected} />
          <div className="pixel text-[13px] leading-snug text-brass-4">{selected.title}</div>
          <dl className="grid grid-cols-2 gap-y-1 text-[12px]">
            <dt className="text-steel-3">Playtime</dt>
            <dd>{hours(selected.playtimeMinutes)}</dd>
            <dt className="text-steel-3">Status</dt>
            <dd>{selected.installed ? "Installed" : "Not installed"}</dd>
            <dt className="text-steel-3">Source</dt>
            <dd className="capitalize">{selected.source}</dd>
          </dl>
          <label className="text-[12px] text-steel-3">
            Launch via
            <select className="field mt-1 w-full" value={via} onChange={(e) => setVia(e.target.value)}>
              <option value="default">Default ({selected.source === "steam" ? "Steam" : "launcher"})</option>
              {tools.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-auto">
            <PlayButton className="w-full" onClick={play} disabled={!selected.installed} title={selected.installed ? undefined : "Install this game first"}>
              Play
            </PlayButton>
          </div>
        </section>
      </div>
    </div>
  );
}
