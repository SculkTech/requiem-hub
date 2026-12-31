// Thin wrapper over Tauri IPC. When the UI runs in a plain browser (npm run dev without
// Tauri), it falls back to sample data so the look can be previewed anywhere.
import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import type { AppConfig, LaunchOpts, Look, Detection, LibraryResult, ModInfo, Soundtrack, SystemInfo, ToolInfo, WishDeal } from "./types";
import { MOCK_GAMES, MOCK_MY_MUSIC, MOCK_SOUNDTRACKS, MOCK_TOOLS } from "./mock";

export const DEFAULT_LOOK: Look = {
  background: "gear",
  background_file: "",
  background_dim: 40,
  glass: "mica",
  font: "",
  text_scale: 100,
  corners: "rounded",
  panel_opacity: 80,
  blur: 18,
  compact: false,
  cover_size: 140,
  quick_animations: false,
  title: "",
  subtitle: "",
  accent_from_cover: false,
};

export const DEFAULT_CONFIG: AppConfig = {
  schema_version: 1,
  first_run_completed: false,
  browser: { mode: "builtin", firefox_path: "", custom_path: "", profile_dir: "", apply_user_chrome: true, close_with_hub: false },
  market: { enabled: true, source: "itad", region: "US", allow_direct_endpoints: false, default_subview: "unified" },
  discord: { enabled: true, drawer: true, rich_presence: true, show_game_name: true, app_id: "1579302704759705720" },
  ui: {
    theme: "deadlock",
    reduce_motion: false,
    animated_background: true,
    nav_default: "library",
    discord_width: 420,
    sidebar_collapsed: false,
    nav_order: ["library", "market", "mods", "tools", "music", "stats", "gallery", "browser", "community", "settings", "discord", "pop", "full", "couch"],
    nav_hidden: [],
    custom_colors: { background: "#0d0a14", panel: "#42434b", accent: "#8e6ad6", action: "#d0a044", text: "#d6d0bd" },
    look: DEFAULT_LOOK,
    hotkey: "Ctrl+Shift+R",
  },
  library: {
    steam: { enabled: true, root_override: "", userdata_id: "" },
    gog: { enabled: true },
    curseforge: { enabled: true, instances_dir: "" },
    r2modman: { enabled: true, data_dir: "" },
    itch: { enabled: true },
    heroic: { enabled: true },
    lutris: { enabled: true },
    folders: [],
    favorites: [],
    custom: [],
    launch: {},
    hidden: [],
  },
  tools: {},
  backups: { target: "", folders: [], keep: 5, last_run: 0 },
};

export const inTauri = () => {
  try {
    return isTauri();
  } catch {
    return false;
  }
};

/** Rust errors arrive as { code, message }. */
export function errorText(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

let previewConfig: AppConfig = structuredClone(DEFAULT_CONFIG);

export async function configGet(): Promise<AppConfig> {
  if (!inTauri()) return previewConfig;
  return invoke<AppConfig>("config_get");
}

/** Saves the whole config. Rust merges it into config.toml and keeps unknown keys. */
export async function configSet(cfg: AppConfig): Promise<AppConfig> {
  if (!inTauri()) return (previewConfig = structuredClone(cfg));
  return invoke<AppConfig>("config_set", { config: cfg });
}

export async function systemInfo(): Promise<SystemInfo> {
  if (!inTauri()) return { os: "preview", sessionType: "unknown", appVersion: "0.0.34", configPath: "(browser preview: nothing saved)", regionGuess: "US" };
  return invoke<SystemInfo>("system_info");
}

export async function libraryScan(): Promise<LibraryResult> {
  if (!inTauri()) return { games: MOCK_GAMES, soundtracks: MOCK_SOUNDTRACKS, steamRoot: null, accountId: null, warnings: ["Browser preview: sample games"] };
  return invoke<LibraryResult>("library_scan");
}

export async function gameLaunch(gameId: string, toolId?: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("game_launch", { gameId, toolId: toolId ?? null });
}

/** A game the hub started has closed: how long it ran. */
export async function onGameSession(cb: (s: { gameId: string; secs: number }) => void): Promise<() => void> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<{ gameId: string; secs: number }>("game:session", (e) => cb(e.payload));
}
export type DiskUse = { game: number; snapshots: number; snapshotCount: number };
export async function gameDisk(gameId: string): Promise<DiskUse> {
  if (!inTauri()) return { game: 42_000_000_000, snapshots: 1_200_000_000, snapshotCount: 4 };
  return invoke("game_disk", { gameId });
}
export async function snapshotsPurge(gameId: string): Promise<void> {
  if (inTauri()) return invoke("snapshots_purge", { gameId });
}
export async function prefixOpen(gameId: string): Promise<void> {
  if (inTauri()) return invoke("prefix_open", { gameId });
}
export async function prefixWinetricks(gameId: string): Promise<void> {
  if (inTauri()) return invoke("prefix_winetricks", { gameId });
}
export async function gameOpenFolder(gameId: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("game_open_folder", { gameId });
}

export async function toolsList(): Promise<ToolInfo[]> {
  if (!inTauri()) return MOCK_TOOLS;
  return invoke<ToolInfo[]>("tools_list");
}
export async function toolLaunch(toolId: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("tool_launch", { toolId });
}
export async function toolBrowse(toolId: string): Promise<ToolInfo[]> {
  if (!inTauri()) return MOCK_TOOLS;
  return invoke<ToolInfo[]>("tool_browse", { toolId });
}
export async function toolSet(toolId: string, patch: { enabled?: boolean; pinned?: boolean; clearPath?: boolean }): Promise<ToolInfo[]> {
  if (!inTauri()) return MOCK_TOOLS;
  return invoke<ToolInfo[]>("tool_set", { toolId, enabled: patch.enabled ?? null, pinned: patch.pinned ?? null, clearPath: patch.clearPath ?? null });
}

/** Opens a store page / link per the browser mode (hub Firefox, or default browser when disabled). */
export async function browserOpen(url?: string): Promise<void> {
  if (!inTauri()) {
    if (url) window.open(url, "_blank", "noopener");
    return;
  }
  return invoke("browser_open", { url: url ?? null });
}

export async function wizardDetectAll(): Promise<Detection> {
  if (!inTauri()) {
    return {
      steamFound: true,
      steamRoot: "~/.local/share/Steam",
      steamGames: MOCK_GAMES.length,
      firefox: { found: true, flavor: "native", path: "/usr/bin/firefox" },
      tools: MOCK_TOOLS,
      sessionType: "wayland",
      regionGuess: "US",
    };
  }
  return invoke<Detection>("wizard_detect_all");
}
export async function wizardFinish(cfg: AppConfig): Promise<AppConfig> {
  if (!inTauri()) return (previewConfig = { ...structuredClone(cfg), first_run_completed: true });
  return invoke<AppConfig>("wizard_finish", { config: cfg });
}

/** Opens allow-listed URLs (discord://, community links) with the OS handler. */
export async function openUrl(url: string): Promise<void> {
  if (!inTauri()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const { openUrl: open } = await import("@tauri-apps/plugin-opener");
  await open(url);
}

export function coverSrc(path?: string | null): string | undefined {
  if (!path) return undefined;
  return inTauri() ? convertFileSrc(path) : path;
}

export type PanelName = "discord" | "browser" | "steam" | "gog" | "itch" | "spotify" | "applemusic" | "ytmusic" | "bandcamp" | "soundcloud" | "community";

/** Place a mounted web panel over a rectangle (CSS px, relative to this window). */
export async function panelShow(name: PanelName, r: { x: number; y: number; w: number; h: number }): Promise<void> {
  if (!inTauri()) return;
  return invoke("panel_show", { name, ...r });
}
export async function panelHide(name: PanelName): Promise<void> {
  if (!inTauri()) return;
  return invoke("panel_hide", { name });
}
/** Address bar ("home" = the panel's start page). Returns the URL opened. */
export async function panelGo(name: PanelName, address: string): Promise<string> {
  if (!inTauri()) return address;
  return invoke<string>("panel_go", { name, address });
}
export async function panelNav(name: PanelName, action: "back" | "forward" | "reload"): Promise<void> {
  if (!inTauri()) return;
  return invoke("panel_nav", { name, action });
}

/** Label of the hub window this UI runs in ("main", "hub-2", ...). */
async function windowLabel(): Promise<string> {
  if (!inTauri()) return "main";
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow().label;
}

/** Calls back with every page this window's `name` panel loads. */
export async function onPanelUrl(name: PanelName, cb: (url: string) => void): Promise<() => void> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const mine = `p-${name}-${await windowLabel()}`;
  return listen<{ label: string; url: string }>("panel:url", (e) => {
    if (e.payload.label === mine) cb(e.payload.url);
  });
}

/** Pop a screen out into its own window (for a second monitor). */
export async function windowSplit(tab: string): Promise<void> {
  if (!inTauri()) {
    window.open(`${location.pathname}?solo=${tab}`, "_blank");
    return;
  }
  return invoke("window_split", { tab });
}

export async function windowFullscreen(on?: boolean): Promise<boolean> {
  if (!inTauri()) {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
    return !!document.fullscreenElement;
  }
  return invoke<boolean>("window_fullscreen", { on: on ?? null });
}

/** Mods inside a Minecraft modpack (CurseForge, Prism or Modrinth). */
export async function modsList(gameId: string): Promise<ModInfo[]> {
  if (!inTauri())
    return [
      { file: "jei.jar", name: "Just Enough Items", enabled: true, sizeBytes: 1_200_000 },
      { file: "sodium.jar", name: "Sodium", enabled: false, sizeBytes: 900_000 },
    ];
  return invoke<ModInfo[]>("mods_list", { gameId });
}
export async function rimworldModlists(): Promise<string[]> {
  if (!inTauri()) return ["Vanilla+", "Big colony"];
  return invoke("rimworld_modlists");
}
export async function rimworldModlistApply(name: string): Promise<void> {
  if (inTauri()) return invoke("rimworld_modlist_apply", { name });
}
export async function hellforgeInfo(): Promise<{ mods: string[]; profiles: string[] }> {
  if (!inTauri()) return { mods: ["hell-forge", "hellforge-editor", "vanilla-plus"], profiles: ["default"] };
  return invoke("hellforge_info");
}
export async function hellforgeSdk(): Promise<void> {
  if (inTauri()) return invoke("hellforge_sdk");
}
export async function modSet(gameId: string, file: string, enabled: boolean): Promise<ModInfo[]> {
  if (!inTauri()) return modsList(gameId);
  return invoke<ModInfo[]>("mod_set", { gameId, file, enabled });
}
export async function modsOpenFolder(gameId: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("mods_open_folder", { gameId });
}

/** The user's Steam wishlist with current prices. */
export async function marketSpecials(): Promise<WishDeal[]> {
  if (!inTauri()) return (await marketWishlist()).map((d, i) => ({ ...d, store: i % 2 ? "gog" : "steam", compare: undefined }));
  return invoke("market_specials");
}
export async function marketWishlist(): Promise<WishDeal[]> {
  if (!inTauri()) {
    const sp = (shop: string, amount: number, regular: number, url = true) => ({
      shop,
      price: "$" + amount.toFixed(2),
      amount,
      regular: "$" + regular.toFixed(2),
      cut: Math.round((1 - amount / regular) * 100),
      url: url ? "https://isthereanydeal.com/" : null,
    });
    const low = (amount: number) => ({ ...sp("All-time low", amount, amount, false), regular: null, cut: 0 });
    return [
      {
        id: "steam:233860",
        title: "Kenshi",
        store: "steam",
        price: "$14.99",
        original: "$29.99",
        discountPct: 50,
        url: "https://store.steampowered.com/app/233860/",
        deck: 2,
        tags: ["Open World", "Survival", "RPG"],
        compare: { id: "kenshi", steam: sp("Steam", 14.99, 29.99), gog: sp("GOG", 11.99, 29.99), best: sp("Fanatical", 10.49, 29.99), allTimeLow: low(8.99), stores: 6 },
      },
      {
        id: "steam:427520",
        title: "Factorio",
        store: "steam",
        price: "$35.00",
        discountPct: 0,
        url: "https://store.steampowered.com/app/427520/",
        deck: 3,
        tags: ["Automation", "Base Building", "Strategy"],
        compare: { id: "factorio", steam: sp("Steam", 35, 35), gog: sp("GOG", 35, 35), best: sp("Steam", 35, 35), allTimeLow: low(35), stores: 2 },
      },
      { id: "steam:1", title: "No key game", store: "steam", price: "$9.99", discountPct: 0, url: "https://store.steampowered.com/" },
    ];
  }
  return invoke<WishDeal[]>("market_wishlist");
}

export async function gogWishlist(): Promise<WishDeal[]> {
  if (!inTauri())
    return [
      {
        id: "gog:1207658924",
        title: "The Witcher 3: Wild Hunt",
        store: "gog",
        price: "$7.99",
        original: "$39.99",
        discountPct: 80,
        url: "https://www.gog.com/",
        tags: [],
        compare: {
          id: "witcher3",
          steam: { shop: "Steam", price: "$9.99", amount: 9.99, regular: "$39.99", cut: 75, url: null },
          gog: { shop: "GOG", price: "$7.99", amount: 7.99, regular: "$39.99", cut: 80, url: null },
          best: { shop: "GOG", price: "$7.99", amount: 7.99, regular: "$39.99", cut: 80, url: null },
          allTimeLow: { shop: "All-time low", price: "$7.99", amount: 7.99, regular: null, cut: 0, url: null },
          stores: 5,
        },
      },
    ];
  return invoke<WishDeal[]>("gog_wishlist");
}
export type Bundle = { id: number; title: string; store: string; url: string; expiry: number | null; price: string; games: number; wanted: string[] };
export async function dealBundles(games: [string, string][]): Promise<Bundle[]> {
  if (!inTauri()) {
    const day = 86400;
    const now = Date.now() / 1000;
    return [
      {
        id: 1,
        title: "Strategy Essentials Bundle",
        store: "Humble Bundle",
        url: "https://www.humblebundle.com/",
        expiry: now + 4 * day,
        price: "$12.00",
        games: 8,
        wanted: ["Kenshi"],
      },
      {
        id: 2,
        title: "Build Your Own Survival Bundle",
        store: "Fanatical",
        url: "https://www.fanatical.com/",
        expiry: now + 11 * day,
        price: "$4.99",
        games: 3,
        wanted: ["Kenshi", "The Witcher 3: Wild Hunt"],
      },
    ].filter(() => games.length > 0);
  }
  return invoke<Bundle[]>("deal_bundles", { games });
}
/** Web links clicked inside Discord: the hub opens them in its own Browser tab. */
/** Why other stores' prices are missing after the last wishlist load ("" = fine). */
export async function itadStatus(): Promise<string> {
  if (!inTauri()) return "";
  return invoke<string>("itad_status").catch(() => "");
}
export async function onHubOpen(cb: (url: string) => void): Promise<() => void> {
  if (!inTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const me = await windowLabel();
  return listen<{ window: string; url: string }>("hub:open", (e) => {
    if (e.payload.window === me) cb(e.payload.url);
  });
}

// ---------- snap-dock (Windows): a tool's own window held over a box in Mods & Tools ----------
export interface DockState {
  toolId: string | null;
  docked: boolean;
  waiting: boolean;
  /** The tool stopped responding and was undocked. */
  frozen: boolean;
}
const NO_DOCK: DockState = { toolId: null, docked: false, waiting: false, frozen: false };

export async function dockLaunch(toolId: string, slot: DockSlot = "tools", gameId?: string): Promise<DockState> {
  if (!inTauri()) return NO_DOCK;
  return invoke<DockState>("dock_launch", { toolId, slot, gameId });
}
/** Where a docked window lives: Mods & Tools, or the Browser tab. */
export type DockSlot = "tools" | "browser" | "mods" | "music";
export async function dockPoll(slot: DockSlot): Promise<DockState> {
  if (!inTauri()) return NO_DOCK;
  return invoke<DockState>("dock_poll", { slot });
}
export async function dockPlace(slot: DockSlot, r: { x: number; y: number; w: number; h: number } | null): Promise<void> {
  if (!inTauri()) return;
  return invoke("dock_place", { slot, x: r?.x ?? 0, y: r?.y ?? 0, w: r?.w ?? 0, h: r?.h ?? 0, visible: r !== null });
}
/** Recent docking events (program, process, window class), to explain a failed dock. */
export async function dockLog(): Promise<string[]> {
  if (!inTauri()) return ["[    0.0s] (docking log is only kept in the desktop app)"];
  return invoke<string[]>("dock_log");
}
export async function dockUndock(slot: DockSlot): Promise<DockState> {
  if (!inTauri()) return NO_DOCK;
  return invoke<DockState>("dock_undock", { slot });
}
/** Start your own browser (optionally at a link) docked in the Browser tab. */
export async function browserDock(url?: string): Promise<DockState> {
  if (!inTauri()) return NO_DOCK;
  return invoke<DockState>("browser_dock", { url: url ?? null });
}
/** Pick the browser program to dock. Returns the saved config. */
export async function browserPick(): Promise<AppConfig> {
  if (!inTauri()) return DEFAULT_CONFIG;
  return invoke<AppConfig>("browser_pick");
}

// ---------- custom art ----------
/** Pick a picture file for a game. True if one was set (then rescan to show it). */
/** Pick your own cover (tile) or banner (details panel) picture for a game. */
export async function artPick(gameId: string, banner = false): Promise<boolean> {
  if (!inTauri()) return false;
  return invoke<boolean>("art_pick", { gameId, banner });
}
/** A cover or banner on SteamGridDB. */
export type OnlineArt = { url: string; thumb: string; author: string };
export async function artSearch(gameId: string, banner: boolean, query?: string): Promise<OnlineArt[]> {
  if (!inTauri())
    return Array.from({ length: 10 }, (_, i) => {
      const [w, h] = banner ? [480, 155] : [200, 300];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="hsl(${i * 36} 35% 32%)"/><text x="50%" y="50%" fill="#fff" text-anchor="middle" font-size="22">Sample ${i + 1}</text></svg>`;
      const url = `data:image/svg+xml,${encodeURIComponent(svg)}#${i}`;
      return { url, thumb: url, author: `Artist ${i + 1}` };
    });
  return invoke<OnlineArt[]>("art_search", { gameId, banner, query: query ?? null });
}
export async function artDownload(gameId: string, banner: boolean, url: string): Promise<void> {
  if (inTauri()) return invoke("art_download", { gameId, banner, url });
}
export async function artClear(gameId: string, banner = false): Promise<void> {
  if (!inTauri()) return;
  return invoke("art_clear", { gameId, banner });
}

/**
 * Use Steam's own UI font (Motiva Sans) straight from your Steam install.
 * The hub doesn't ship the font; without Steam it falls back to Arial, like Steam does.
 */
export async function loadSteamFont(): Promise<boolean> {
  if (!inTauri()) return false;
  const files = await invoke<[number, string][]>("steam_fonts");
  const faces = await Promise.all(
    files.map(([weight, path]) => new FontFace("Motiva Sans", `url("${convertFileSrc(path)}")`, { weight: String(weight) }).load().catch(() => null)),
  );
  faces.forEach((f) => f && document.fonts.add(f));
  return faces.some(Boolean);
}

export interface AppInfo {
  description: string;
  genres: string[];
  developers: string[];
  released?: string | null;
  screenshots: [string, string][];
}

/** Steam store details for a game (description, genres, screenshots). Null when offline or not on Steam. */
export async function steamAppInfo(appId: string): Promise<AppInfo | null> {
  if (!inTauri()) return null;
  return invoke<AppInfo>("steam_app_info", { appId }).catch(() => null);
}

/** Add a game of your own: opens a file picker for its program. Returns the new game's id. */
export async function customGameAdd(): Promise<string | null> {
  if (!inTauri()) return null;
  return invoke<string | null>("custom_game_add");
}
export async function customGameRename(id: string, title: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("custom_game_rename", { id, title });
}
export async function customGameRemove(id: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("custom_game_remove", { id });
}

/** Start Spotify and dock it in the Music screen (Windows). */
export async function spotifyDock(): Promise<DockState> {
  if (!inTauri()) return NO_DOCK;
  return invoke<DockState>("spotify_dock");
}

export interface BackupReport {
  games?: number | null;
  gameBytes: number;
  folders: number;
  folderBytes: number;
  hubBytes?: number | null;
  warnings: string[];
}
/** Settings → Backups. Each returns the updated settings. */
export async function backupTargetPick(): Promise<AppConfig | null> {
  if (!inTauri()) return null;
  return invoke<AppConfig>("backup_target_pick");
}
export async function backupFolderAdd(): Promise<AppConfig | null> {
  if (!inTauri()) return null;
  return invoke<AppConfig>("backup_folder_add");
}
export async function backupFolderRemove(name: string): Promise<AppConfig | null> {
  if (!inTauri()) return null;
  return invoke<AppConfig>("backup_folder_remove", { name });
}
/** Back up now (can take a few minutes with many games). */
export async function backupRun(): Promise<BackupReport> {
  if (!inTauri()) return { games: null, gameBytes: 0, folders: 0, folderBytes: 0, warnings: ["Backups run in the desktop app."] };
  return invoke<BackupReport>("backup_run");
}

export interface ModUpdate {
  file: string;
  name: string;
  installed: string;
  latest: string;
}
/** Mods in an r2modman profile that have a newer version on Thunderstore. */
export async function r2modmanUpdates(gameId: string): Promise<ModUpdate[]> {
  if (!inTauri()) return [];
  return invoke<ModUpdate[]>("r2modman_updates", { gameId });
}
/** A Modrinth App pack's update as [installed, newest], or null when it's up to date. */
export async function packUpdate(gameId: string): Promise<[string, string] | null> {
  if (!inTauri()) return null;
  return invoke<[string, string] | null>("pack_update", { gameId }).catch(() => null);
}

// ---------- Steam Web API ----------
export type NewsItem = { title: string; url: string | null; date: number; feed: string; summary: string };
export type Achievement = { name: string; description: string; icon: string | null; unlocked: boolean; unlockedAt: number };
export type Achievements = { total: number; unlocked: number; items: Achievement[] };
export type Friend = { name: string; avatar: string | null; game: string | null; gameId: string | null; status: string; profile: string | null; steamid?: string | null };

/** News for any game (non-Steam games use the Steam game with the same name). */
export async function gameNews(gameId: string): Promise<NewsItem[]> {
  if (!inTauri())
    return [
      {
        title: "Patch 1.5.2: performance and bug fixes",
        url: null,
        date: Date.now() / 1000 - 86400 * 2,
        feed: "Community Announcements",
        summary: "Fixed a crash when loading old saves. Pawns path around fire faster. Many small fixes.",
      },
      {
        title: "Roadmap for next year",
        url: null,
        date: Date.now() / 1000 - 86400 * 20,
        feed: "Community Announcements",
        summary: "Here's what we're working on: new biomes, better modding tools and more.",
      },
    ];
  return invoke<NewsItem[]>("game_news", { gameId });
}
export async function steamAchievements(appId: string): Promise<Achievements> {
  if (!inTauri())
    return {
      total: 4,
      unlocked: 2,
      items: [
        { name: "Colonist", description: "Survive one year.", icon: null, unlocked: true, unlockedAt: Date.now() / 1000 - 3600 },
        { name: "Tamer", description: "Tame an animal.", icon: null, unlocked: true, unlockedAt: Date.now() / 1000 - 86400 },
        { name: "Spaceship", description: "Launch the ship.", icon: null, unlocked: false, unlockedAt: 0 },
        { name: "Hidden achievement", description: "Hidden achievement", icon: null, unlocked: false, unlockedAt: 0 },
      ],
    };
  return invoke<Achievements>("steam_achievements", { appId });
}
export async function steamFriends(): Promise<Friend[]> {
  if (!inTauri())
    return [
      { name: "MaliceRising", avatar: null, game: "RimWorld", gameId: "294100", status: "online", profile: null, steamid: "1" },
      { name: "DukeOFools", avatar: null, game: "Deep Rock Galactic", gameId: "548430", status: "online", profile: null, steamid: "2" },
      { name: "iago1097", avatar: null, game: null, gameId: null, status: "away", profile: null, steamid: "3" },
    ];
  return invoke<Friend[]>("steam_friends");
}
/** Your own API keys, kept in the system password store. The page only learns whether each is saved. */
export type KeyKind = "steam" | "itad" | "curseforge" | "nexus" | "igdb" | "steamgriddb";
/** Achievements across the Steam games you've played (needs a Steam key). */
export type AchievementTotals = { unlocked: number; total: number; games: number; perfect: number; byApp: Record<string, [number, number]>; sinceCount: number };
/** `since`: unix seconds; sinceCount counts achievements unlocked after it (Year in review). */
export async function steamAchievementTotals(appIds: string[], since?: number): Promise<AchievementTotals> {
  if (!inTauri()) return { unlocked: 412, total: 1386, games: 38, perfect: 3, byApp: { "294100": [57, 70], "548430": [44, 44], "394360": [12, 56] }, sinceCount: 87 };
  return invoke<AchievementTotals>("steam_achievement_totals", { appIds, since });
}

/** Save text (a CSV) where the user picks. False if they cancel. */
export async function saveTextFile(name: string, text: string): Promise<boolean> {
  if (!inTauri()) return true;
  return invoke<boolean>("save_csv", { name, text });
}

/** Ad and tracker blockers for the built-in browser (Windows). */
export type BrowserExt = { id: string; name: string; about: string; installed: boolean; version: string | null };
const MOCK_EXTS: BrowserExt[] = [
  { id: "ubol", name: "uBlock Origin Lite", about: "Blocks ads, trackers and annoyances.", installed: true, version: "2026.1201.0" },
  { id: "privacybadger", name: "Privacy Badger", about: "Learns to block invisible trackers (by the EFF).", installed: false, version: null },
];
export async function browserExtList(): Promise<BrowserExt[]> {
  if (!inTauri()) return MOCK_EXTS;
  return invoke<BrowserExt[]>("browser_ext_list");
}
export async function browserExtSet(id: string, on: boolean): Promise<BrowserExt[]> {
  if (!inTauri()) return MOCK_EXTS.map((e) => (e.id === id ? { ...e, installed: on, version: on ? "1.0" : null } : e));
  return invoke<BrowserExt[]>("browser_ext_set", { id, on });
}

/** Where each key comes from: yours (Settings), built into this copy, or none. */
export type KeySource = "mine" | "builtin" | "none";
export async function keysStatus(): Promise<Record<KeyKind, KeySource>> {
  if (!inTauri()) return { steam: "builtin", itad: "mine", curseforge: "none", nexus: "none", igdb: "mine", steamgriddb: "none" };
  return invoke<Record<KeyKind, KeySource>>("keys_status");
}
export async function keySet(kind: KeyKind, key: string): Promise<boolean> {
  if (!inTauri()) return key.length > 0;
  return invoke<boolean>("key_set", { kind, key });
}

/** Ask the hub to open a link in its own Browser tab (or the system browser, per Settings). */
export function openInHubLink(url: string) {
  window.dispatchEvent(new CustomEvent("hub-open", { detail: url }));
}

// ---------- screenshots ----------
export type Shot = { path: string; thumb: string | null; taken: number };
export type ShotGroup = { appId: string; title: string; gameId: string | null; dir: string; shots: Shot[] };
export async function screenshotsList(): Promise<ShotGroup[]> {
  if (!inTauri()) {
    const pic = (n: number) => `https://picsum.photos/seed/rq${n}/1280/720`;
    const mk = (seed: number, count: number) => Array.from({ length: count }, (_, i) => ({ path: pic(seed + i), thumb: null, taken: Date.now() / 1000 - (seed + i) * 3600 }));
    return [
      { appId: "294100", title: "RimWorld", gameId: "steam:294100", dir: "", shots: mk(1, 7) },
      { appId: "548430", title: "Deep Rock Galactic", gameId: "steam:548430", dir: "", shots: mk(20, 3) },
      { appId: "1234567890", title: "", gameId: null, dir: "", shots: mk(40, 2) },
    ];
  }
  return invoke<ShotGroup[]>("screenshots_list");
}
export async function screenshotsOpenFolder(dir: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("screenshots_open_folder", { dir });
}

export type ProtonInfo = { protons: { name: string; path: string; wine: boolean }[]; steamPicks: Record<string, string>; wrappers: string[] };
export async function protonList(): Promise<ProtonInfo> {
  if (!inTauri())
    return {
      protons: [
        { name: "GE-Proton10-25", path: "", wine: false },
        { name: "Proton 10.0", path: "", wine: false },
        { name: "Wine (system)", path: "", wine: true },
        { name: "wine-ge-8-26 (Lutris)", path: "", wine: true },
      ],
      steamPicks: { "294100": "proton_experimental" },
      wrappers: ["gamemoderun", "mangohud", "gamescope"],
    };
  return invoke<ProtonInfo>("proton_list");
}
/** The Linux switches as a line for Steam's own launch options. */
export async function steamLaunchLine(opts: LaunchOpts): Promise<string> {
  if (!inTauri()) return [opts.gamescope && "gamescope -f -W 2560 -H 1440 --", opts.gamemode && "gamemoderun", opts.mangohud && "mangohud", "%command%"].filter(Boolean).join(" ");
  return invoke<string>("steam_launch_line", { opts });
}

// ---------- self-update ----------
export type UpdateInfo = { current: string; available: string | null; notes: string | null };
export async function updateCheck(): Promise<UpdateInfo> {
  if (!inTauri()) return { current: "0.0.17", available: null, notes: null };
  return invoke<UpdateInfo>("update_check");
}
export async function updateInstall(): Promise<void> {
  if (!inTauri()) return;
  return invoke("update_install");
}

// ---------- hub data backup, mod snapshots, screenshots, friends, ProtonDB, tile pictures ----------
export async function hubSettingsBackups(): Promise<string[]> {
  if (!inTauri()) return ["2026-12-07_09-30-00", "2026-12-01_21-10-44"];
  return invoke<string[]>("hub_settings_backups");
}
/** Pick a backup folder (another drive or computer) and restore its newest hub backup. False = cancelled. */
export async function hubSettingsRestorePick(): Promise<boolean> {
  if (!inTauri()) return false;
  return invoke<boolean>("hub_settings_restore_pick");
}
export async function autostartGet(): Promise<boolean> {
  if (!inTauri()) return false;
  return invoke<boolean>("autostart_get");
}
export async function autostartSet(on: boolean): Promise<boolean> {
  if (!inTauri()) return on;
  return invoke<boolean>("autostart_set", { on });
}
export async function hubSettingsRestore(name: string): Promise<void> {
  if (inTauri()) await invoke("hub_settings_restore", { name });
}
export async function hubSettingsBackup(): Promise<number> {
  if (!inTauri()) return 123_456;
  return invoke<number>("hub_settings_backup");
}
const previewSnaps: Record<string, string[]> = {};
export async function modSnapshotList(gameId: string): Promise<string[]> {
  if (!inTauri()) return previewSnaps[gameId] ?? ["2026-12-01_20-14-03"];
  return invoke<string[]>("mod_snapshot_list", { gameId });
}
export async function modSnapshotTake(gameId: string): Promise<string[]> {
  if (!inTauri()) {
    const stamp = new Date().toISOString().slice(0, 19).replace("T", "_").replaceAll(":", "-");
    return (previewSnaps[gameId] = [stamp, ...(previewSnaps[gameId] ?? ["2026-12-01_20-14-03"])].slice(0, 5));
  }
  return invoke<string[]>("mod_snapshot_take", { gameId });
}
export async function modSnapshotRestore(gameId: string, name: string): Promise<string[]> {
  if (!inTauri()) return modSnapshotTake(gameId);
  return invoke<string[]>("mod_snapshot_restore", { gameId, name });
}
const previewProfiles: Record<string, string[]> = {};
export async function modProfileList(gameId: string): Promise<string[]> {
  if (!inTauri()) return (previewProfiles[gameId] ??= ["Co-op with friends", "Vanilla+"]);
  return invoke<string[]>("mod_profile_list", { gameId });
}
export async function modProfileSave(gameId: string, name: string): Promise<string[]> {
  if (!inTauri()) {
    const l = await modProfileList(gameId);
    return (previewProfiles[gameId] = [...new Set([...l, name])].sort((a, b) => a.localeCompare(b)));
  }
  return invoke<string[]>("mod_profile_save", { gameId, name });
}
export async function modProfileSwitch(gameId: string, name: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("mod_profile_switch", { gameId, name });
}
export async function modProfileDelete(gameId: string, name: string): Promise<string[]> {
  if (!inTauri()) return (previewProfiles[gameId] = (await modProfileList(gameId)).filter((n) => n !== name));
  return invoke<string[]>("mod_profile_delete", { gameId, name });
}
export type SteamCollection = { id: string; name: string; apps: number[]; dynamic: boolean };
export async function steamCollections(): Promise<SteamCollection[]> {
  if (!inTauri())
    return [
      { id: "uc-1", name: "Co-op nights", apps: [892970, 1966720, 548430], dynamic: false },
      { id: "favorite", name: "Favorites (Steam)", apps: [294100, 1145360], dynamic: false },
      { id: "uc-2", name: "Great on Deck", apps: [], dynamic: true },
      { id: "uc-3", name: "Soulslikes", apps: [1245620, 374320], dynamic: false },
    ];
  return invoke<SteamCollection[]>("steam_collections");
}
export type ModCheck = { known: number; total: number; updates: ModUpdate[]; missing: [string, string][]; clashes: [string, string][] };
export async function modCheck(gameId: string): Promise<ModCheck> {
  if (!inTauri()) {
    await new Promise((r) => setTimeout(r, 400));
    return {
      known: 142,
      total: 156,
      updates: [
        { file: "create-1.20.1-0.5.1.f.jar", name: "Create", installed: "0.5.1.f", latest: "0.5.1.j" },
        { file: "jei-1.20.1-forge-15.2.0.27.jar", name: "Just Enough Items", installed: "15.2.0.27", latest: "15.20.0.106" },
      ],
      missing: [["Curios API", "Artifacts"]],
      clashes: [["Embeddium", "OptiFine"]],
    };
  }
  return invoke<ModCheck>("mod_check", { gameId });
}
// ---------- Mod Organizer 2 / Wabbajack / Bethesda load order ----------
export type Mo2Instance = {
  dir: string;
  name: string;
  game: string;
  gameDir: string;
  modsDir: string;
  downloadsDir: string;
  profiles: string[];
  profile: string;
  exe: string | null;
  kind: string;
  modsEnabled: number;
  modsTotal: number;
  executables: string[];
};
export type PluginRow = { name: string; active: boolean; master: boolean; light: boolean; masters: string[]; warnings: string[]; notes: string[] };
export type Overlap = { winner: string; loser: string; files: number; example: string };
export type LoadOrder = { plugins: PluginRow[]; overlaps: Overlap[]; loot: boolean; source: string };
export type WabbajackProgress = {
  name: string;
  version: string;
  archives: number;
  archivesDone: number;
  downloadBytes: number;
  downloadBytesDone: number;
  files: number;
  filesDone: number;
};
const PREVIEW_MO2: Mo2Instance[] = [
  {
    dir: "C:\\Nolvus\\Instances\\Nolvus Ascension\\MODS",
    name: "Nolvus Ascension",
    game: "Skyrim Special Edition",
    gameDir: "C:\\Nolvus\\Instances\\Nolvus Ascension\\STOCK GAME",
    modsDir: "",
    downloadsDir: "",
    profiles: ["Nolvus Ascension"],
    profile: "Nolvus Ascension",
    exe: "ModOrganizer.exe",
    kind: "Nolvus",
    modsEnabled: 2241,
    modsTotal: 2262,
    executables: ["Nolvus Ascension", "LOOT", "SSEEdit"],
  },
  {
    dir: "D:\\Wabbajack\\Lorerim",
    name: "Lorerim",
    game: "Skyrim Special Edition",
    gameDir: "",
    modsDir: "",
    downloadsDir: "",
    profiles: ["Lorerim", "Lorerim - Performance"],
    profile: "Lorerim",
    exe: "ModOrganizer.exe",
    kind: "",
    modsEnabled: 1630,
    modsTotal: 1688,
    executables: ["SKSE", "LOOT"],
  },
];
const PREVIEW_ORDER: LoadOrder = {
  source: "Mod Organizer profile",
  loot: true,
  plugins: [
    { name: "Skyrim.esm", active: true, master: true, light: false, masters: [], warnings: [], notes: [] },
    { name: "Update.esm", active: true, master: true, light: false, masters: ["Skyrim.esm"], warnings: [], notes: [] },
    { name: "Dawnguard.esm", active: true, master: true, light: false, masters: ["Skyrim.esm", "Update.esm"], warnings: [], notes: [] },
    { name: "unofficial skyrim special edition patch.esp", active: true, master: true, light: false, masters: ["Skyrim.esm"], warnings: [], notes: [] },
    { name: "SkyUI_SE.esp", active: true, master: false, light: false, masters: ["Skyrim.esm"], warnings: [], notes: [] },
    {
      name: "Immersive Armors.esp",
      active: true,
      master: false,
      light: false,
      masters: ["Skyrim.esm", "Dawnguard.esm"],
      warnings: ["LOOT: this version should be cleaned with SSEEdit v4.1.5."],
      notes: [],
    },
    {
      name: "Patch - Old Armor Mod.esp",
      active: true,
      master: false,
      light: true,
      masters: ["Skyrim.esm", "OldArmorMod.esp"],
      warnings: ["Needs OldArmorMod.esp, which isn't active."],
      notes: [],
    },
    {
      name: "Alternate Start - Live Another Life.esp",
      active: true,
      master: false,
      light: false,
      masters: ["Skyrim.esm"],
      warnings: [],
      notes: ["Use the Skyrim Special Edition version of this mod."],
    },
    { name: "Off Mod.esp", active: false, master: false, light: false, masters: ["Skyrim.esm"], warnings: [], notes: [] },
  ],
  overlaps: [
    { winner: "Skyrim 202X", loser: "Noble Skyrim", files: 1243, example: "textures/architecture/whiterun/wrwoodplank01.dds" },
    { winner: "Cathedral Landscapes", loser: "Skyrim 202X", files: 318, example: "textures/landscape/grass/grass01.dds" },
  ],
};
export async function mo2List(): Promise<Mo2Instance[]> {
  if (!inTauri()) return PREVIEW_MO2;
  return invoke<Mo2Instance[]>("mo2_list");
}
export async function mo2Add(): Promise<Mo2Instance[]> {
  if (!inTauri()) return PREVIEW_MO2;
  return invoke<Mo2Instance[]>("mo2_add");
}
export async function mo2Forget(dir: string): Promise<Mo2Instance[]> {
  if (!inTauri()) return PREVIEW_MO2;
  return invoke<Mo2Instance[]>("mo2_forget", { dir });
}
export async function mo2Launch(dir: string, run?: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("mo2_launch", { dir, run: run ?? null });
}
export async function mo2Details(dir: string, profile: string): Promise<LoadOrder> {
  if (!inTauri()) return PREVIEW_ORDER;
  return invoke<LoadOrder>("mo2_details", { dir, profile });
}
export async function bethesdaLoadOrder(gameId: string): Promise<LoadOrder> {
  if (!inTauri()) return { ...PREVIEW_ORDER, overlaps: [], source: "The game's plugins.txt (also what Vortex uses)" };
  return invoke<LoadOrder>("bethesda_load_order", { gameId });
}
export async function lootOpen(gameId: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("loot_open", { gameId });
}
export async function mo2NexusUpdates(dir: string, profile: string): Promise<ModUpdate[]> {
  if (!inTauri())
    return [
      { file: "SkyUI", name: "SkyUI", installed: "5.2", latest: "5.2.1" },
      { file: "Engine Fixes", name: "SSE Engine Fixes", installed: "6.1.1", latest: "7.0.4" },
    ];
  return invoke<ModUpdate[]>("mo2_nexus_updates", { dir, profile });
}
export async function wabbajackPick(dir: string): Promise<WabbajackProgress | null> {
  if (!inTauri()) return wabbajackProgress(dir);
  return invoke<WabbajackProgress | null>("wabbajack_pick", { dir });
}
export async function wabbajackProgress(dir: string): Promise<WabbajackProgress | null> {
  if (!inTauri())
    return dir.includes("Lorerim")
      ? { name: "Lorerim", version: "4.0.3", archives: 1912, archivesDone: 1503, downloadBytes: 342e9, downloadBytesDone: 281e9, files: 412000, filesDone: 160000 }
      : null;
  return invoke<WabbajackProgress | null>("wabbajack_progress", { dir });
}
export async function screenshotCopy(path: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("screenshot_copy", { path });
}
export async function screenshotDelete(path: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("screenshot_delete", { path });
}
/** Steam app ids a friend owns. */
export async function steamOwnedOf(steamid: string): Promise<string[]> {
  if (!inTauri()) return ["294100", "548430", "553850", "394360"];
  return invoke<string[]>("steam_owned_of", { steamid });
}
export type ProtonTier = "platinum" | "gold" | "silver" | "bronze" | "borked" | "native" | "";
export async function protondbTiers(appIds: string[]): Promise<Record<string, ProtonTier>> {
  if (!inTauri()) {
    const t: ProtonTier[] = ["platinum", "gold", "silver", "native", "borked", ""];
    return Object.fromEntries(appIds.map((id) => [id, t[Number(id) % t.length]]));
  }
  return invoke<Record<string, ProtonTier>>("protondb_tiers", { appIds });
}
export type TileKind = "collection" | "folder" | "album" | "look";
export async function tileArtPick(kind: TileKind, id: string): Promise<boolean> {
  if (!inTauri()) return false;
  return invoke<boolean>("tile_art_pick", { kind, id });
}
export async function tileArtClear(kind: TileKind, id: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("tile_art_clear", { kind, id });
}
/** Picture files for tiles, by "collection:<id>" / "folder:<name>". */
export async function tileArtGet(keys: string[]): Promise<Record<string, string>> {
  if (!inTauri() || keys.length === 0) return {};
  return invoke<Record<string, string>>("tile_art_get", { keys });
}

// ---------- Spotify controls (Windows) ----------
export type NowPlaying = { supported: boolean; running: boolean; playing: boolean; artist: string | null; song: string | null };
export async function spotifyNow(): Promise<NowPlaying> {
  if (!inTauri()) return { supported: true, running: true, playing: true, artist: "Sabaton", song: "The Red Baron" };
  return invoke<NowPlaying>("spotify_now");
}
export async function spotifyControl(action: "playpause" | "next" | "previous"): Promise<boolean> {
  if (!inTauri()) return true;
  return invoke<boolean>("spotify_control", { action });
}
export async function spotifyOpen(what: "search" | "liked" | "library" | "home", query?: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("spotify_open", { what, query });
}

export interface MusicFolder {
  path: string;
  kind: "mine" | "added" | "itunes" | "apple";
  exists: boolean;
  songs: number;
}
export interface MyMusic {
  folders: MusicFolder[];
  albums: Soundtrack[];
  protected: number;
}
export async function myMusicScan(): Promise<MyMusic> {
  if (!inTauri()) return MOCK_MY_MUSIC;
  return invoke<MyMusic>("my_music_scan");
}
export async function myMusicAddFolder(): Promise<boolean> {
  if (!inTauri()) return false;
  return invoke<boolean>("my_music_add_folder");
}
export async function myMusicRemoveFolder(path: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("my_music_remove_folder", { path });
}
export async function myMusicOpenFolder(path?: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("my_music_open_folder", { path: path ?? null });
}

export async function playlistExport(name: string, songs: { path: string; title: string; artist?: string; seconds?: number }[]): Promise<boolean> {
  if (!inTauri()) return false;
  return invoke<boolean>("playlist_export", { name, songs });
}
export async function playlistImport(): Promise<{ name: string; paths: string[]; missing: number } | null> {
  if (!inTauri()) return null;
  return invoke("playlist_import");
}

// ---------- appearance ----------
export type Wallpaper = { id: string; title: string; kind: string; file: string | null; preview: string | null };
export async function lookPickVideo(): Promise<string | null> {
  if (!inTauri()) return null;
  return invoke("look_pick_video");
}
export async function wallpaperEngineList(): Promise<Wallpaper[]> {
  if (!inTauri())
    return [
      { id: "1", title: "Rainy neon city", kind: "video", file: "/mock/rain.mp4", preview: null },
      { id: "2", title: "Clockwork core", kind: "scene", file: null, preview: null },
      { id: "3", title: "Starfield drift", kind: "video", file: "/mock/stars.mp4", preview: null },
    ];
  return invoke("wallpaper_engine_list");
}
export async function windowSeeThrough(on: boolean, glass: string): Promise<void> {
  if (inTauri()) await invoke("window_see_through", { on, glass });
}
export async function uiZoom(scale: number): Promise<void> {
  if (inTauri()) await invoke("ui_zoom", { scale });
}
export async function themeExport(text: string): Promise<boolean> {
  if (!inTauri()) return false;
  return invoke("theme_export", { text });
}
export async function themeImport(): Promise<string | null> {
  if (!inTauri()) return null;
  return invoke("theme_import");
}

export type PriceHistory = { currency: string; points: { t: number; amount: number; shop: string; cut: number }[] };
export async function priceHistory(appId: string): Promise<PriceHistory> {
  if (!inTauri()) {
    const day = 86400;
    const start = Date.now() / 1000 - 700 * day;
    const steps: [number, number, string, number][] = [
      [0, 39.99, "Steam", 0],
      [80, 19.99, "Steam", 50],
      [95, 39.99, "Steam", 0],
      [200, 27.99, "GOG", 30],
      [214, 39.99, "Steam", 0],
      [360, 15.99, "Fanatical", 60],
      [372, 39.99, "Steam", 0],
      [520, 19.99, "Steam", 50],
      [534, 29.99, "Steam", 25],
      [640, 23.99, "GOG", 40],
    ];
    return { currency: "USD", points: steps.map(([d, amount, shop, cut]) => ({ t: start + d * day, amount, shop, cut })) };
  }
  return invoke("price_history", { appId });
}

/** Linux facts for Steam games: native build, Steam Deck rating (0-3), AreWeAntiCheatYet status. */
export type LinuxFacts = { native: boolean; deck: number; anticheat: string };
export async function linuxReady(appIds: string[]): Promise<Record<string, LinuxFacts>> {
  if (!inTauri()) {
    const ac = ["", "", "Denied", "Running", ""];
    return Object.fromEntries(appIds.map((id) => [id, { native: Number(id) % 7 === 0, deck: Number(id) % 4, anticheat: ac[Number(id) % ac.length] }]));
  }
  return invoke<Record<string, LinuxFacts>>("linux_ready", { appIds });
}

/** Files two mods both give (Vortex's deployment, or the same .dll twice in an r2modman profile). */
export async function fileClashes(gameId: string): Promise<LoadOrder["overlaps"]> {
  if (!inTauri()) return [{ winner: "LethalLib", loser: "MoreCompany", files: 1, example: "lethallib.dll" }];
  return invoke<LoadOrder["overlaps"]>("file_clashes", { gameId });
}

/** PCGamingWiki: scores out of 100, and links to the useful parts of the game's page. */
export type Wiki = { url: string; scores: [string, number][]; links: [string, string][] };
export async function gameWiki(gameId: string): Promise<Wiki | null> {
  if (!inTauri()) {
    const url = "https://www.pcgamingwiki.com/wiki/RimWorld";
    return {
      url,
      scores: [
        ["Metacritic", 87],
        ["OpenCritic", 86],
      ],
      links: [
        ["Recommended fixes", `${url}#Essential_improvements`],
        ["Save location", `${url}#Save_game_data_location`],
      ],
    };
  }
  return invoke<Wiki | null>("game_wiki", { gameId });
}

/** Steam's store tags per game id (games from other stores are matched by name). */
export async function storeTags(gameIds: string[]): Promise<Record<string, string[]>> {
  if (!inTauri()) {
    const t: Record<string, string[]> = {
      "steam:294100": ["Colony Sim", "Base Building", "Survival", "Strategy", "Moddable"],
      "steam:1144200": ["Tactical", "FPS", "Co-op", "Realistic", "Shooter"],
      "steam:394360": ["Strategy", "World War II", "Grand Strategy", "War", "Historical"],
      "steam:281990": ["Space", "Grand Strategy", "Strategy", "4X", "Sci-fi"],
      "steam:1158310": ["Grand Strategy", "Medieval", "Strategy", "RPG", "Historical"],
      "steam:553850": ["Co-op", "Third-Person Shooter", "Multiplayer", "Shooter", "Action"],
      "steam:548430": ["Co-op", "FPS", "Mining", "Multiplayer", "Shooter"],
      "steam:334920": ["RTS", "Strategy", "Multiplayer", "Free to Play", "Robots"],
      "heroic:legendary:Alan": ["Action", "Horror", "Story Rich", "Third-Person Shooter", "Atmospheric"],
      "battlenet:Diablo IV": ["Action RPG", "RPG", "Hack and Slash", "Multiplayer", "Co-op"],
    };
    return Object.fromEntries(gameIds.filter((id) => t[id]).map((id) => [id, t[id]]));
  }
  return invoke<Record<string, string[]>>("store_tags", { gameIds });
}

/** Seconds to beat a game: story, story plus extras, everything (IGDB). */
export type TimeToBeat = { hastily: number; normally: number; completely: number; count: number };
export async function timeToBeat(gameId: string): Promise<TimeToBeat | null> {
  if (!inTauri()) return { hastily: 72000, normally: 108000, completely: 324000, count: 41 };
  return invoke<TimeToBeat | null>("time_to_beat", { gameId });
}
