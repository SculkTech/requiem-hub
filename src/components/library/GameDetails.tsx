import { useState } from "react";
import type { Folder, Game, ToolInfo } from "../../lib/types";
import { artClear, artPick, errorText, gameLaunch, gameOpenFolder } from "../../lib/backend";
import { PlayButton, SmallButton } from "../Slab";
import { Banner, hasCustomArt, isMc } from "./art";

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

const hours = (m?: number | null) => (!m ? "None yet" : m < 60 ? `${m} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`);
const since = (secs?: number | null) => {
  if (!secs) return "Never";
  const days = Math.floor((Date.now() / 1000 - secs) / 86400);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 60 ? `${days} days ago` : new Date(secs * 1000).toLocaleDateString();
};

/** The right-hand panel for one game: facts, launch choice, art, folders and PLAY. Key it by game id so "Launch via" resets. */
export function GameDetails({
  game,
  tools,
  folders,
  onFolders,
  onRescan,
  onError,
  onMods,
}: {
  game: Game;
  tools: ToolInfo[];
  folders: Folder[];
  onFolders: (f: Folder[]) => void;
  onRescan: () => void;
  onError: (msg: string) => void;
  onMods: () => void;
}) {
  const [via, setVia] = useState("default");
  const bound = tools.filter((t) => game.boundToolIds.includes(t.id));
  const run = (p: Promise<void>) => p.catch((e) => onError(errorText(e)));
  const play = () => run(gameLaunch(game.id, via === "default" ? undefined : via));
  const toggleIn = (name: string) =>
    onFolders(folders.map((f) => (f.name !== name ? f : { ...f, games: f.games.includes(game.id) ? f.games.filter((g) => g !== game.id) : [...f.games, game.id] })));

  return (
    <section key={game.id} className="screen-in terminal solid flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto p-3" aria-label="Game details">
      <Banner game={game} />
      <div className="pixel text-[13px] leading-snug text-brass-4">{game.title}</div>
      {game.subtitle && <div className="-mt-2 text-[12px] text-steel-3">{game.subtitle}</div>}
      <dl className="grid grid-cols-[100px_1fr] gap-y-1 text-[12px]">
        <dt className="text-steel-3">Playtime</dt>
        <dd>{hours(game.playtimeMinutes)}</dd>
        <dt className="text-steel-3">Last played</dt>
        <dd>{since(game.lastPlayed)}</dd>
        <dt className="text-steel-3">Status</dt>
        <dd>{game.installed ? "Installed" : "Not installed"}</dd>
        <dt className="text-steel-3">Source</dt>
        <dd>{SOURCE_NAME[game.source] ?? game.source}</dd>
      </dl>
      <label className="text-[12px] text-steel-3">
        Launch via
        <select className="field mt-1 w-full" value={via} onChange={(e) => setVia(e.target.value)}>
          <option value="default">{VIA_NAME[game.source] ?? "Default"}</option>
          {bound.map((t) => (
            <option key={t.id} value={t.id} disabled={!t.detected}>
              {t.name}
              {t.detected ? "" : " (not found)"}
            </option>
          ))}
        </select>
      </label>
      {game.installDir && <SmallButton onClick={() => run(gameOpenFolder(game.id))}>Open folder</SmallButton>}
      <div className="flex gap-[8px]">
        <SmallButton
          className="flex-1"
          title="Use your own picture for this game"
          onClick={() =>
            artPick(game.id)
              .then((set) => set && onRescan())
              .catch((e) => onError(errorText(e)))
          }
        >
          Change art
        </SmallButton>
        {hasCustomArt(game) && (
          <SmallButton className="flex-1" title="Go back to the normal picture" onClick={() => run(artClear(game.id).then(onRescan))}>
            Reset art
          </SmallButton>
        )}
      </div>
      {(isMc(game) || game.source === "r2modman") && (
        <SmallButton onClick={() => onMods()} title="See the mods in this pack">
          Mods
        </SmallButton>
      )}
      {game.boundToolIds.includes("vortex") && (
        <p className="text-[11px] leading-relaxed text-steel-3">
          Vortex supports this game: pick Vortex under Launch via to manage its mods (it opens straight on this game). PLAY starts the game with whatever Vortex deployed.
        </p>
      )}
      {game.source === "r2modman" && (
        <p className="text-[11px] leading-relaxed text-steel-3">
          PLAY starts the game through Steam with this profile's mods, like r2modman's Start modded. To add, update or switch off mods, open r2modman from Mods &amp; Tools, where
          it docks inside the hub.
        </p>
      )}
      {(game.source === "curseforge" || game.source === "modrinth") && (
        <p className="text-[11px] leading-relaxed text-steel-3">
          PLAY opens the {VIA_NAME[game.source]}. Pick the pack there and press Play: it doesn't let other apps start one pack directly. Prism Launcher packs start straight away.
        </p>
      )}
      {folders.length > 0 && (
        <fieldset className="text-[12px]">
          <legend className="mb-1 text-steel-3">In folders</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {folders.map((f) => (
              <label key={f.name} className="flex cursor-pointer items-center gap-1.5">
                <input type="checkbox" className="accent-[var(--color-brass-3)]" checked={f.games.includes(game.id)} onChange={() => toggleIn(f.name)} />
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
          disabled={!game.installed && via === "default" && game.launch.type !== "uri"}
          title={game.installed ? undefined : `Opens ${VIA_NAME[game.source] ?? "the store"} so you can install it`}
        >
          {via !== "default" ? "Launch" : game.installed ? "Play" : "Install"}
        </PlayButton>
      </div>
    </section>
  );
}
