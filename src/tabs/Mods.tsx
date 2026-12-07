import { useEffect, useMemo, useState } from "react";
import { useDock } from "../hooks/useDock";
import type { Game, ModInfo, ToolInfo } from "../lib/types";
import { dockLaunch, errorText, gameLaunch, modsList, r2modmanUpdates, toolLaunch, type ModUpdate } from "../lib/backend";
import { PageHeader, PlayButton, SmallButton } from "../components/Slab";
import { DockHost } from "../components/PanelHost";

type Manager = "r2modman" | "vortex" | "rimsort";
const MANAGERS: Manager[] = ["r2modman", "vortex", "rimsort"];
const NAME: Record<Manager, string> = { r2modman: "r2modman", vortex: "Vortex", rimsort: "RimSort" };
const RIMWORLD = "steam:294100";

/** Your own names for profiles: kept in the hub only, r2modman's folders are never renamed. */
const NAMES_KEY = "hub.profileNames";
function loadNames(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(NAMES_KEY) ?? "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return {};
  }
}

/**
 * MODS: games modded with a mod manager (r2modman profiles, Vortex games), kept out of
 * the Library. Pick one to see its mods, start it modded, or open the manager docked here.
 * (Modpacks from CurseForge, Prism and Modrinth stay in the Library: they're games of their own.)
 */
export function Mods(props: { games: Game[]; tools: ToolInfo[]; canDock: boolean; suspended: boolean; onError: (m: string) => void }) {
  const { canDock, onError } = props;
  const [manager, setManager] = useState<Manager>("r2modman");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showList, setShowList] = useState(false);
  const [names, setNames] = useState<Record<string, string>>(loadNames);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const nameOf = (g: Game) => names[g.id] || g.title;
  // With your own name, the game's name moves to the second line.
  const subOf = (g: Game) => (names[g.id] ? [g.title, g.subtitle].filter(Boolean).join(" · ") : g.subtitle);
  const saveName = (id: string, text: string, original: string) => {
    const next = { ...names };
    const t = text.trim().slice(0, 80);
    if (t && t !== original) next[id] = t;
    else delete next[id];
    setNames(next);
    localStorage.setItem(NAMES_KEY, JSON.stringify(next));
    setRenaming(null);
  };
  const { dock, start, undock } = useDock("mods", canDock, NAME[manager], onError);

  const lists: Record<Manager, Game[]> = useMemo(
    () => ({
      r2modman: props.games.filter((g) => g.source === "r2modman"),
      vortex: props.games.filter((g) => g.boundToolIds.includes("vortex")),
      rimsort: props.games.filter((g) => g.id === RIMWORLD),
    }),
    [props.games],
  );
  const tool = props.tools.find((t) => t.id === manager);
  const q = query.toLowerCase();
  const list = lists[manager].filter((g) => `${nameOf(g)} ${g.title} ${g.subtitle ?? ""}`.toLowerCase().includes(q)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const selected = list.find((g) => g.id === selectedId) ?? list[0];
  const dockedManager = dock.toolId as Manager | null;
  const run = (p: Promise<unknown>) => p.catch((e) => onError(errorText(e)));

  /** Open the manager: docked in this screen on Windows, else as its own window. */
  const openManager = (m: Manager, game?: Game) => {
    if (!canDock) return run(toolLaunch(m));
    setShowList(false);
    start(() => dockLaunch(m, "mods", m === "vortex" ? game?.id : undefined));
  };

  if (dock.toolId && !showList) {
    return (
      <div className="flex h-full flex-col gap-3">
        <PageHeader
          right={
            <div className="flex gap-[8px]">
              <SmallButton className="w-28" onClick={() => setShowList(true)}>
                Mod list
              </SmallButton>
              <SmallButton className="w-28" title="Give it back its own window" onClick={undock}>
                Undock
              </SmallButton>
            </div>
          }
        >
          Mods · {dockedManager ? NAME[dockedManager] : "Mod manager"}
        </PageHeader>
        <DockHost slot="mods" hidden={props.suspended || !dock.docked} className="min-h-0 flex-1">
          {dock.docked ? "" : `Waiting for ${dockedManager ? NAME[dockedManager] : "the mod manager"} to open…`}
        </DockHost>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3">
      <PageHeader
        right={
          <div className="flex gap-[8px]">
            {dock.toolId && (
              <SmallButton className="w-36" onClick={() => setShowList(false)}>
                Back to {dockedManager ? NAME[dockedManager] : "manager"}
              </SmallButton>
            )}
            {MANAGERS.map((m) => (
              <SmallButton key={m} className="w-28" selected={manager === m} onClick={() => setManager(m)}>
                {NAME[m]}
              </SmallButton>
            ))}
          </div>
        }
      >
        Mods
      </PageHeader>

      <div className="flex min-h-0 flex-1 gap-3">
        <div className="terminal flex w-[320px] shrink-0 flex-col">
          <div className="terminal-bar">
            <span className="pixel text-[12px]">
              {manager === "r2modman" ? "Profiles" : "Games"} · {lists[manager].length}
            </span>
            <input data-search className="field ml-auto w-36" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search mods list" />
          </div>
          <ul className="stagger min-h-0 flex-1 overflow-y-auto p-1">
            {list.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  className={`track-row ${g.id === selected?.id ? "on" : ""}`}
                  onClick={() => setSelectedId(g.id)}
                  onDoubleClick={() => manager === "r2modman" && (setSelectedId(g.id), setRenaming(g.id))}
                  title={manager === "r2modman" ? "Double-click to rename" : undefined}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{nameOf(g)}</span>
                    {subOf(g) && <span className="block truncate text-[11px] text-steel-3">{subOf(g)}</span>}
                  </span>
                </button>
              </li>
            ))}
            {list.length === 0 && (
              <li className="p-3 text-[12px] text-steel-3">
                {
                  {
                    r2modman: "No r2modman profiles found. Make one in r2modman, then press Rescan in the Library.",
                    vortex: "None of your Steam games are ones Vortex supports, or Steam wasn't found.",
                    rimsort: "RimWorld wasn't found in your Steam library.",
                  }[manager]
                }
              </li>
            )}
          </ul>
        </div>

        <section className="terminal solid flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4" aria-label="Mod details">
          {!tool?.detected && <p className="text-[12px] text-steel-3">{NAME[manager]} wasn't found on this computer. Point the hub at it with Browse in Tools.</p>}
          <div className="flex flex-wrap items-center gap-[8px]">
            <SmallButton className="px-4" disabled={!tool?.detected} onClick={() => openManager(manager, manager === "vortex" ? selected : undefined)}>
              {canDock ? `Open ${NAME[manager]} here` : `Open ${NAME[manager]}`}
            </SmallButton>
            <span className="text-[11px] text-steel-3">
              {
                {
                  vortex: "Vortex opens straight on the game you picked.",
                  r2modman: "Add, update or switch mods off in r2modman.",
                  rimsort: "Sort, add or switch RimWorld mods in RimSort; the list below updates when you come back.",
                }[manager]
              }
            </span>
          </div>
          {selected && (
            <>
              <div>
                {renaming === selected.id ? (
                  <input
                    className="field w-80"
                    autoFocus
                    maxLength={80}
                    defaultValue={nameOf(selected)}
                    aria-label="Profile name"
                    placeholder={selected.title}
                    onBlur={(e) => saveName(selected.id, e.currentTarget.value, selected.title)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") {
                        e.currentTarget.value = nameOf(selected); // a late blur then changes nothing
                        setRenaming(null);
                      }
                    }}
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="pixel text-[14px] text-brass-4">{nameOf(selected)}</div>
                    {manager === "r2modman" && (
                      <button
                        type="button"
                        className="text-[11px] text-steel-3 hover:text-bone"
                        onClick={() => setRenaming(selected.id)}
                        title="Your own name for this profile (only in the hub)"
                      >
                        Rename
                      </button>
                    )}
                  </div>
                )}
                {subOf(selected) && <div className="text-[12px] text-steel-3">{subOf(selected)}</div>}
              </div>
              <PlayButton
                className="w-64"
                onClick={() => {
                  if (starting) return;
                  setStarting(true);
                  run(gameLaunch(selected.id)).finally(() => window.setTimeout(() => setStarting(false), 1500));
                }}
                disabled={starting || (!selected.installed && selected.launch.type !== "uri")}
              >
                {starting ? "Starting…" : manager === "r2modman" ? "Start modded" : "Play"}
              </PlayButton>
              <p className="text-[11px] text-steel-3">
                {
                  {
                    r2modman: "Starts the game through Steam with this profile's mods, like r2modman's Start modded.",
                    vortex: "Starts the game with whatever Vortex last deployed.",
                    rimsort: "Starts RimWorld with the mods RimSort last saved.",
                  }[manager]
                }
              </p>
              {manager !== "vortex" && <ProfileMods game={selected} onError={onError} />}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** An r2modman profile's mods (read-only: r2modman keeps track of its own switches). */
function ProfileMods({ game, onError }: { game: Game; onError: (m: string) => void }) {
  const [mods, setMods] = useState<ModInfo[] | null>(null);
  const [updates, setUpdates] = useState<ModUpdate[] | null>(null);
  useEffect(() => {
    let live = true;
    setMods(null);
    setUpdates(null);
    modsList(game.id)
      .then((m) => live && setMods(m))
      .catch((e) => onError(errorText(e)));
    // Update alerts: ask Thunderstore for each mod's newest version (r2modman profiles).
    if (game.source === "r2modman")
      r2modmanUpdates(game.id)
        .then((u) => live && setUpdates(u))
        .catch(() => live && setUpdates([]));
    return () => {
      live = false;
    };
  }, [game.id, game.source, onError]);
  const upd = new Map((updates ?? []).map((u) => [u.file, u]));
  if (!mods) return <div className="text-[12px] text-steel-3">Reading mods…</div>;
  const rim = game.id === RIMWORLD;
  return (
    <div className="flex min-h-0 flex-col gap-1">
      {game.source === "r2modman" && (
        <div className={`text-[12px] ${updates?.length ? "text-brass-4" : "text-steel-3"}`}>
          {updates === null
            ? "Checking Thunderstore for mod updates…"
            : updates.length
              ? `${updates.length} mod update${updates.length === 1 ? "" : "s"} available. Update them in r2modman (Open r2modman here).`
              : "All mods are up to date."}
        </div>
      )}
      <div className="text-[12px] text-steel-3">
        {mods.filter((m) => m.enabled).length} of {mods.length} mods on{rim ? " (active mods in load order first)" : ""}
      </div>
      <ul className="well divide-y divide-ink">
        {mods.map((m) => (
          <li key={m.file} className={`flex items-center gap-3 px-3 py-1.5 ${m.enabled ? "" : "opacity-55"}`}>
            <span className="min-w-0 flex-1 truncate text-[12px] text-bone">{m.name}</span>
            {upd.get(m.file) && (
              <span className="text-[11px] text-brass-4" title="Newer version on Thunderstore">
                {upd.get(m.file)!.installed} → {upd.get(m.file)!.latest}
              </span>
            )}
            <span className={`pixel text-[10px] ${m.enabled ? "text-ok" : "text-steel-3"}`}>{m.enabled ? "On" : "Off"}</span>
          </li>
        ))}
        {mods.length === 0 && <li className="p-3 text-[12px] text-steel-3">This profile has no mods yet.</li>}
      </ul>
    </div>
  );
}
