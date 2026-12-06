import { useEffect, useMemo, useState } from "react";
import { useDock } from "../hooks/useDock";
import type { Game, ModInfo, ToolInfo } from "../lib/types";
import { dockLaunch, errorText, gameLaunch, modsList, toolLaunch } from "../lib/backend";
import { PageHeader, PlayButton, SmallButton } from "../components/Slab";
import { DockHost } from "../components/PanelHost";

type Manager = "r2modman" | "vortex";
const NAME: Record<Manager, string> = { r2modman: "r2modman", vortex: "Vortex" };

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
  const { dock, start, undock } = useDock("mods", canDock, NAME[manager], onError);

  const lists: Record<Manager, Game[]> = useMemo(
    () => ({
      r2modman: props.games.filter((g) => g.source === "r2modman"),
      vortex: props.games.filter((g) => g.boundToolIds.includes("vortex")),
    }),
    [props.games],
  );
  const tool = props.tools.find((t) => t.id === manager);
  const q = query.toLowerCase();
  const list = lists[manager].filter((g) => `${g.title} ${g.subtitle ?? ""}`.toLowerCase().includes(q)).sort((a, b) => a.title.localeCompare(b.title));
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
            {(["r2modman", "vortex"] as const).map((m) => (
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
            <input className="field ml-auto w-36" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search mods list" />
          </div>
          <ul className="stagger min-h-0 flex-1 overflow-y-auto p-1">
            {list.map((g) => (
              <li key={g.id}>
                <button type="button" className={`track-row ${g.id === selected?.id ? "on" : ""}`} onClick={() => setSelectedId(g.id)}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{g.title}</span>
                    {g.subtitle && <span className="block truncate text-[11px] text-steel-3">{g.subtitle}</span>}
                  </span>
                </button>
              </li>
            ))}
            {list.length === 0 && (
              <li className="p-3 text-[12px] text-steel-3">
                {manager === "r2modman"
                  ? "No r2modman profiles found. Make one in r2modman, then press Rescan in the Library."
                  : "None of your Steam games are ones Vortex supports, or Steam wasn't found."}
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
              {manager === "vortex" ? "Vortex opens straight on the game you picked." : "Add, update or switch mods off in r2modman."}
            </span>
          </div>
          {selected && (
            <>
              <div>
                <div className="pixel text-[14px] text-brass-4">{selected.title}</div>
                {selected.subtitle && <div className="text-[12px] text-steel-3">{selected.subtitle}</div>}
              </div>
              <PlayButton className="w-64" onClick={() => run(gameLaunch(selected.id))} disabled={!selected.installed && selected.launch.type !== "uri"}>
                {manager === "r2modman" ? "Start modded" : "Play"}
              </PlayButton>
              <p className="text-[11px] text-steel-3">
                {manager === "r2modman"
                  ? "Starts the game through Steam with this profile's mods, like r2modman's Start modded."
                  : "Starts the game with whatever Vortex last deployed."}
              </p>
              {manager === "r2modman" && <ProfileMods game={selected} onError={onError} />}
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
  useEffect(() => {
    setMods(null);
    modsList(game.id)
      .then(setMods)
      .catch((e) => onError(errorText(e)));
  }, [game.id, onError]);
  if (!mods) return <div className="text-[12px] text-steel-3">Reading mods…</div>;
  return (
    <div className="flex min-h-0 flex-col gap-1">
      <div className="text-[12px] text-steel-3">
        {mods.filter((m) => m.enabled).length} of {mods.length} mods on
      </div>
      <ul className="well divide-y divide-ink">
        {mods.map((m) => (
          <li key={m.file} className={`flex items-center gap-3 px-3 py-1.5 ${m.enabled ? "" : "opacity-55"}`}>
            <span className="min-w-0 flex-1 truncate text-[12px] text-bone">{m.name}</span>
            <span className={`pixel text-[10px] ${m.enabled ? "text-ok" : "text-steel-3"}`}>{m.enabled ? "On" : "Off"}</span>
          </li>
        ))}
        {mods.length === 0 && <li className="p-3 text-[12px] text-steel-3">This profile has no mods yet.</li>}
      </ul>
    </div>
  );
}
