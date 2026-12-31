import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Dices, X } from "lucide-react";
import type { Folder, Game, LaunchOpts, LibraryResult, ToolInfo } from "../lib/types";
import { customGameAdd, errorText, gameLaunch, tileArtClear, tileArtGet, tileArtPick, toolLaunch, type TileKind } from "../lib/backend";
import { DEFAULT_SHELVES, PLAY_NEXT, useUserData, type Collection, type CollRule, type Shelf, type ShelfSource } from "../lib/userdata";
import { SmallButton, Toggle } from "../components/Slab";
import { ModsDialog } from "../components/ModsDialog";
import { coverUrl, isMc } from "../components/library/art";
import { setCoverAccent } from "../lib/theme";
import { GameDetails } from "../components/library/GameDetails";
import { FriendsActivity } from "../components/library/FriendsActivity";
import { Splitter, useDetailsWidth } from "../components/library/Splitter";
import { CollectionsView, type CollView } from "../components/library/CollectionsView";
import { HomeView, type ShelfOption } from "../components/library/HomeView";
import { LibrarySidebar, type Group, type SourceOpt } from "../components/library/LibrarySidebar";
import { GameTile } from "../components/library/GameTile";
import { mergeTags, useStoreTags } from "../lib/storetags";
import { allTags, SURPRISE_DEFAULT, SurpriseFilters, surpriseFits, withTag, type SurpriseFilter } from "../components/library/Tags";

/** Which launcher's games show (the dropdown under Home). */
const SOURCES: { id: string; label: string; match: (g: Game) => boolean }[] = [
  { id: "all", label: "All games", match: () => true },
  { id: "steam", label: "Steam", match: (g) => g.source === "steam" },
  { id: "gog", label: "GOG", match: (g) => g.source === "gog" },
  { id: "heroic", label: "Heroic (Epic, GOG, Amazon)", match: (g) => g.source === "heroic" },
  { id: "lutris", label: "Lutris", match: (g) => g.source === "lutris" },
  { id: "epic", label: "Epic Games", match: (g) => g.source === "epic" },
  { id: "ea", label: "EA app", match: (g) => g.source === "ea" },
  { id: "ubisoft", label: "Ubisoft Connect", match: (g) => g.source === "ubisoft" },
  { id: "battlenet", label: "Battle.net", match: (g) => g.source === "battlenet" },
  { id: "itch", label: "itch.io", match: (g) => g.source === "itch" },
  { id: "minecraft", label: "Minecraft packs", match: isMc },
  { id: "standalone", label: "Added by you", match: (g) => g.source === "standalone" },
];
/** Games a smart collection's rule lets in. */
const fitsRule = (r: CollRule, tags: Record<string, string[]>) => {
  const src = (SOURCES.find((s) => s.id === r.source) ?? SOURCES[0]).match;
  const fits = surpriseFits({ ...r, showing: false }, tags);
  return (g: Game) => src(g) && fits(g);
};
type Sort = "recent" | "name" | "hours";
const BY: Record<Sort, (a: Game, b: Game) => number> = {
  recent: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.title.localeCompare(b.title),
  name: (a, b) => a.title.localeCompare(b.title),
  hours: (a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0),
};
/** Picture key for a group's tile (collections and built-in lists share "collection:"). */
const artKeyOf = (id: string) =>
  id.startsWith("f:") ? `folder:${id.slice(2)}` : `collection:${id.startsWith("c:") ? id.slice(2) : id === "fav" ? "favorites" : id === "playnext" ? PLAY_NEXT : id}`;

/**
 * LIBRARY, laid out like Steam's: a list on the left (Home, Collections, a launcher
 * dropdown, search, folding collections) and Home on the right (What's New, Recent Games,
 * your shelves). Opening a collection, folder or search shows its games as a grid.
 * Picking a game opens its panel on the right.
 */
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
  const [width, setWidth] = useDetailsWidth();
  const [modsFor, setModsFor] = useState<Game | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [source, setSource] = useUserData<string>("librarySource", "all");
  const [installedOnly, setInstalledOnly] = useUserData<boolean>("libraryInstalledOnly", false);
  const [selectedId, setSelectedId] = useState<string | null>(props.initialSelected ?? null);
  const [page, setPage] = useState<"home" | "collections" | "group">("home");
  const [group, setGroup] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [collections, setCollections] = useUserData<Collection[]>("collections", []);
  const [shelves, setShelves] = useUserData<Shelf[]>("shelves", DEFAULT_SHELVES);
  const [playNext, setPlayNext] = useUserData<string[]>("playNext", []);
  const [suggest, setSuggest] = useState<string | null>(null);
  /** Your own labels per game ("co-op", "modded"…), hub-side only. */
  const [tags, setTags] = useUserData<Record<string, string[]>>("tags", {});
  const [surpriseBy, setSurpriseBy] = useUserData<SurpriseFilter>("surpriseFilter", SURPRISE_DEFAULT);
  const [surpriseOpen, setSurpriseOpen] = useState(false);

  const fav = useMemo(() => new Set(props.favorites), [props.favorites]);
  const hid = useMemo(() => new Set(props.hidden), [props.hidden]);
  // r2modman profiles live in the Mods screen, not here.
  const everything = useMemo(() => (props.result?.games ?? []).filter((g) => g.source !== "r2modman"), [props.result]);
  const src = SOURCES.find((s) => s.id === source) ?? SOURCES[0];
  /** What the dropdown and the Installed button let through (hidden games only in Hidden). */
  const all = useMemo(
    () => everything.filter((g) => (source === "hidden" ? hid.has(g.id) : !hid.has(g.id) && src.match(g)) && (!installedOnly || g.installed)),
    [everything, source, src, hid, installedOnly],
  );
  const byId = useMemo(() => new Map(all.map((g) => [g.id, g])), [all]);
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((g): g is Game => !!g);
  const sortName = (l: Game[]) => [...l].sort(BY.name);

  /** Steam's store tags, and those plus your own for filters and smart collections. */
  const store = useStoreTags(everything);
  const anyTags = useMemo(() => mergeTags(tags, store.tags), [tags, store.tags]);
  const tagChoices = useMemo(() => allTags(anyTags), [anyTags]);

  // ----- groups: the left list, collection tiles and shelves all come from here -----
  const groups: Group[] = useMemo(() => {
    const mine = new Set(allTags(tags).map((t) => t.toLowerCase()));
    const filed = new Set([...collections.flatMap((c) => c.games), ...props.folders.flatMap((f) => f.games)]);
    return [
      { id: "fav", name: "Favorites", games: sortName(pick(props.favorites)), kind: "builtin" as const },
      { id: "playnext", name: "Play next", games: pick(playNext), kind: "builtin" as const },
      { id: "minecraft", name: "Minecraft", games: sortName(all.filter(isMc)), kind: "builtin" as const },
      ...collections.map((c) => ({ id: `c:${c.id}`, name: c.name, games: sortName(c.rule ? all.filter(fitsRule(c.rule, anyTags)) : pick(c.games)), kind: "collection" as const })),
      ...props.folders.map((f) => ({ id: `f:${f.name}`, name: f.name, games: sortName(pick(f.games)), kind: "folder" as const })),
      ...allTags(tags).map((t) => ({ id: `t:${t}`, name: t, games: sortName(all.filter((g) => tags[g.id]?.includes(t))), kind: "tag" as const })),
      { id: "uncat", name: "Uncategorized", games: sortName(all.filter((g) => !filed.has(g.id) && !isMc(g))), kind: "builtin" as const },
      { id: "all", name: "All games", games: sortName(all), kind: "builtin" as const },
      // Store tags that at least three games share, most used first (your own tag of that name has its own group already).
      ...allTags(store.tags)
        .filter((t) => !mine.has(t.toLowerCase()))
        .map((t) => ({ id: `s:${t}`, name: t, games: sortName(all.filter((g) => store.tags[g.id]?.includes(t))), kind: "storetag" as const }))
        .filter((g) => g.games.length >= 3)
        .sort((a, b) => b.games.length - a.games.length),
    ].filter((g) => g.id !== "minecraft" || g.games.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, byId, collections, props.folders, props.favorites, playNext, tags, store.tags, anyTags]);
  const openGroup = group ? groups.find((g) => g.id === group) : undefined;
  const shelfToGroup = (s: ShelfSource) =>
    s === "favorites" ? "fav" : s === "playnext" ? "playnext" : s === "uncategorized" ? "uncat" : s === "installed" || s === "recent" ? "all" : s;
  const shelfOptions: ShelfOption[] = useMemo(
    () => [
      { src: "playnext", name: "Play next", games: groups.find((g) => g.id === "playnext")?.games ?? [] },
      { src: "favorites", name: "Favorites", games: groups.find((g) => g.id === "fav")?.games ?? [] },
      { src: "minecraft", name: "Minecraft", games: groups.find((g) => g.id === "minecraft")?.games ?? [] },
      { src: "all", name: "All games", games: all },
      { src: "installed", name: "Installed", games: all.filter((g) => g.installed) },
      { src: "uncategorized", name: "Uncategorized", games: groups.find((g) => g.id === "uncat")?.games ?? [] },
      ...groups.filter((g) => g.kind !== "builtin" && g.kind !== "storetag").map((g) => ({ src: g.id as ShelfSource, name: g.kind === "folder" ? `Folder: ${g.name}` : g.name, games: g.games })),
    ],
    [groups, all],
  );
  const recent = useMemo(
    () =>
      all
        .filter((g) => g.lastPlayed)
        .sort(BY.recent)
        .slice(0, 14),
    [all],
  );

  // ----- pictures for collection and folder tiles -----
  const [artFiles, setArtFiles] = useState<Record<string, string>>({});
  const [artTick, setArtTick] = useState(0);
  const artKeys = useMemo(() => groups.filter((g) => g.id !== "all" && g.id !== "uncat" && g.kind !== "tag" && g.kind !== "storetag").map((g) => artKeyOf(g.id)), [groups]);
  useEffect(() => {
    let live = true;
    tileArtGet(artKeys)
      .then((a) => live && setArtFiles(a))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [artKeys.join("\n"), artTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const artByGroup = useMemo(() => Object.fromEntries(groups.map((g) => [g.id, artFiles[artKeyOf(g.id)]]).filter((e) => e[1])), [groups, artFiles]);
  const pictureOf = (id: string): [TileKind, string] => (id.startsWith("f:") ? ["folder", id.slice(2)] : ["collection", artKeyOf(id).slice("collection:".length)]);
  const pickArt = (id: string) =>
    tileArtPick(...pictureOf(id))
      .then((ok) => ok && setArtTick((n) => n + 1))
      .catch((e) => props.onError(errorText(e)));
  const clearArt = (id: string) =>
    tileArtClear(...pictureOf(id))
      .then(() => setArtTick((n) => n + 1))
      .catch((e) => props.onError(errorText(e)));

  // ----- filing games -----
  const addTo = (groupId: string, gameId: string) => {
    if (groupId === "fav") !fav.has(gameId) && props.onFavorites([...props.favorites, gameId]);
    else if (groupId === "playnext") !playNext.includes(gameId) && setPlayNext([...playNext, gameId]);
    else if (groupId.startsWith("c:"))
      setCollections(collections.map((c) => (`c:${c.id}` === groupId && !c.rule && !c.games.includes(gameId) ? { ...c, games: [...c.games, gameId] } : c)));
    else if (groupId.startsWith("t:")) setTags(withTag(tags, gameId, groupId.slice(2), true));
    else if (groupId.startsWith("f:"))
      // A game lives in one folder at a time, like on a phone.
      props.onFolders(
        props.folders.map((f) =>
          `f:${f.name}` === groupId ? (f.games.includes(gameId) ? f : { ...f, games: [...f.games, gameId] }) : { ...f, games: f.games.filter((g) => g !== gameId) },
        ),
      );
  };
  const removeFrom = (groupId: string, gameId: string) => {
    if (groupId === "fav") props.onFavorites(props.favorites.filter((f) => f !== gameId));
    else if (groupId === "playnext") setPlayNext(playNext.filter((g) => g !== gameId));
    else if (groupId.startsWith("c:")) setCollections(collections.map((c) => (`c:${c.id}` === groupId ? { ...c, games: c.games.filter((g) => g !== gameId) } : c)));
    else if (groupId.startsWith("f:")) props.onFolders(props.folders.map((f) => (`f:${f.name}` === groupId ? { ...f, games: f.games.filter((g) => g !== gameId) } : f)));
    else if (groupId.startsWith("t:")) setTags(withTag(tags, gameId, groupId.slice(2), false));
  };
  const rename = (groupId: string, text: string) => {
    const name = text.trim().slice(0, 48);
    setRenaming(null);
    if (!name) return;
    if (groupId.startsWith("c:")) setCollections(collections.map((c) => (`c:${c.id}` === groupId ? { ...c, name } : c)));
    else if (groupId.startsWith("f:")) {
      const old = groupId.slice(2);
      if (props.folders.some((f) => f.name.toLowerCase() === name.toLowerCase() && f.name !== old)) return props.onError(`There's already a folder called "${name}".`);
      props.onFolders(props.folders.map((f) => (f.name === old ? { ...f, name } : f)));
      setShelves(shelves.map((s) => (s.src === groupId ? { ...s, src: `f:${name}` } : s)));
      setGroup(`f:${name}`);
    }
  };
  const remove = (groupId: string) => {
    if (groupId.startsWith("c:")) setCollections(collections.filter((c) => `c:${c.id}` !== groupId));
    else if (groupId.startsWith("f:")) props.onFolders(props.folders.filter((f) => `f:${f.name}` !== groupId));
    setShelves(shelves.filter((s) => s.src !== groupId));
    clearArt(groupId);
    goHome();
  };
  const newFolder = () => {
    let n = 1;
    while (props.folders.some((f) => f.name === `New folder${n > 1 ? ` ${n}` : ""}`)) n++;
    const name = `New folder${n > 1 ? ` ${n}` : ""}`;
    props.onFolders([...props.folders, { name, games: [] }]);
    openGroupPage(`f:${name}`);
    setRenaming(`f:${name}`);
  };

  // ----- navigation -----
  const goHome = () => {
    setPage("home");
    setGroup(null);
    setQuery("");
  };
  const openGroupPage = (id: string) => {
    setPage("group");
    setGroup(id);
    setQuery("");
    setRenaming(null);
  };
  const searching = query.trim() !== "";
  const gridGames = useMemo(() => {
    if (searching) {
      const q = query.toLowerCase();
      return all.filter((g) => g.title.toLowerCase().includes(q)).sort(BY[sort]);
    }
    return openGroup ? (group === "playnext" ? openGroup.games : [...openGroup.games].sort(BY[sort])) : [];
  }, [searching, query, all, openGroup, group, sort]);

  const selected = selectedId ? everything.find((g) => g.id === selectedId) : undefined;
  // Appearance → "Accent from the game's cover": tint the UI while a game is selected.
  const accentUrl = selected ? coverUrl(selected) : undefined;
  useEffect(() => setCoverAccent(accentUrl), [accentUrl]);
  useEffect(() => () => setCoverAccent(null), []);
  const playable = (g: Game) => g.installed || g.launch.type === "uri";
  const run = (p: Promise<void>) => p.catch((e) => props.onError(errorText(e)));
  const play = (g: Game) => (playable(g) ? run(gameLaunch(g.id)) : setSelectedId(g.id));
  const toggleHidden = (id: string) => props.onHidden(hid.has(id) ? props.hidden.filter((h) => h !== id) : [...props.hidden, id]);
  const toggleFav = (id: string) => props.onFavorites(fav.has(id) ? props.favorites.filter((f) => f !== id) : [...props.favorites, id]);
  const ownedIds = useMemo(() => new Set(everything.map((g) => g.id)), [everything]);
  const pinned = props.tools.filter((t) => t.pinned && t.detected);

  /** "What should I play?": a random game matching your Surprise me filters. */
  const surprise = () => {
    const base = surpriseBy.showing && (page === "group" || searching) ? gridGames : all;
    const fits = surpriseFits(surpriseBy, anyTags);
    const pool = base.filter((g) => fits(g) && g.id !== suggest);
    const from = pool.length ? pool : base.filter(fits);
    if (!from.length) {
      setSuggest(null);
      return props.onError("No game matches your Surprise me filters. Loosen them with the arrow next to Surprise me.");
    }
    const g = from[Math.floor(Math.random() * from.length)];
    setSelectedId(g.id);
    setSuggest(g.id);
  };
  const suggested = suggest ? everything.find((g) => g.id === suggest) : undefined;

  const sources: SourceOpt[] = [
    ...SOURCES.map((s) => ({ id: s.id, label: s.label, count: everything.filter((g) => !hid.has(g.id) && s.match(g)).length })).filter((s) => s.id === "all" || s.count > 0),
    ...(props.hidden.length ? [{ id: "hidden", label: "Hidden", count: everything.filter((g) => hid.has(g.id)).length }] : []),
  ];

  // Enter plays the selected game (when nothing else, like a text box or button, has focus).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const free = !el || el === document.body || el.classList.contains("slot");
      if (e.key === "Enter" && free && selected && playable(selected)) {
        e.preventDefault();
        gameLaunch(selected.id).catch((err) => props.onError(errorText(err)));
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [selected, props]);

  const collViews: CollView[] = groups
    .filter((g) => g.id !== "all" && g.id !== "uncat" && g.kind !== "storetag")
    .map((g) => ({ id: g.id, name: g.name, games: g.games, builtin: g.kind === "builtin" || g.kind === "tag" }));
  const editable = openGroup && openGroup.kind !== "builtin" && openGroup.kind !== "tag" && openGroup.kind !== "storetag";
  const smart = collections.find((c) => `c:${c.id}` === openGroup?.id)?.rule;
  const setRule = (p: Partial<CollRule>) => setCollections(collections.map((c) => (`c:${c.id}` === openGroup?.id && c.rule ? { ...c, rule: { ...c.rule, ...p } } : c)));

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-[8px]">
        {pinned.length > 0 && (
          <>
            <span className="pixel text-[10px] text-steel-3">Quick bar</span>
            {pinned.map((t) => (
              <SmallButton key={t.id} className="px-4" onClick={() => run(toolLaunch(t.id))}>
                {t.name}
              </SmallButton>
            ))}
          </>
        )}
        <span className="ml-auto" />
        <span className="relative inline-flex">
          <SmallButton className="px-4" onClick={surprise} title="What should I play? Picks a random game that fits your filters">
            <span className="inline-flex items-center gap-1.5">
              <Dices size={15} /> Surprise me
            </span>
          </SmallButton>
          <SmallButton className="px-2" onClick={() => setSurpriseOpen(!surpriseOpen)} title="Surprise me filters" aria-expanded={surpriseOpen} aria-label="Surprise me filters">
            <ChevronDown size={14} />
          </SmallButton>
          {surpriseOpen && <SurpriseFilters value={surpriseBy} tags={tagChoices} onChange={setSurpriseBy} onClose={() => setSurpriseOpen(false)} />}
        </span>
        <SmallButton
          className="px-4"
          title="Add any game or program on this computer"
          onClick={() =>
            customGameAdd()
              .then((id) => {
                if (!id) return;
                setSelectedId(id);
                props.onRescan();
              })
              .catch((e) => props.onError(errorText(e)))
          }
        >
          + Add game
        </SmallButton>
        <SmallButton className="px-4" onClick={newFolder} title="Make a new folder (drag games onto it in the list)">
          + Folder
        </SmallButton>
        <SmallButton className="px-4" onClick={props.onRescan} disabled={props.loading}>
          {props.loading ? "Scanning" : "Rescan"}
        </SmallButton>
      </div>

      {props.result?.warnings.map((w) => (
        <div key={w} className="text-[12px] text-steel-3">
          {w}
        </div>
      ))}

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
        <LibrarySidebar
          page={searching ? "group" : page}
          onHome={goHome}
          onCollections={() => {
            setPage("collections");
            setGroup(null);
            setQuery("");
          }}
          source={source}
          sources={sources}
          onSource={setSource}
          installedOnly={installedOnly}
          onInstalledOnly={setInstalledOnly}
          query={query}
          onQuery={setQuery}
          groups={groups}
          openGroup={page === "group" ? group : null}
          onOpenGroup={openGroupPage}
          selectedId={selected?.id}
          onSelect={setSelectedId}
          onPlay={play}
          onDropGame={addTo}
        />

        {!searching && page === "home" && (
          <HomeView
            games={all}
            recent={recent}
            shelves={shelves.filter((s) => s.src !== "recent")}
            onShelves={setShelves}
            options={shelfOptions}
            favorites={fav}
            selectedId={selected?.id}
            onSelect={setSelectedId}
            onPlay={play}
            onOpenGroup={(s) => openGroupPage(shelfToGroup(s))}
            extra={<FriendsActivity owned={ownedIds} games={everything} onPick={setSelectedId} />}
          />
        )}
        {!searching && page === "collections" && (
          <CollectionsView views={collViews} art={artByGroup} collections={collections} onCollections={setCollections} onOpen={openGroupPage} />
        )}
        {(searching || page === "group") && (
          <div className="terminal flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="terminal-bar flex-wrap">
              {renaming && openGroup ? (
                <input
                  className="field w-56"
                  autoFocus
                  maxLength={48}
                  defaultValue={openGroup.name}
                  aria-label="Name"
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") rename(openGroup.id, e.currentTarget.value);
                    if (e.key === "Escape") setRenaming(null);
                  }}
                  onBlur={(e) => rename(openGroup.id, e.currentTarget.value)}
                />
              ) : (
                <span className="pixel text-[12px]">
                  {searching ? `Search: "${query}"` : (openGroup?.name ?? "Games")} · {gridGames.length}
                </span>
              )}
              {!searching && openGroup && (
                <span className="flex flex-wrap items-center gap-[6px]">
                  {editable && !renaming && (
                    <SmallButton className="px-3" onClick={() => setRenaming(openGroup.id)}>
                      Rename
                    </SmallButton>
                  )}
                  {openGroup.id !== "all" && openGroup.id !== "uncat" && openGroup.kind !== "tag" && openGroup.kind !== "storetag" && (
                    <SmallButton className="px-3" onClick={() => pickArt(openGroup.id)} title="Use your own picture for this tile on the Collections page">
                      Picture
                    </SmallButton>
                  )}
                  {artByGroup[openGroup.id] && (
                    <SmallButton className="px-3" onClick={() => clearArt(openGroup.id)}>
                      Reset picture
                    </SmallButton>
                  )}
                  {editable && (
                    <SmallButton className="px-3" onClick={() => remove(openGroup.id)} title="Delete it (the games stay in your library)">
                      Delete
                    </SmallButton>
                  )}
                </span>
              )}
              <select className="field ml-auto w-36" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
                <option value="recent">Last played</option>
                <option value="name">Alphabetical</option>
                <option value="hours">Hours played</option>
              </select>
            </div>
            {!searching && smart && (
              <div className="flex flex-wrap items-center gap-[8px] text-[12px]">
                <span className="pixel text-[10px] text-steel-3">Smart rule</span>
                <select className="field w-44" value={smart.source} onChange={(e) => setRule({ source: e.target.value })} aria-label="Store">
                  {SOURCES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <select className="field w-48" value={smart.played} onChange={(e) => setRule({ played: e.target.value as CollRule["played"] })} aria-label="Play time">
                  <option value="any">Any play time</option>
                  <option value="never">Never played</option>
                  <option value="short">Played under 2 hours</option>
                  <option value="stale">Not played in 6 months</option>
                </select>
                <select className="field w-36" value={smart.tag} onChange={(e) => setRule({ tag: e.target.value })} aria-label="Tag">
                  <option value="">Any tag</option>
                  {[...new Set([...(smart.tag ? [smart.tag] : []), ...tagChoices])].map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <Toggle label="Installed only" checked={smart.installed} onChange={(installed) => setRule({ installed })} />
              </div>
            )}
            <div
              key={`${group}-${sort}-${source}`}
              className="stagger grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(var(--cover,140px),1fr))] gap-[10px] overflow-y-auto p-1 pr-2"
            >
              {gridGames.map((g) => (
                <div key={g.id} className="relative">
                  <GameTile game={g} fav={fav.has(g.id)} selected={g.id === selected?.id} onSelect={() => setSelectedId(g.id)} onPlay={() => play(g)} />
                  {!searching && openGroup && !smart && (editable || openGroup.kind === "tag" || group === "fav" || group === "playnext") && (
                    <button
                      type="button"
                      className="tile-remove"
                      onClick={() => removeFrom(openGroup.id, g.id)}
                      title={`Take it out of ${openGroup.name}`}
                      aria-label={`Take ${g.title} out of ${openGroup.name}`}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}
              {gridGames.length === 0 && (
                <div className="col-span-full p-4 text-[12px] text-steel-3">
                  {searching
                    ? "No games match."
                    : editable
                      ? "Nothing here yet. Drag games onto it in the list on the left, or use the Collections chips on a game's panel."
                      : "No games here."}
                </div>
              )}
            </div>
          </div>
        )}
        {props.loading && everything.length === 0 && <div className="pixel p-4 text-[11px] text-steel-3">Reading your games…</div>}
        {props.result && !props.loading && everything.length === 0 && (
          <div className="p-4 text-[12px] text-steel-3">No games found. Check Settings → Library if Steam is somewhere unusual.</div>
        )}

        {selected && <Splitter width={width} onWidth={setWidth} />}
        {selected && (
          <div className="relative flex shrink-0">
            <button type="button" className="details-close" onClick={() => setSelectedId(null)} title="Close" aria-label="Close the game panel">
              <X size={16} />
            </button>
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
              tags={tags[selected.id] ?? []}
              allTags={allTags(tags)}
              onTag={(t, on) => setTags(withTag(tags, selected.id, t, on))}
              storeTags={store.tags[selected.id] ?? []}
              onHideStoreTag={store.hide}
              hidden={hid.has(selected.id)}
              onHide={() => toggleHidden(selected.id)}
              soundtrack={props.result?.soundtracks?.find((a) => a.gameId === selected.id)}
              launch={props.launch[selected.id]}
              onLaunch={(o) => props.onLaunch(selected.id, o)}
              os={props.os}
            />
          </div>
        )}
      </div>
      {modsFor && <ModsDialog game={modsFor} onClose={() => setModsFor(null)} onError={props.onError} />}
    </div>
  );
}
