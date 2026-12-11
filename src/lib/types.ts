// Shared shapes, mirroring spec §10.1. Rust has the same structs (serde camelCase).

export type SourceKind = "steam" | "gog" | "curseforge" | "prism" | "modrinth" | "r2modman" | "itch" | "heroic" | "lutris" | "epic" | "ea" | "ubisoft" | "battlenet" | "standalone" | "modtool";

/** Modpack sources (they get the Mods list). */
export const MINECRAFT: SourceKind[] = ["curseforge", "prism", "modrinth"];

export type LaunchSpec =
  | { type: "uri"; uri: string }
  | { type: "exec"; exe: string; args: string[] }
  | { type: "flatpak"; appId: string; args: string[] }
  | { type: "tool"; toolId: string; args?: string[] };

export interface Game {
  id: string; // "<source>:<nativeId>"
  title: string;
  source: SourceKind;
  nativeId: string;
  installed: boolean;
  installDir?: string | null;
  playtimeMinutes?: number | null;
  /** Unix seconds */
  lastPlayed?: number | null;
  coverPath?: string | null;
  headerPath?: string | null;
  coverUrl?: string | null;
  headerUrl?: string | null;
  subtitle?: string | null;
  launch: LaunchSpec;
  boundToolIds: string[];
}

export interface ToolInfo {
  id: string;
  name: string;
  kind: "mod_manager" | "launcher" | "game" | "utility";
  os: { windows: boolean; linux: boolean; linuxNote?: string | null };
  detected: boolean;
  detectedVia?: "registry" | "desktop" | "flatpak" | "path" | "user" | "drive" | null;
  location?: string | null;
  boundGameIds: string[];
  enabled: boolean;
  pinned: boolean;
  supportedHere: boolean;
}

export interface Track {
  title: string;
  path: string;
  /** From the song file's tags (My music only). */
  artist?: string;
  album?: string;
  genre?: string;
  /** The tag's comment / description. */
  comment?: string;
  year?: number;
  number?: number;
  seconds?: number;
  /** When the file landed in your folder (unix seconds). */
  added?: number;
  /** ReplayGain track gain in dB, for volume levelling. */
  gain?: number;
  /** Set by the Music screen: the album cover, for lists that mix albums (queue, playlists). */
  cover?: string | null;
}

/** A Steam soundtrack installed in steamapps/music, linked to its game when possible. */
export interface Soundtrack {
  appId: string;
  title: string;
  dir: string;
  coverPath?: string | null;
  tracks: Track[];
  gameId?: string | null;
  /** Album artist, year and genre (My music only). */
  artist?: string;
  year?: number;
  genre?: string;
  /** Albums you merged into this one (Music → Edit album). */
  mergedFrom?: { id: string; title: string; songs: number }[];
}

export interface LibraryResult {
  games: Game[];
  soundtracks?: Soundtrack[];
  steamRoot?: string | null;
  accountId?: string | null;
  warnings: string[];
}

export interface FirefoxInfo {
  found: boolean;
  path?: string | null;
  flavor?: "native" | "flatpak" | "snap" | null;
}

export interface BrowserStatus {
  firefox: FirefoxInfo;
  running: boolean;
  profileDir?: string | null;
}

export interface Detection {
  steamFound: boolean;
  steamRoot?: string | null;
  steamGames: number;
  steamAccount?: string | null;
  firefox: FirefoxInfo;
  tools: ToolInfo[];
  sessionType: string;
  regionGuess: string;
}

export interface ToolCfg {
  enabled: boolean;
  pinned: boolean;
  exe: string;
}

export type Store = "steam" | "gog";
export interface Money {
  amountMinor: number;
  currency: string;
}
export interface StoreListing {
  store: Store;
  storeId: string;
  title: string;
  url: string;
  price: Money;
  basePrice: Money;
  discountPercent: number;
}
export interface Deal {
  gameKey: string;
  title: string;
  listings: StoreListing[];
  bestStore?: Store;
}

export type BrowserMode = "builtin" | "external" | "docked" | "disabled";

/** Subset of config.toml the UI uses right now (spec §9.2). */
export type LaunchOpts = { args: string; env: string; proton: string; pre?: string; post?: string };
export type ThemeColors = { background: string; panel: string; accent: string; action: string; text: string };

export interface AppConfig {
  schema_version: number;
  first_run_completed: boolean;
  browser: { mode: BrowserMode; firefox_path: string; custom_path: string; profile_dir: string; apply_user_chrome: boolean; close_with_hub: boolean };
  market: { enabled: boolean; source: "itad" | "direct"; region: string; allow_direct_endpoints: boolean; default_subview: "unified" | "steam" | "gog" };
  discord: { enabled: boolean; drawer: boolean; rich_presence: boolean; show_game_name: boolean; app_id: string };
  ui: {
    theme: string;
    reduce_motion: boolean;
    animated_background: boolean;
    nav_default: TabId;
    discord_width: number;
    sidebar_collapsed: boolean;
    nav_order: string[];
    nav_hidden: string[];
    custom_colors: ThemeColors;
    theme_colors?: Record<string, ThemeColors>;
    look: Look;
    hotkey: string;
  };
  library: {
    steam: { enabled: boolean; root_override: string; userdata_id: string };
    gog: { enabled: boolean };
    curseforge: { enabled: boolean; instances_dir: string };
    r2modman: { enabled: boolean; data_dir: string };
    itch: { enabled: boolean };
    heroic: { enabled: boolean };
    launchers?: { enabled: boolean };
    lutris: { enabled: boolean };
    folders: Folder[];
    favorites: string[];
    hidden: string[];
    custom: { id: string; title: string; exe: string }[];
    launch: Record<string, LaunchOpts>;
    snapshot_before_launch?: boolean;
  };
  tools: Record<string, ToolCfg>;
  backups: { target: string; folders: { name: string; path: string }[]; keep: number; last_run: number };
  music?: { folders: string[] };
}

export interface SystemInfo {
  os: string;
  sessionType: string; // "wayland" | "x11" | "windows" | "unknown"
  appVersion: string;
  configPath: string;
  regionGuess: string;
  /** Running from a folder with portable.txt. */
  portable?: boolean;
}

export type TabId = "stats" | "gallery" | "library" | "market" | "mods" | "tools" | "music" | "browser" | "community" | "settings";

export interface Folder {
  name: string;
  games: string[];
}

export interface ModInfo {
  file: string;
  name: string;
  enabled: boolean;
  sizeBytes: number;
  version?: string | null;
}

export interface WishDeal {
  id: string;
  title: string;
  store: "steam" | "gog";
  image?: string | null;
  price?: string | null;
  original?: string | null;
  discountPct: number;
  url: string;
  compare?: PriceCompare | null;
  /** Steam Deck: 0 unknown, 1 unsupported, 2 playable, 3 verified. */
  deck?: number;
  tags?: string[];
}

export type ShopPrice = { shop: string; price: string; amount: number; regular: string | null; cut: number; url: string | null };
export type PriceCompare = { id?: string; steam: ShopPrice | null; gog: ShopPrice | null; best: ShopPrice | null; allTimeLow: ShopPrice | null; stores: number };

/** Settings → Appearance customization (config [ui.look]). */
export type Look = {
  background: "gear" | "rain" | "plain" | "image" | "video" | "wallpaper" | "desktop";
  background_file: string;
  background_dim: number;
  glass: "clear" | "mica" | "acrylic";
  font: string;
  text_scale: number;
  corners: "rounded" | "square";
  panel_opacity: number;
  blur: number;
  compact: boolean;
  cover_size: number;
  quick_animations: boolean;
  title: string;
  subtitle: string;
  accent_from_cover: boolean;
};
