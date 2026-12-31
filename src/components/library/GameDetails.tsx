import { TagEditor } from "./Tags";
import { useState } from "react";
import type { Folder, Game, LaunchOpts, Soundtrack, ToolInfo } from "../../lib/types";
import { SoundtrackList } from "./SoundtrackList";
import { AboutGame } from "./AboutGame";
import { LaunchOptions } from "./LaunchOptions";
import { DiskBox } from "./DiskBox";
import { GameNews } from "./GameNews";
import { TimeToBeat } from "./TimeToBeat";
import { WikiBox } from "./WikiBox";
import { ArtSearch } from "./ArtSearch";
import { AchievementsBox } from "./AchievementsBox";
import { PackUpdate } from "./PackUpdate";
import { ModCheckBox } from "./ModCheckBox";
import { artClear, artPick, customGameRemove, customGameRename, errorText, gameLaunch, gameOpenFolder, openInHubLink } from "../../lib/backend";
import { PlayButton, SmallButton } from "../Slab";
import { Cog } from "lucide-react";
import { Banner, hasCustomArt, isMc } from "./art";
import { CollectionChips, GameNotes, GoalBox } from "./GameExtras";
import { LinuxBadge } from "./LinuxBadge";
import { SnapshotBox } from "./SnapshotBox";
import { ProfileBox } from "./ProfileBox";

/** The favorite mark: a brass gear in the corner of a cover. */
export function FavGear() {
  return (
    <span className="fav-gear" title="Favorite" aria-hidden="true">
      <Cog size={16} strokeWidth={2.25} />
    </span>
  );
}

const SOURCE_NAME: Record<string, string> = {
  steam: "Steam",
  gog: "GOG",
  curseforge: "CurseForge",
  prism: "Prism Launcher",
  modrinth: "Modrinth App",
  r2modman: "r2modman",
  itch: "itch.io",
  heroic: "Heroic",
  standalone: "Added by you",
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
  heroic: "Heroic",
  standalone: "The game itself",
};

const hours = (m?: number | null) => (!m ? "None yet" : m < 60 ? `${m} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`);
const since = (secs?: number | null) => {
  if (!secs) return "Never";
  const days = Math.floor((Date.now() / 1000 - secs) / 86400);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 60 ? `${days} days ago` : new Date(secs * 1000).toLocaleDateString();
};

/** The right-hand panel for one game: facts, launch choice, art, folders and PLAY. Key it by game id so "Launch via" resets. */
export function GameDetails({
  width,
  game,
  tools,
  folders,
  onFolders,
  onRescan,
  onError,
  onMods,
  favorite,
  onFavorite,
  soundtrack,
  tags,
  allTags,
  onTag,
  storeTags,
  onHideStoreTag,
  hidden,
  onHide,
  launch,
  onLaunch,
  os,
}: {
  width: number;
  game: Game;
  tools: ToolInfo[];
  folders: Folder[];
  onFolders: (f: Folder[]) => void;
  onRescan: () => void;
  onError: (msg: string) => void;
  onMods: () => void;
  favorite: boolean;
  onFavorite: () => void;
  soundtrack?: Soundtrack;
  tags: string[];
  allTags: string[];
  onTag: (tag: string, on: boolean) => void;
  storeTags: string[];
  onHideStoreTag: (tag: string) => void;
  hidden: boolean;
  onHide: () => void;
  launch?: LaunchOpts;
  onLaunch: (o: LaunchOpts | null) => void;
  os: string;
}) {
  const [via, setVia] = useState("default");
  const [findArt, setFindArt] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const mine = game.source === "standalone";
  const bound = tools.filter((t) => game.boundToolIds.includes(t.id));
  const run = (p: Promise<void>) => p.catch((e) => onError(errorText(e)));
  // Instant feedback: the button says "Starting" while the game is handed off (and can't be double-pressed).
  const [starting, setStarting] = useState(false);
  const play = () => {
    if (starting) return;
    setStarting(true);
    run(gameLaunch(game.id, via === "default" ? undefined : via)).finally(() => window.setTimeout(() => setStarting(false), 1500));
  };
  const toggleIn = (name: string) =>
    onFolders(folders.map((f) => (f.name !== name ? f : { ...f, games: f.games.includes(game.id) ? f.games.filter((g) => g !== game.id) : [...f.games, game.id] })));

  const fav = (
    <button
      type="button"
      className={`fav-toggle ${favorite ? "on" : ""}`}
      onClick={onFavorite}
      aria-pressed={favorite}
      title={favorite ? "Remove from favorites" : "Add to favorites"}
      aria-label="Favorite"
    >
      <Cog size={18} strokeWidth={favorite ? 2.5 : 1.75} />
    </button>
  );
  const steamId = game.source === "steam" || game.source === "r2modman" ? game.nativeId : "";

  // Steam-style order: art, name, PLAY right away, then facts, about, music and extras.
  return (
    <section key={game.id} className="screen-in terminal solid flex shrink-0 flex-col gap-3 overflow-y-auto p-3 [&>*]:shrink-0" style={{ width }} aria-label="Game details">
      <Banner game={game} />
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {rename !== null ? (
            <input
              className="field w-full"
              autoFocus
              maxLength={100}
              value={rename}
              aria-label="Game name"
              onChange={(e) => setRename(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setRename(null);
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={() => {
                const name = rename.trim();
                setRename(null);
                if (name && name !== game.title) run(customGameRename(game.id, name).then(onRescan));
              }}
            />
          ) : (
            <div className="pixel text-[14px] leading-snug text-brass-4">{game.title}</div>
          )}
          {game.subtitle && <div className="text-[12px] text-steel-3">{game.subtitle}</div>}
          {game.source === "steam" && (
            <div className="mt-1">
              <LinuxBadge appId={game.nativeId} />
            </div>
          )}
        </div>
        {fav}
      </div>
      <div className="flex items-stretch gap-[6px]">
        <PlayButton
          className="flex-1"
          onClick={play}
          disabled={starting || (!game.installed && via === "default" && game.launch.type !== "uri")}
          title={game.installed ? undefined : `Opens ${VIA_NAME[game.source] ?? "the store"} so you can install it`}
        >
          {starting ? "Starting…" : via !== "default" ? "Launch" : game.installed ? "Play" : "Install"}
        </PlayButton>
      </div>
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
      <dl className="grid grid-cols-4 gap-[4px] text-center text-[11px]">
        {(
          [
            ["Played", hours(game.playtimeMinutes)],
            ["Last", since(game.lastPlayed)],
            ["Status", game.installed ? "Installed" : "Not installed"],
            ["From", SOURCE_NAME[game.source] ?? game.source],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="border border-[var(--ae-rim)] bg-[var(--ae-slot)] px-1 py-1.5">
            <dt className="text-steel-3">{k}</dt>
            <dd className="truncate text-bone" title={v}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <TagEditor tags={tags} known={allTags} onTag={onTag} storeTags={storeTags} onHideStoreTag={onHideStoreTag} />
      <div className="grid grid-cols-2 gap-[6px]">
        {game.installDir && <SmallButton onClick={() => run(gameOpenFolder(game.id))}>Open folder</SmallButton>}
        {steamId && (
          <SmallButton title="How well it runs on Linux and the Steam Deck (ProtonDB)" onClick={() => openInHubLink(`https://www.protondb.com/app/${steamId}`)}>
            ProtonDB
          </SmallButton>
        )}
        {(isMc(game) || game.source === "r2modman") && (
          <SmallButton onClick={() => onMods()} title="See the mods in this pack">
            Mods
          </SmallButton>
        )}
        <SmallButton onClick={onHide} title={hidden ? "Show this game in the Library again" : "Hide this game from the Library (see it again under Hidden)"}>
          {hidden ? "Unhide" : "Hide"}
        </SmallButton>
        {mine && <SmallButton onClick={() => setRename(game.title)}>Rename</SmallButton>}
        {mine && (
          <SmallButton title="Take this game out of the hub (its files stay where they are)" onClick={() => run(customGameRemove(game.id).then(onRescan))}>
            Remove
          </SmallButton>
        )}
        {([false, true] as const).map((banner) => (
          <SmallButton
            key={String(banner)}
            title={banner ? "Use your own wide picture at the top of this panel" : "Use your own picture for this game's tile"}
            onClick={() =>
              artPick(game.id, banner)
                .then((set) => set && onRescan())
                .catch((e) => onError(errorText(e)))
            }
          >
            {banner ? "Change banner" : "Change cover"}
          </SmallButton>
        ))}
        {!isMc(game) && (
          <SmallButton title="Pick a cover or banner from SteamGridDB" onClick={() => setFindArt(true)}>
            Find art online
          </SmallButton>
        )}
        {([false, true] as const)
          .filter((banner) => hasCustomArt(game, banner))
          .map((banner) => (
            <SmallButton key={`r${banner}`} title="Go back to the store's picture" onClick={() => run(artClear(game.id, banner).then(onRescan))}>
              {banner ? "Reset banner" : "Reset cover"}
            </SmallButton>
          ))}
      </div>
      {game.boundToolIds.includes("vortex") && (
        <p className="text-[11px] leading-relaxed text-steel-3">
          Vortex supports this game: manage its mods in the Mods screen (Vortex opens there, straight on this game). PLAY starts the game with whatever Vortex deployed.
        </p>
      )}
      {(game.source === "curseforge" || game.source === "modrinth") && (
        <p className="text-[11px] leading-relaxed text-steel-3">
          PLAY opens the {VIA_NAME[game.source]}. Pick the pack there and press Play: it doesn't let other apps start one pack directly. Prism Launcher packs start straight away.
        </p>
      )}
      {game.source === "modrinth" && <PackUpdate gameId={game.id} />}
      {game.source === "curseforge" && <PackUpdate gameId={game.id} app="the CurseForge app" />}
      {(game.source === "curseforge" || game.source === "modrinth" || game.source === "prism") && <ModCheckBox gameId={game.id} app={`the ${VIA_NAME[game.source]}`} />}
      {!["curseforge", "prism", "modrinth", "r2modman"].includes(game.source) && <TimeToBeat gameId={game.id} />}
      {!["curseforge", "prism", "modrinth", "r2modman"].includes(game.source) && <WikiBox game={game} />}
      <CollectionChips game={game} />
      <GoalBox game={game} />
      <GameNotes game={game} />
      {game.source === "curseforge" && <ProfileBox game={game} onError={onError} />}
      {game.source === "curseforge" && <SnapshotBox game={game} onError={onError} />}
      <LaunchOptions game={game} opts={launch} onSave={onLaunch} os={os} />
      <DiskBox game={game} />
      {steamId && <AboutGame appId={steamId} />}
      {steamId && <AchievementsBox appId={steamId} />}
      {!["curseforge", "prism", "modrinth", "r2modman"].includes(game.source) && <GameNews gameId={game.id} />}
      {soundtrack && <SoundtrackList album={soundtrack} compact />}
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
      {findArt && (
        <ArtSearch
          game={game}
          onClose={() => setFindArt(false)}
          onSet={() => {
            setFindArt(false);
            onRescan();
          }}
        />
      )}
    </section>
  );
}
