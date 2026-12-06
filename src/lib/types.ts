// Shared shapes, mirroring spec §10.1. Rust has the same structs (serde camelCase).

export type SourceKind = "steam" | "gog" | "curseforge" | "standalone" | "modtool";

export type LaunchSpec =
  | { type: "uri"; uri: string }
  | { type: "exec"; exe: string; args: string[]; cwd?: string }
  | { type: "flatpak"; appId: string; args: string[] };

export interface Game {
  id: string; // "<source>:<nativeId>"
  title: string;
  source: SourceKind;
  nativeId: string;
  installed: boolean;
  playtimeMinutes?: number;
  lastPlayedAt?: string;
  coverPath?: string;
  launch: LaunchSpec;
  boundToolIds: string[];
}

export interface LauncherTool {
  id: string;
  name: string;
  kind: "mod_manager" | "launcher" | "game" | "utility";
  os: { windows: boolean; linux: boolean; linuxNote?: string };
  detected: boolean;
  pinnedToQuickBar: boolean;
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

export type BrowserMode = "external" | "docked" | "disabled";

/** Subset of config.toml the UI uses right now (spec §9.2). */
export interface AppConfig {
  schema_version: number;
  first_run_completed: boolean;
  browser: { mode: BrowserMode; firefox_path: string; apply_user_chrome: boolean; close_with_hub: boolean };
  market: { enabled: boolean; source: "itad" | "direct"; region: string; allow_direct_endpoints: boolean; default_subview: "unified" | "steam" | "gog" };
  discord: { drawer: boolean; rich_presence: boolean; show_game_name: boolean };
  ui: { theme: string; reduce_motion: boolean; animated_background: boolean; nav_default: TabId };
  privacy: { telemetry: boolean };
}

export interface SystemInfo {
  os: string;
  sessionType: string; // "wayland" | "x11" | "windows" | "unknown"
  appVersion: string;
  configPath: string;
}

export type TabId = "library" | "market" | "tools" | "browser" | "community" | "settings";
