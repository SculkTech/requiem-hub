import { useEffect, useMemo, useState } from "react";
import type { Folder, Game, LaunchOpts, LibraryResult, ToolInfo } from "../lib/types";
import { errorText, gameLaunch, toolLaunch } from "../lib/backend";
import { SmallButton } from "../components/Slab";
import { ModsDialog } from "../components/ModsDialog";
import { Cover, isMc } from "../components/library/art";
import { DRAG, FolderTile } from "../components/library/FolderTile";
import { FavGear, GameDetails } from "../components/library/GameDetails";
import { SoundtrackList, SoundtrackTile } from "../components/library/SoundtrackList";
import { FriendsActivity } from "../components/library/FriendsActivity";
import { Splitter, useDetailsWidth } from "../components/library/Splitter";
import { coverSrc, customGameAdd, tileArtClear, tileArtGet, tileArtPick, type TileKind } from "../lib/backend";
import { DEFAULT_SHELVES, PLAY_NEXT, useUserData, type Collection, type Shelf, type ShelfSource } from "../lib/userdata";
import { CollectionsView, type CollView } from "../components/library/CollectionsView";
import { ShelvesView, type ShelfOption } from "../components/library/ShelvesView";
import { LinuxBadge } from "../components/library/LinuxBadge";
import { Dices } from "lucide-react";

type View = "grid" | "shelves" | "collections";

type Filter = "all" | "favorites" | "hidden" | "soundtracks" | "steam" | "gog" | "itch" | "heroic" | "lutris" | "minecraft" | "standalone";
const SOURCES: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "favorites", label: "Favorites" },
  { id: "steam", label: "Steam" },
  { id: "gog", label: "GOG" },
  { id: "itch", label: "itch.io" },
  { id: "heroic", label: "Heroic" },
  { id: "lutris", label: "Lutris" },
  { id: "minecraft", label: "Minecraft" },
  { id: "standalone", label: "My games" },
  { id: "soundtracks", label: "Soundtracks" },
  { id: "hidden", label: "Hidden" },
];
type Sort = "recent" | "name" | "hours";

export function Library(props: {
  result: LibraryResult | null;
  loading: boolean;
  tools: ToolInfo[];
  onRescan: () => void;
  onError: (msg: string) => void;
  folders: Folder[];
  onFolders: (f: Folder[]) => void;
  favorites: string[];
  onFavorites: (ids: string[]) => void;
  hidden: string[];
  launch: Record<string, LaunchOpts>;
  onLaunch: (gameId: string, opts: LaunchOpts | null) => void;
  os: string;
  onHidden: (ids: string[]) => void;
  /** Show this game selected when the Library opens. */
  initialSelected?: string | null;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [width, setWidth] = useDetailsWidth();
  const [folder, setFolder] = useState<string | null>(null);
  const [naming, setNaming] = useState<{
    old: string | null;
    text: string;
  } | null>(null);
  const [modsFor, setModsFor] = useState<Game | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [installedOnly, setInstalledOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(props.initialSelected ?? null);
  const [view, setView] = useUserData<View>("libraryView", "grid");
  const [collections, setCollections] = useUserData<Collection[]>("collections", []);
  const [shelves, setShelves] = useUserData<Shelf[]>("shelves", DEFAULT_SHELVES);
  const [playNext] = useUserData<string[]>("playNext", []);
  /** An open collection (its id, or "favorites" / PLAY_NEXT). */
  const [coll, setColl] = useState<string | null>(null);
  const [collName, setCollName] = useState<string | null>(null);
  const [suggest, setSuggest] = useState<string | null>(null);
  // Your pictures for collection and folder tiles.
  const [art, setArt] = useState<Record<string, string>>({});
  const [artTick, setArtTick] = useState(0);
  const artKeys = useMemo(
    () => [...collections.map((c) => `collection:${c.id}`), "collection:favorites", `collection:${PLAY_NEXT}`, ...props.folders.map((f) => `folder:${f.name}`)].join("\n"),
    [collections, props.folders],
  );
  useEffect(() => {
    let live = true;
    tileArtGet(artKeys.split("\n").filter(Boolean))
      .then((a) => live && setArt(a))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [artKeys, artTick]);
  const pickArt = (kind: TileKind, id: string) =>
    tileArtPick(kind, id)
      .then((ok) => ok && setArtTick((n) => n + 1))
      .catch((e) => props.onError(errorText(e)));
  const clearArt = (kind: TileKind, id: string) =>
    tileArtClear(kind, id)
      .then(() => setArtTick((n) => n + 1))
      .catch((e) => props.onError(errorText(e)));

  // r2modman profiles live in the Mods screen, not here.
  const all = useMemo(() => (props.result?.games ?? []).filter((g) => g.source !== "r2modman"), [props.result]);
  const searching = query.trim() !== "";
  // Like a phone's home screen: games that live in a folder show inside it, not loose
  // on the main screen. Searching looks everywhere.
  const filedAway = useMemo(() => new Set(props.folders.flatMap((f) => f.games)), [props.folders]);
  const fav = useMemo(() => new Set(props.favorites), [props.favorites]);
  const hid = useMemo(() => new Set(props.hidden), [props.hidden]);
  const inFilter = (id: Filter, g: Game) =>
    id === "hidden" ? hid.has(g.id) : !hid.has(g.id) && (id === "all" || (id === "favorites" ? fav.has(g.id) : id === "minecraft" ? isMc(g) : g.source === id));
  const shows = (g: Game) => inFilter(filter, g) && (!installedOnly || g.installed);
  // Favorites and hidden games show wherever they're filed, like a search.
  const everywhere = searching || filter === "favorites" || filter === "hidden";
  const toggleHidden = (id: string) => props.onHidden(hid.has(id) ? props.hidden.filter((h) => h !== id) : [...props.hidden, id]);
  const toggleFav = (id: string) => props.onFavorites(fav.has(id) ? props.favorites.filter((f) => f !== id) : [...props.favorites, id]);
  const byId = useMemo(() => new Map(all.map((g) => [g.id, g])), [all]);
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((g): g is Game => !!g && !hid.has(g.id));
  const collViews: CollView[] = useMemo(
    () => [
      { id: "favorites", name: "Favorites", games: pick(props.favorites), builtin: true },
      { id: PLAY_NEXT, name: "Play next", games: pick(playNext), builtin: true },
      ...collections.map((c) => ({ id: c.id, name: c.name, games: pick(c.games) })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [byId, hid, props.favorites, playNext, collections],
  );
  const openColl = coll ? collViews.find((c) => c.id === coll) : undefined;
  const games = useMemo(() => {
    const q = query.toLowerCase();
    const inFolder = folder ? new Set(props.folders.find((f) => f.name === folder)?.games ?? []) : null;
    const inColl = openColl ? new Set(openColl.games.map((g) => g.id)) : null;
    const list = all.filter(
      (g) => shows(g) && (inColl ? inColl.has(g.id) : inFolder ? inFolder.has(g.id) : everywhere || !filedAway.has(g.id)) && g.title.toLowerCase().includes(q),
    );
    const by: Record<Sort, (a: Game, b: Game) => number> = {
      recent: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.title.localeCompare(b.title),
      name: (a, b) => a.title.localeCompare(b.title),
      hours: (a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0),
    };
    return [...list].sort(by[sort]);
  }, [all, filter, query, sort, installedOnly, folder, props.folders, filedAway, everywhere, fav, hid, openColl]);
  const folderTiles =
    folder || everywhere || openColl
      ? []
      : props.folders
          .map((f) => ({
            f,
            games: f.games.map((id) => all.find((g) => g.id === id)).filter((g): g is Game => !!g && shows(g)),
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
    const taken = props.folders.some((f) => f.name.toLowerCase() === name.toLowerCase() && f.name !== naming.old);
    if (!name || taken) {
      if (taken) props.onError(`There's already a folder called "${name}".`);
      setNaming(null);
      return;
    }
    if (naming.old === null) props.onFolders([...props.folders, { name, games: [] }]);
    else props.onFolders(props.folders.map((f) => (f.name === naming.old ? { ...f, name } : f)));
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
        f.name === name ? (f.games.includes(id) ? f : { ...f, games: [...f.games, id] }) : f.name === folder ? { ...f, games: f.games.filter((g) => g !== id) } : f,
      ),
    );
  /** Drop a game on another game: make a new folder holding both, then name it. */
  const folderFrom = (a: string, b: string) => {
    if (a === b) return;
    let n = 1;
    while (props.folders.some((f) => f.name === `New folder${n > 1 ? ` ${n}` : ""}`)) n++;
    const name = `New folder${n > 1 ? ` ${n}` : ""}`;
    props.onFolders([...props.folders, { name, games: [b, a] }]);
    setNaming({ old: name, text: name });
  };
  const takeOut = (id: string) => props.onFolders(props.folders.map((f) => (f.name === folder ? { ...f, games: f.games.filter((g) => g !== id) } : f)));
  const [dropOn, setDropOn] = useState<string | null>(null);

  // Soundtracks: listed on their own, and shown with their game.
  const albums = props.result?.soundtracks ?? [];
  const listening = filter === "soundtracks";
  const shownAlbums = listening ? albums.filter((a) => a.title.toLowerCase().includes(query.toLowerCase())) : [];
  const [albumId, setAlbumId] = useState<string | null>(null);
  const album = listening ? (shownAlbums.find((a) => a.appId === albumId) ?? shownAlbums[0]) : undefined;
  // "Continue playing": the last few games you played, on the main screen only.
  const recent =
    filter === "all" && !folder && !openColl && !searching
      ? all
          .filter((g) => g.lastPlayed && !hid.has(g.id))
          .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
          .slice(0, 4)
      : [];
  const ownedIds = useMemo(() => new Set(all.map((g) => g.id)), [all]);
  // On the Collections page the game panel only opens for a game you pick from the list.
  const onCollectionsPage = view === "collections" && !coll;
  const selected = listening ? undefined : (all.find((g) => g.id === selectedId) ?? (onCollectionsPage ? undefined : games[0]));
  const pinned = props.tools.filter((t) => t.pinned && t.detected);
  const shelfOptions: ShelfOption[] = useMemo(() => {
    const visible = all.filter((g) => !hid.has(g.id));
    const inAny = new Set(collections.flatMap((c) => c.games));
    return [
      {
        src: "recent" as ShelfSource,
        name: "Recent games",
        games: visible
          .filter((g) => g.lastPlayed)
          .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
          .slice(0, 30),
      },
      { src: "playnext" as ShelfSource, name: "Play next", games: pick(playNext) },
      { src: "favorites" as ShelfSource, name: "Favorites", games: pick(props.favorites) },
      { src: "all" as ShelfSource, name: "All games", games: visible },
      { src: "installed" as ShelfSource, name: "Installed", games: visible.filter((g) => g.installed) },
      { src: "uncategorized" as ShelfSource, name: "Uncategorized", games: visible.filter((g) => !inAny.has(g.id)) },
      ...collections.map((c) => ({ src: `c:${c.id}` as ShelfSource, name: c.name, games: pick(c.games) })),
      ...props.folders.map((f) => ({ src: `f:${f.name}` as ShelfSource, name: `Folder: ${f.name}`, games: pick(f.games) })),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, hid, collections, playNext, props.favorites, props.folders, byId]);
  const playable = (g: Game) => g.installed || g.launch.type === "uri";

  /** "What should I play?": a random installed game from what's on screen (or the whole library). */
  const surprise = () => {
    const pool = (games.length ? games : all).filter((g) => g.installed && !hid.has(g.id) && g.id !== suggest);
    const pickFrom = pool.length ? pool : all.filter((g) => !hid.has(g.id));
    if (!pickFrom.length) return;
    const g = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    setSelectedId(g.id);
    setSuggest(g.id);
    window.setTimeout(() => document.querySelector(`[data-game="${CSS.escape(g.id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 50);
  };
  const suggested = suggest ? byId.get(suggest) : undefined;

  // ----- collections -----
  const openCollection = (id: string | null) => {
    setSelectedId(null);
    setFolder(null);
    setColl(id);
    setCollName(null);
  };
  const renameColl = () => {
    if (collName === null || !openColl || openColl.builtin) return setCollName(null);
    const name = collName.trim().slice(0, 48);
    if (name) setCollections(collections.map((c) => (c.id === openColl.id ? { ...c, name } : c)));
    setCollName(null);
  };
  const deleteColl = (id: string) => {
    setCollections(collections.filter((c) => c.id !== id));
    setShelves(shelves.filter((s) => s.src !== `c:${id}`));
    clearArt("collection", id);
    openCollection(null);
  };

  const run = (p: Promise<void>) => p.catch((e) => props.onError(errorText(e)));

  // Enter plays the selected game (when nothing else, like a text box or button, has focus).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const free = !el || el === document.body || el.classList.contains("slot");
      if (e.key === "Enter" && free && selected && (selected.installed || selected.launch.type === "uri")) {
        e.preventDefault();
        gameLaunch(selected.id).catch((err) => props.onError(errorText(err)));
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [selected, props]);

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
            folder && <span className="pixel px-2 text-[13px] text-brass-4">{folder}</span>
          )}
          {folder && !naming && (
            <>
              <SmallButton className="w-24" onClick={() => setNaming({ old: folder, text: folder })}>
                Rename
              </SmallButton>
              <SmallButton className="px-4" onClick={() => pickArt("folder", folder)} title="Use your own picture for this folder's tile">
                Change picture
              </SmallButton>
              {art[`folder:${folder}`] && (
                <SmallButton className="px-4" onClick={() => clearArt("folder", folder)}>
                  Reset picture
                </SmallButton>
              )}
              <SmallButton className="w-24" onClick={() => deleteFolder(folder)} title="Delete this folder (the games go back to the main screen)">
                Delete
              </SmallButton>
              <span className="text-[11px] text-steel-3">Drag a game onto Back to take it out.</span>
            </>
          )}
        </div>
      )}

      {openColl && (
        <div className="flex flex-wrap items-center gap-[8px]">
          <SmallButton className="w-24" onClick={() => openCollection(null)} title="Back">
            ◀ Back
          </SmallButton>
          {collName !== null ? (
            <input
              className="field w-56"
              autoFocus
              maxLength={48}
              value={collName}
              aria-label="Collection name"
              onFocus={(e) => e.target.select()}
              onChange={(e) => setCollName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") renameColl();
                if (e.key === "Escape") setCollName(null);
              }}
              onBlur={renameColl}
            />
          ) : (
            <span className="pixel px-2 text-[13px] text-brass-4">
              {openColl.name} <span className="text-steel-3">({openColl.games.length})</span>
            </span>
          )}
          {!openColl.builtin && collName === null && (
            <SmallButton className="w-24" onClick={() => setCollName(openColl.name)}>
              Rename
            </SmallButton>
          )}
          <SmallButton className="px-4" onClick={() => pickArt("collection", openColl.id)} title="Use your own picture for this collection's tile">
            Change picture
          </SmallButton>
          {art[`collection:${openColl.id}`] && (
            <SmallButton className="px-4" onClick={() => clearArt("collection", openColl.id)}>
              Reset picture
            </SmallButton>
          )}
          {!openColl.builtin && (
            <SmallButton className="w-24" onClick={() => deleteColl(openColl.id)} title="Delete this collection (the games stay in your library)">
              Delete
            </SmallButton>
          )}
          <span className="text-[11px] text-steel-3">Add games with the Collections chips on a game's panel.</span>
        </div>
      )}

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

      {/* Top bar: only stores you actually have games from, then sort and library actions. */}
      <nav className="top-toggles flex flex-wrap items-center gap-[6px]" aria-label="Library filters">
        {(["grid", "shelves", "collections"] as const).map((v) => (
          <SmallButton
            key={v}
            className="px-4"
            selected={view === v && !openColl}
            onClick={() => {
              openCollection(null);
              setView(v);
            }}
          >
            {{ grid: "Grid", shelves: "Shelves", collections: "Collections" }[v]}
          </SmallButton>
        ))}
        <span className="mx-1 h-6 w-px bg-[var(--ae-line)] opacity-40" aria-hidden="true" />
        {SOURCES.filter((s) => s.id === "all" || (s.id === "soundtracks" ? albums.length > 0 : all.some((g) => inFilter(s.id, g)))).map((s) => (
          <SmallButton key={s.id} className="px-4" selected={filter === s.id} onClick={() => setFilter(s.id)}>
            {s.label}
          </SmallButton>
        ))}
        <span className="mx-1 h-6 w-px bg-[var(--ae-line)] opacity-40" aria-hidden="true" />
        <select className="field w-36" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
          <option value="recent">Recent</option>
          <option value="name">A to Z</option>
          <option value="hours">Most played</option>
        </select>
        <SmallButton className="px-4" selected={installedOnly} onClick={() => setInstalledOnly(!installedOnly)} title="Only show installed games">
          Installed
        </SmallButton>
        <span className="ml-auto" />
        <SmallButton className="px-4" onClick={surprise} title="What should I play? Picks a random installed game">
          <span className="inline-flex items-center gap-1.5">
            <Dices size={15} /> Surprise me
          </span>
        </SmallButton>
        <SmallButton
          className="px-4"
          title="Add any game or program on this computer"
          onClick={() =>
            customGameAdd()
              .then((id) => {
                if (!id) return;
                setFilter("all");
                setSelectedId(id);
                props.onRescan();
              })
              .catch((e) => props.onError(errorText(e)))
          }
        >
          + Add game
        </SmallButton>
        <SmallButton className="px-4" onClick={() => setNaming({ old: null, text: "" })} title="Make a new folder (or drag one game onto another)">
          + Folder
        </SmallButton>
        <SmallButton className="px-4" onClick={props.onRescan} disabled={props.loading}>
          {props.loading ? "Scanning" : "Rescan"}
        </SmallButton>
      </nav>

      {suggested && (
        <div className="pop-in flex flex-wrap items-center gap-[8px] text-[13px] text-bone">
          <Dices size={16} className="text-brass-4" />
          How about <span className="text-brass-4">{suggested.title}</span>?
          <SmallButton className="px-4" disabled={!playable(suggested)} onClick={() => run(gameLaunch(suggested.id))}>
            Play it
          </SmallButton>
          <SmallButton className="px-4" onClick={surprise}>
            Another
          </SmallButton>
          <button type="button" className="text-[11px] text-steel-3 hover:text-bone" onClick={() => setSuggest(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-3">
        {!openColl && view === "collections" && (
          <CollectionsView
            views={collViews}
            art={art}
            collections={collections}
            onCollections={setCollections}
            onOpen={openCollection}
            onSelectGame={setSelectedId}
            selectedId={selected?.id}
          />
        )}
        {!openColl && view === "shelves" && (
          <ShelvesView
            shelves={shelves}
            onShelves={setShelves}
            options={shelfOptions}
            favorites={fav}
            selectedId={selected?.id}
            onSelect={setSelectedId}
            onPlay={(g) => playable(g) && run(gameLaunch(g.id))}
          />
        )}
        <div className={`terminal min-h-0 min-w-0 flex-1 flex-col ${!openColl && view !== "grid" ? "hidden" : "flex"}`}>
          <div className="terminal-bar">
            <span className="pixel text-[12px]">
              {openColl?.name ?? folder ?? "Library"}
              {all.length ? ` · ${folder || openColl ? games.length : all.length}` : ""}
            </span>
            <input
              data-search
              className="field ml-auto w-64"
              placeholder="Search library… ( / )"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search library"
            />
          </div>
          <div
            key={`${filter}-${sort}-${installedOnly}-${folder}-${coll}`}
            className="stagger grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-[8px] overflow-y-auto p-1 pr-2"
          >
            {folderTiles.map(({ f, games: inside }) => (
              <FolderTile
                key={`folder:${f.name}`}
                folder={f}
                games={inside}
                image={art[`folder:${f.name}`]}
                onOpen={() => pickFolder(f.name)}
                onDropGame={(id) => dropInto(f.name, id)}
              />
            ))}
            {filter === "all" && !folder && !openColl && !searching && <FriendsActivity owned={ownedIds} games={all} onPick={setSelectedId} />}
            {recent.length > 0 && (
              <div className="col-span-full mb-1">
                <div className="side-label">Continue playing</div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-[8px]">
                  {recent.map((g) => (
                    <button
                      key={`recent:${g.id}`}
                      type="button"
                      title={g.title}
                      onClick={() => setSelectedId(g.id)}
                      onDoubleClick={() => (g.installed || g.launch.type === "uri") && run(gameLaunch(g.id))}
                      className={`slot text-left ${g.id === selected?.id ? "selected" : ""}`}
                    >
                      <Cover game={g} wide />
                      <div className="truncate px-2 py-1 text-[12px] text-bone">{g.title}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {shownAlbums.map((a) => (
              <SoundtrackTile key={a.appId} album={a} selected={a.appId === album?.appId} onSelect={() => setAlbumId(a.appId)} />
            ))}
            {games.map((g) => (
              <button
                key={g.id}
                type="button"
                title={g.title}
                data-game={g.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG, g.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  // Main screen only: dropping a game on another one makes a folder.
                  if (folder || openColl || searching || !e.dataTransfer.types.includes(DRAG)) return;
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
                onDoubleClick={() => (g.installed || g.launch.type === "uri") && run(gameLaunch(g.id))}
                style={{
                  contentVisibility: "auto",
                  containIntrinsicSize: "130px 230px",
                }}
                className={`slot text-left ${dropOn === g.id ? "scale-105 outline-2 outline-brass-3" : g.id === selected?.id ? "selected" : ""}`}
              >
                <div className={`relative ${g.installed ? "" : "opacity-45 grayscale"}`}>
                  <Cover game={g} />
                  {fav.has(g.id) && <FavGear />}
                  {g.source === "steam" && <LinuxBadge appId={g.nativeId} tile />}
                </div>
                <div className="truncate px-2 py-1.5 text-[12px] text-bone">{g.title}</div>
              </button>
            ))}
            {props.result && !props.loading && games.length === 0 && folderTiles.length === 0 && shownAlbums.length === 0 && (
              <div className="col-span-full p-4 text-steel-3">
                {openColl && all.length
                  ? "No games in this collection yet. Use the Collections chips on a game's panel to add some."
                  : folder && all.length
                    ? "This folder is empty. Go back and drag games onto it."
                    : all.length
                      ? folderTiles.length
                        ? ""
                        : "No games match."
                      : "No games found. Check Settings → Library if Steam is somewhere unusual."}
              </div>
            )}
            {props.loading && all.length === 0 && <div className="pixel col-span-full p-4 text-[11px] text-steel-3">Reading your games…</div>}
          </div>
        </div>

        {(selected || album) && <Splitter width={width} onWidth={setWidth} />}
        {selected && (
          <GameDetails
            key={selected.id}
            width={width}
            game={selected}
            tools={props.tools}
            folders={props.folders}
            onFolders={props.onFolders}
            onRescan={props.onRescan}
            onError={props.onError}
            onMods={() => setModsFor(selected)}
            favorite={fav.has(selected.id)}
            onFavorite={() => toggleFav(selected.id)}
            hidden={hid.has(selected.id)}
            onHide={() => toggleHidden(selected.id)}
            soundtrack={albums.find((a) => a.gameId === selected.id)}
            launch={props.launch[selected.id]}
            onLaunch={(o) => props.onLaunch(selected.id, o)}
            os={props.os}
          />
        )}
        {album && (
          <section key={album.appId} className="screen-in terminal solid flex shrink-0 flex-col gap-3 overflow-y-auto p-3 [&>*]:shrink-0" style={{ width }} aria-label="Soundtrack">
            {album.coverPath && <img src={coverSrc(album.coverPath)} alt="" className="aspect-square w-full border border-[var(--ae-rim)] object-cover" />}
            <div className="pixel text-[14px] leading-snug text-brass-4">{album.title}</div>
            {album.gameId && (
              <SmallButton
                onClick={() => {
                  setFilter("all");
                  setSelectedId(album.gameId ?? null);
                }}
              >
                Go to game
              </SmallButton>
            )}
            <SoundtrackList album={album} />
          </section>
        )}
      </div>
      {modsFor && <ModsDialog game={modsFor} onClose={() => setModsFor(null)} onError={props.onError} />}
    </div>
  );
}
