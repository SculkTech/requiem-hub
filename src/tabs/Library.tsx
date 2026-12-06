import { useEffect, useMemo, useState } from "react";
import {
  MINECRAFT,
  type Folder,
  type Game,
  type LibraryResult,
  type ToolInfo,
} from "../lib/types";
import {
  artClear,
  artPick,
  coverSrc,
  errorText,
  gameLaunch,
  gameOpenFolder,
  toolLaunch,
} from "../lib/backend";
import { PlayButton, SmallButton } from "../components/Slab";
import { ModsDialog } from "../components/ModsDialog";

type Filter = "all" | "steam" | "gog" | "itch" | "minecraft" | "r2modman";
const SOURCES: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "steam", label: "Steam" },
  { id: "gog", label: "GOG" },
  { id: "itch", label: "itch.io" },
  { id: "minecraft", label: "Minecraft" },
  { id: "r2modman", label: "r2modman" },
];
const isMc = (g: Game) => MINECRAFT.includes(g.source);
/** True when the cover is a picture the user picked (saved as "<id>~<time>.<ext>"). */
const hasCustomArt = (g: Game) =>
  /[\\/]art[\\/][^\\/]+~\d+\.\w+$/.test(g.coverPath ?? "");
const DRAG = "application/x-requiem-game";

/** Steam app id for store art: Steam games, and r2modman profiles of Steam games. */
const steamArtId = (g: Game) =>
  g.source === "steam" || g.source === "r2modman" ? g.nativeId : "";
const SOURCE_NAME: Record<string, string> = {
  steam: "Steam",
  gog: "GOG",
  curseforge: "CurseForge",
  prism: "Prism Launcher",
  modrinth: "Modrinth App",
  r2modman: "r2modman",
  itch: "itch.io",
};
/** What PLAY does by default, per source. */
const VIA_NAME: Record<string, string> = {
  steam: "Steam",
  gog: "GOG",
  curseforge: "CurseForge app",
  prism: "Prism Launcher",
  modrinth: "Modrinth App",
  r2modman: "r2modman",
  itch: "itch.io",
};
type Sort = "recent" | "name" | "hours";

const hours = (m?: number | null) =>
  !m
    ? "None yet"
    : m < 60
      ? `${m} min`
      : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`;
const since = (secs?: number | null) => {
  if (!secs) return "Never";
  const days = Math.floor((Date.now() / 1000 - secs) / 86400);
  return days <= 0
    ? "Today"
    : days === 1
      ? "Yesterday"
      : days < 60
        ? `${days} days ago`
        : new Date(secs * 1000).toLocaleDateString();
};

/** Local cover from Steam's cache, then Steam's CDN, then a text tile. */
function Cover({
  game,
  wide,
  mini,
}: {
  game: Game;
  wide?: boolean;
  mini?: boolean;
}) {
  const sources = useMemo(() => {
    const s: string[] = [];
    if (!wide && game.coverPath) s.push(coverSrc(game.coverPath)!);
    if (wide && game.headerPath) s.push(coverSrc(game.headerPath)!);
    if (game.coverUrl) s.push(game.coverUrl);
    if (steamArtId(game)) {
      const base = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamArtId(game)}`;
      s.push(wide ? `${base}/header.jpg` : `${base}/library_600x900.jpg`);
      if (!wide) s.push(`${base}/header.jpg`);
    }
    return s;
  }, [game, wide]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [sources]);
  const aspect = wide ? "aspect-[460/215]" : "aspect-[2/3]";
  const square = isMc(game); // modpack logos are square
  if (i >= sources.length) {
    return (
      <div
        className={`pixel flex ${aspect} w-full items-center justify-center overflow-hidden bg-well p-2 text-center text-[11px] text-steel-3`}
      >
        {mini ? "" : game.title}
      </div>
    );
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

/**
 * Detail banner: the game's own box art, centred over a blurred copy of itself.
 * (Steam's wide "header" file is sometimes an event image, like Dawn of War's rabbit.)
 */
function Banner({ game }: { game: Game }) {
  const src = useMemo(() => {
    const s: string[] = [];
    if (game.coverPath) s.push(coverSrc(game.coverPath)!);
    if (game.coverUrl) s.push(game.coverUrl);
    if (steamArtId(game))
      s.push(
        `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamArtId(game)}/library_600x900.jpg`,
      );
    return s;
  }, [game]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [src]);
  if (i >= src.length) return <Cover game={game} wide />;
  return (
    <div className="relative aspect-[460/215] w-full overflow-hidden bg-well">
      <img
        src={src[i]}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-md"
      />
      <img
        src={src[i]}
        alt=""
        onError={() => setI((n) => n + 1)}
        className={`relative mx-auto block h-full ${isMc(game) ? "p-3 object-contain" : "object-contain"}`}
      />
    </div>
  );
}

/** A folder on the "home screen": up to four covers in a 2x2 grid, like a phone. Games can be dropped on it. */
function FolderTile({
  folder,
  games,
  onOpen,
  onDropGame,
}: {
  folder: Folder;
  games: Game[];
  onOpen: () => void;
  onDropGame: (id: string) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      title={`${folder.name} · ${games.length} games`}
      onClick={onOpen}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const id = e.dataTransfer.getData(DRAG);
        if (id) onDropGame(id);
      }}
      className={`slot text-left ${over ? "scale-105 outline-2 outline-brass-3" : ""}`}
    >
      <div className="grid aspect-[2/3] grid-cols-2 grid-rows-2 gap-[3px] bg-ink p-[6px]">
        {games.slice(0, 4).map((g) => (
          <div key={g.id} className="overflow-hidden">
            <Cover game={g} mini />
          </div>
        ))}
        {games.length === 0 && (
          <div className="pixel col-span-2 row-span-2 flex items-center justify-center text-center text-[10px] text-steel-3">
            Drop games here
          </div>
        )}
      </div>
      <div className="flex items-center gap-1 truncate px-2 py-1.5 text-[12px] text-brass-4">
        <span className="truncate">{folder.name}</span>
        <span className="ml-auto text-[11px] text-steel-3">{games.length}</span>
      </div>
    </button>
  );
}

export function Library(props: {
  result: LibraryResult | null;
  loading: boolean;
  tools: ToolInfo[];
  onRescan: () => void;
  onError: (msg: string) => void;
  folders: Folder[];
  onFolders: (f: Folder[]) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [folder, setFolder] = useState<string | null>(null);
  const [naming, setNaming] = useState<{
    old: string | null;
    text: string;
  } | null>(null);
  const [modsFor, setModsFor] = useState<Game | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [installedOnly, setInstalledOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [via, setVia] = useState("default");

  const all = props.result?.games ?? [];
  const searching = query.trim() !== "";
  // Like a phone's home screen: games that live in a folder show inside it, not loose
  // on the main screen. Searching looks everywhere.
  const filedAway = useMemo(
    () => new Set(props.folders.flatMap((f) => f.games)),
    [props.folders],
  );
  const shows = (g: Game) =>
    (filter === "all" ||
      (filter === "minecraft" ? isMc(g) : g.source === filter)) &&
    (!installedOnly || g.installed);
  const games = useMemo(() => {
    const q = query.toLowerCase();
    const inFolder = folder
      ? new Set(props.folders.find((f) => f.name === folder)?.games ?? [])
      : null;
    const list = all.filter(
      (g) =>
        shows(g) &&
        (inFolder ? inFolder.has(g.id) : searching || !filedAway.has(g.id)) &&
        g.title.toLowerCase().includes(q),
    );
    const by: Record<Sort, (a: Game, b: Game) => number> = {
      recent: (a, b) =>
        (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) ||
        a.title.localeCompare(b.title),
      name: (a, b) => a.title.localeCompare(b.title),
      hours: (a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0),
    };
    return [...list].sort(by[sort]);
  }, [
    all,
    filter,
    query,
    sort,
    installedOnly,
    folder,
    props.folders,
    filedAway,
    searching,
  ]);
  const folderTiles =
    folder || searching
      ? []
      : props.folders
          .map((f) => ({
            f,
            games: f.games
              .map((id) => all.find((g) => g.id === id))
              .filter((g): g is Game => !!g && shows(g)),
          }))
          .filter((t) => t.games.length > 0 || filter === "all");

  // ----- folders -----
  // Opening or leaving a folder shows its first game on the right.
  const pickFolder = (name: string | null) => {
    setSelectedId(null);
    setFolder(name);
  };
  const saveName = () => {
    if (!naming) return;
    const name = naming.text.trim().slice(0, 48);
    const taken = props.folders.some(
      (f) =>
        f.name.toLowerCase() === name.toLowerCase() && f.name !== naming.old,
    );
    if (!name || taken) {
      if (taken) props.onError(`There's already a folder called "${name}".`);
      setNaming(null);
      return;
    }
    if (naming.old === null)
      props.onFolders([...props.folders, { name, games: [] }]);
    else
      props.onFolders(
        props.folders.map((f) => (f.name === naming.old ? { ...f, name } : f)),
      );
    // A new folder from "+ Folder" opens; a renamed one stays where you are.
    if (naming.old === null) pickFolder(name);
    else if (folder === naming.old) setFolder(name);
    setNaming(null);
  };
  const deleteFolder = (name: string) => {
    props.onFolders(props.folders.filter((f) => f.name !== name));
    setFolder(null);
  };
  /** Drop a game on a folder: it moves there (out of the folder it was dragged from). */
  const dropInto = (name: string, id: string) =>
    props.onFolders(
      props.folders.map((f) =>
        f.name === name
          ? f.games.includes(id)
            ? f
            : { ...f, games: [...f.games, id] }
          : f.name === folder
            ? { ...f, games: f.games.filter((g) => g !== id) }
            : f,
      ),
    );
  /** Drop a game on another game: make a new folder holding both, then name it. */
  const folderFrom = (a: string, b: string) => {
    if (a === b) return;
    let n = 1;
    while (
      props.folders.some((f) => f.name === `New folder${n > 1 ? ` ${n}` : ""}`)
    )
      n++;
    const name = `New folder${n > 1 ? ` ${n}` : ""}`;
    props.onFolders([...props.folders, { name, games: [b, a] }]);
    setNaming({ old: name, text: name });
  };
  const takeOut = (id: string) =>
    props.onFolders(
      props.folders.map((f) =>
        f.name === folder
          ? { ...f, games: f.games.filter((g) => g !== id) }
          : f,
      ),
    );
  const [dropOn, setDropOn] = useState<string | null>(null);

  const toggleIn = (name: string, id: string) =>
    props.onFolders(
      props.folders.map((f) =>
        f.name !== name
          ? f
          : {
              ...f,
              games: f.games.includes(id)
                ? f.games.filter((g) => g !== id)
                : [...f.games, id],
            },
      ),
    );

  const selected = all.find((g) => g.id === selectedId) ?? games[0];
  useEffect(() => setVia("default"), [selected?.id]);
  const bound = props.tools.filter((t) =>
    selected?.boundToolIds.includes(t.id),
  );
  const pinned = props.tools.filter((t) => t.pinned && t.detected);

  const run = (p: Promise<void>) => p.catch((e) => props.onError(errorText(e)));
  const play = () =>
    selected &&
    run(gameLaunch(selected.id, via === "default" ? undefined : via));

  return (
    <div className="flex h-full flex-col gap-3">
      {(folder || naming) && (
        <div className="flex flex-wrap items-center gap-[8px]">
          {folder && (
            <SmallButton
              className={`w-24 ${dropOn === "__back" ? "outline-2 outline-brass-3" : ""}`}
              onClick={() => pickFolder(null)}
              title="Back to everything (drop a game here to take it out of this folder)"
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(DRAG)) return;
                e.preventDefault();
                setDropOn("__back");
              }}
              onDragLeave={() => setDropOn(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDropOn(null);
                const id = e.dataTransfer.getData(DRAG);
                if (id) takeOut(id);
              }}
            >
              ◀ Back
            </SmallButton>
          )}
          {naming ? (
            <input
              className="field w-56"
              autoFocus
              maxLength={48}
              placeholder="Folder name"
              value={naming.text}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setNaming({ ...naming, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveName();
                if (e.key === "Escape") setNaming(null);
              }}
              onBlur={saveName}
              aria-label="Folder name"
            />
          ) : (
            folder && (
              <span className="pixel px-2 text-[13px] text-brass-4">
                {folder}
              </span>
            )
          )}
          {folder && !naming && (
            <>
              <SmallButton
                className="w-24"
                onClick={() => setNaming({ old: folder, text: folder })}
              >
                Rename
              </SmallButton>
              <SmallButton
                className="w-24"
                onClick={() => deleteFolder(folder)}
                title="Delete this folder (the games go back to the main screen)"
              >
                Delete
              </SmallButton>
              <span className="text-[11px] text-steel-3">
                Drag a game onto Back to take it out.
              </span>
            </>
          )}
        </div>
      )}

      {pinned.length > 0 && (
        <div className="flex flex-wrap items-center gap-[8px]">
          <span className="pixel text-[10px] text-steel-3">Quick bar</span>
          {pinned.map((t) => (
            <SmallButton
              key={t.id}
              className="px-4"
              onClick={() => run(toolLaunch(t.id))}
            >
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

      <div className="flex min-h-0 flex-1 gap-3">
        {/* AE2-style side toggles: what to show, how to sort, library actions. */}
        <aside
          className="side-toggles w-[118px] shrink-0 overflow-y-auto"
          aria-label="Library filters"
        >
          <div className="side-label">Show</div>
          {SOURCES.map((s) => (
            <SmallButton
              key={s.id}
              selected={filter === s.id}
              onClick={() => setFilter(s.id)}
            >
              {s.label}
            </SmallButton>
          ))}
          <div className="side-label">Sort</div>
          {(
            [
              ["recent", "Recent"],
              ["name", "A to Z"],
              ["hours", "Most played"],
            ] as [Sort, string][]
          ).map(([id, label]) => (
            <SmallButton
              key={id}
              selected={sort === id}
              onClick={() => setSort(id)}
            >
              {label}
            </SmallButton>
          ))}
          <SmallButton
            selected={installedOnly}
            onClick={() => setInstalledOnly(!installedOnly)}
            title="Only show installed games"
          >
            Installed
          </SmallButton>
          <div className="side-label">Library</div>
          <SmallButton
            onClick={() => setNaming({ old: null, text: "" })}
            title="Make a new folder (or drag one game onto another)"
          >
            + Folder
          </SmallButton>
          <SmallButton onClick={props.onRescan} disabled={props.loading}>
            {props.loading ? "Scanning" : "Rescan"}
          </SmallButton>
        </aside>

        <div className="terminal flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="terminal-bar">
            <span className="pixel text-[12px]">
              {folder ?? "Library"}
              {all.length ? ` · ${folder ? games.length : all.length}` : ""}
            </span>
            <input
              className="field ml-auto w-64"
              placeholder="Search library…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search library"
            />
          </div>
          <div
            key={`${filter}-${sort}-${installedOnly}-${folder}`}
            className="stagger grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-[8px] overflow-y-auto p-1 pr-2"
          >
            {folderTiles.map(({ f, games: inside }) => (
              <FolderTile
                key={`folder:${f.name}`}
                folder={f}
                games={inside}
                onOpen={() => pickFolder(f.name)}
                onDropGame={(id) => dropInto(f.name, id)}
              />
            ))}
            {games.map((g) => (
              <button
                key={g.id}
                type="button"
                title={g.title}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG, g.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  // Main screen only: dropping a game on another one makes a folder.
                  if (
                    folder ||
                    searching ||
                    !e.dataTransfer.types.includes(DRAG)
                  )
                    return;
                  e.preventDefault();
                  setDropOn(g.id);
                }}
                onDragLeave={() => setDropOn((d) => (d === g.id ? null : d))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropOn(null);
                  const id = e.dataTransfer.getData(DRAG);
                  if (id) folderFrom(id, g.id);
                }}
                onClick={() => setSelectedId(g.id)}
                onDoubleClick={() =>
                  (g.installed || g.launch.type === "uri") &&
                  run(gameLaunch(g.id))
                }
                style={{
                  contentVisibility: "auto",
                  containIntrinsicSize: "130px 230px",
                }}
                className={`slot text-left ${dropOn === g.id ? "scale-105 outline-2 outline-brass-3" : g.id === selected?.id ? "selected" : ""}`}
              >
                <div className={g.installed ? "" : "opacity-45 grayscale"}>
                  <Cover game={g} />
                </div>
                <div className="truncate px-2 py-1.5 text-[12px] text-bone">
                  {g.title}
                </div>
              </button>
            ))}
            {props.result &&
              !props.loading &&
              games.length === 0 &&
              folderTiles.length === 0 && (
                <div className="col-span-full p-4 text-steel-3">
                  {folder && all.length
                    ? "This folder is empty. Go back and drag games onto it."
                    : all.length
                      ? folderTiles.length
                        ? ""
                        : "No games match."
                      : "No games found. Check Settings → Library if Steam is somewhere unusual."}
                </div>
              )}
            {props.loading && all.length === 0 && (
              <div className="pixel col-span-full p-4 text-[11px] text-steel-3">
                Reading your games…
              </div>
            )}
          </div>
        </div>

        {selected && (
          <section
            key={selected.id}
            className="screen-in terminal solid flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto p-3"
            aria-label="Game details"
          >
            <Banner game={selected} />
            <div className="pixel text-[13px] leading-snug text-brass-4">
              {selected.title}
            </div>
            {selected.subtitle && (
              <div className="-mt-2 text-[12px] text-steel-3">
                {selected.subtitle}
              </div>
            )}
            <dl className="grid grid-cols-[100px_1fr] gap-y-1 text-[12px]">
              <dt className="text-steel-3">Playtime</dt>
              <dd>{hours(selected.playtimeMinutes)}</dd>
              <dt className="text-steel-3">Last played</dt>
              <dd>{since(selected.lastPlayed)}</dd>
              <dt className="text-steel-3">Status</dt>
              <dd>{selected.installed ? "Installed" : "Not installed"}</dd>
              <dt className="text-steel-3">Source</dt>
              <dd>{SOURCE_NAME[selected.source] ?? selected.source}</dd>
            </dl>
            <label className="text-[12px] text-steel-3">
              Launch via
              <select
                className="field mt-1 w-full"
                value={via}
                onChange={(e) => setVia(e.target.value)}
              >
                <option value="default">
                  {VIA_NAME[selected.source] ?? "Default"}
                </option>
                {bound.map((t) => (
                  <option key={t.id} value={t.id} disabled={!t.detected}>
                    {t.name}
                    {t.detected ? "" : " (not found)"}
                  </option>
                ))}
              </select>
            </label>
            {selected.installDir && (
              <SmallButton onClick={() => run(gameOpenFolder(selected.id))}>
                Open folder
              </SmallButton>
            )}
            <div className="flex gap-[8px]">
              <SmallButton
                className="flex-1"
                title="Use your own picture for this game"
                onClick={() =>
                  artPick(selected.id)
                    .then((set) => set && props.onRescan())
                    .catch((e) => props.onError(errorText(e)))
                }
              >
                Change art
              </SmallButton>
              {hasCustomArt(selected) && (
                <SmallButton
                  className="flex-1"
                  title="Go back to the normal picture"
                  onClick={() =>
                    run(artClear(selected.id).then(props.onRescan))
                  }
                >
                  Reset art
                </SmallButton>
              )}
            </div>
            {(isMc(selected) || selected.source === "r2modman") && (
              <SmallButton
                onClick={() => setModsFor(selected)}
                title="See the mods in this pack"
              >
                Mods
              </SmallButton>
            )}
            {selected.boundToolIds.includes("vortex") && (
              <p className="text-[11px] leading-relaxed text-steel-3">
                Vortex supports this game: pick Vortex under Launch via to manage its mods (it opens straight on this game). PLAY starts the game with whatever Vortex deployed.
              </p>
            )}
            {selected.source === "r2modman" && (
              <p className="text-[11px] leading-relaxed text-steel-3">
                PLAY starts the game through Steam with this profile's mods,
                like r2modman's Start modded. To add, update or switch off mods,
                open r2modman from Mods &amp; Tools, where it docks inside the
                hub.
              </p>
            )}
            {(selected.source === "curseforge" ||
              selected.source === "modrinth") && (
              <p className="text-[11px] leading-relaxed text-steel-3">
                PLAY opens the {VIA_NAME[selected.source]}. Pick the pack there
                and press Play: it doesn't let other apps start one pack
                directly. Prism Launcher packs start straight away.
              </p>
            )}
            {props.folders.length > 0 && (
              <fieldset className="text-[12px]">
                <legend className="mb-1 text-steel-3">In folders</legend>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {props.folders.map((f) => (
                    <label
                      key={f.name}
                      className="flex cursor-pointer items-center gap-1.5"
                    >
                      <input
                        type="checkbox"
                        className="accent-[var(--color-brass-3)]"
                        checked={f.games.includes(selected.id)}
                        onChange={() => toggleIn(f.name, selected.id)}
                      />
                      {f.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="mt-auto">
              <PlayButton
                className="w-full"
                onClick={play}
                disabled={
                  !selected.installed &&
                  via === "default" &&
                  selected.launch.type !== "uri"
                }
                title={
                  selected.installed
                    ? undefined
                    : `Opens ${VIA_NAME[selected.source] ?? "the store"} so you can install it`
                }
              >
                {via !== "default"
                  ? "Launch"
                  : selected.installed
                    ? "Play"
                    : "Install"}
              </PlayButton>
            </div>
          </section>
        )}
      </div>
      {modsFor && (
        <ModsDialog
          game={modsFor}
          onClose={() => setModsFor(null)}
          onError={props.onError}
        />
      )}
    </div>
  );
}
