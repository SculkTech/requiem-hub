// Thin wrapper over Tauri IPC. When the UI runs in a plain browser (npm run dev without
// Tauri), it falls back to sample data so the look can be previewed anywhere.
import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import type { AppConfig, BrowserStatus, Detection, LibraryResult, SystemInfo, ToolInfo } from "./types";
import { MOCK_GAMES, MOCK_TOOLS } from "./mock";

export const DEFAULT_CONFIG: AppConfig = {
  schema_version: 1,
  first_run_completed: false,
  browser: { mode: "external", firefox_path: "", profile_dir: "", apply_user_chrome: true, close_with_hub: false },
  market: { enabled: true, source: "itad", region: "US", allow_direct_endpoints: false, default_subview: "unified" },
  discord: { drawer: true, rich_presence: true, show_game_name: true },
  ui: { theme: "requiem", reduce_motion: false, animated_background: true, nav_default: "library" },
  privacy: { telemetry: false },
  library: { steam: { enabled: true, root_override: "", userdata_id: "" } },
  tools: {},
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
  if (!inTauri()) return { os: "preview", sessionType: "unknown", appVersion: "0.0.2", configPath: "(browser preview: nothing saved)", regionGuess: "US" };
  return invoke<SystemInfo>("system_info");
}

export async function libraryScan(): Promise<LibraryResult> {
  if (!inTauri()) return { games: MOCK_GAMES, steamRoot: null, accountId: null, warnings: ["Browser preview: sample games"] };
  return invoke<LibraryResult>("library_scan");
}

export async function gameLaunch(gameId: string, toolId?: string): Promise<void> {
  if (!inTauri()) return;
  return invoke("game_launch", { gameId, toolId: toolId ?? null });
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

export async function browserStatus(): Promise<BrowserStatus> {
  if (!inTauri()) return { firefox: { found: false }, running: false };
  return invoke<BrowserStatus>("browser_status");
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
    return { steamFound: true, steamRoot: "~/.local/share/Steam", steamGames: MOCK_GAMES.length, firefox: { found: true, flavor: "native", path: "/usr/bin/firefox" }, tools: MOCK_TOOLS, sessionType: "wayland", regionGuess: "US" };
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

/** Opens Discord's official web app in its own hub window (sign in once, full chat/friends/DMs). */
export async function discordPanel(): Promise<void> {
  if (!inTauri()) {
    window.open("https://discord.com/app", "_blank", "noopener");
    return;
  }
  return invoke("discord_panel");
}
