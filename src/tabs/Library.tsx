import { useMemo, useState } from "react";
import type { Folder, Game, LibraryResult, ToolInfo } from "../lib/types";
import { errorText, gameLaunch, toolLaunch } from "../lib/backend";
import { SmallButton } from "../components/Slab";
import { ModsDialog } from "../components/ModsDialog";
import { Cover, isMc } from "../components/library/art";
import { DRAG, FolderTile } from "../components/library/FolderTile";
import { GameDetails } from "../components/library/GameDetails";

type Filter = "all" | "steam" | "gog" | "itch" | "minecraft" | "r2modman";
const SOURCES: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "steam", label: "Steam" },
  { id: "gog", label: "GOG" },
  { id: "itch", label: "itch.io" },
  { id: "minecraft", label: "Minecraft" },
  { id: "r2modman", label: "r2modman" },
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

  const all = props.result?.games ?? [];
  const searching = query.trim() !== "";
  // Like a phone's home screen: games that live in a folder show inside it, not loose
  // on the main screen. Searching looks everywhere.
  const filedAway = useMemo(() => new Set(props.folders.flatMap((f) => f.games)), [props.folders]);
  const shows = (g: Game) => (filter === "all" || (filter === "minecraft" ? isMc(g) : g.source === filter)) && (!installedOnly || g.installed);
  const games = useMemo(() => {
    const q = query.toLowerCase();
    const inFolder = folder ? new Set(props.folders.find((f) => f.name === folder)?.games ?? []) : null;
    const list = all.filter((g) => shows(g) && (inFolder ? inFolder.has(g.id) : searching || !filedAway.has(g.id)) && g.title.toLowerCase().includes(q));
    const by: Record<Sort, (a: Game, b: Game) => number> = {
      recent: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || a.title.localeCompare(b.title),
      name: (a, b) => a.title.localeCompare(b.title),
      hours: (a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0),
    };
    return [...list].sort(by[sort]);
  }, [all, filter, query, sort, installedOnly, folder, props.folders, filedAway, searching]);
  const folderTiles =
    folder || searching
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

  const selected = all.find((g) => g.id === selectedId) ?? games[0];
  const pinned = props.tools.filter((t) => t.pinned && t.detected);

  const run = (p: Promise<void>) => p.catch((e) => props.onError(errorText(e)));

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
              <SmallButton className="w-24" onClick={() => deleteFolder(folder)} title="Delete this folder (the games go back to the main screen)">
                Delete
              </SmallButton>
              <span className="text-[11px] text-steel-3">Drag a game onto Back to take it out.</span>
            </>
          )}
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

      <div className="flex min-h-0 flex-1 gap-3">
        {/* AE2-style side toggles: what to show, how to sort, library actions. */}
        <aside className="side-toggles w-[118px] shrink-0 overflow-y-auto" aria-label="Library filters">
          <div className="side-label">Show</div>
          {SOURCES.map((s) => (
            <SmallButton key={s.id} selected={filter === s.id} onClick={() => setFilter(s.id)}>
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
            <SmallButton key={id} selected={sort === id} onClick={() => setSort(id)}>
              {label}
            </SmallButton>
          ))}
          <SmallButton selected={installedOnly} onClick={() => setInstalledOnly(!installedOnly)} title="Only show installed games">
            Installed
          </SmallButton>
          <div className="side-label">Library</div>
          <SmallButton onClick={() => setNaming({ old: null, text: "" })} title="Make a new folder (or drag one game onto another)">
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
            <input className="field ml-auto w-64" placeholder="Search library…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search library" />
          </div>
          <div
            key={`${filter}-${sort}-${installedOnly}-${folder}`}
            className="stagger grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-[8px] overflow-y-auto p-1 pr-2"
          >
            {folderTiles.map(({ f, games: inside }) => (
              <FolderTile key={`folder:${f.name}`} folder={f} games={inside} onOpen={() => pickFolder(f.name)} onDropGame={(id) => dropInto(f.name, id)} />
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
                  if (folder || searching || !e.dataTransfer.types.includes(DRAG)) return;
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
                <div className={g.installed ? "" : "opacity-45 grayscale"}>
                  <Cover game={g} />
                </div>
                <div className="truncate px-2 py-1.5 text-[12px] text-bone">{g.title}</div>
              </button>
            ))}
            {props.result && !props.loading && games.length === 0 && folderTiles.length === 0 && (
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
            {props.loading && all.length === 0 && <div className="pixel col-span-full p-4 text-[11px] text-steel-3">Reading your games…</div>}
          </div>
        </div>

        {selected && (
          <GameDetails
            key={selected.id}
            game={selected}
            tools={props.tools}
            folders={props.folders}
            onFolders={props.onFolders}
            onRescan={props.onRescan}
            onError={props.onError}
            onMods={() => setModsFor(selected)}
          />
        )}
      </div>
      {modsFor && <ModsDialog game={modsFor} onClose={() => setModsFor(null)} onError={props.onError} />}
    </div>
  );
}
