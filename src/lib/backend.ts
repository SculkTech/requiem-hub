// Thin wrapper over Tauri IPC. When the UI runs in a plain browser (npm run dev without
// Tauri), it falls back to defaults so the look can be previewed anywhere.
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { AppConfig, SystemInfo } from "./types";

export const DEFAULT_CONFIG: AppConfig = {
  schema_version: 1,
  first_run_completed: false,
  browser: { mode: "external", firefox_path: "", apply_user_chrome: true, close_with_hub: false },
  market: { enabled: true, source: "itad", region: "US", allow_direct_endpoints: false, default_subview: "unified" },
  discord: { drawer: true, rich_presence: true, show_game_name: true },
  ui: { theme: "requiem", reduce_motion: false, animated_background: true, nav_default: "library" },
  privacy: { telemetry: false },
};

const inTauri = () => {
  try {
    return isTauri();
  } catch {
    return false;
  }
};

let previewConfig: AppConfig = structuredClone(DEFAULT_CONFIG);

export async function configGet(): Promise<AppConfig> {
  if (!inTauri()) return previewConfig;
  return invoke<AppConfig>("config_get");
}

/** Saves the whole config. Rust merges it into config.toml and keeps unknown keys. */
export async function configSet(cfg: AppConfig): Promise<AppConfig> {
  if (!inTauri()) {
    previewConfig = structuredClone(cfg);
    return previewConfig;
  }
  return invoke<AppConfig>("config_set", { config: cfg });
}

export async function systemInfo(): Promise<SystemInfo> {
  if (!inTauri()) {
    return { os: "preview", sessionType: "unknown", appVersion: "0.0.1", configPath: "(browser preview: nothing saved)" };
  }
  return invoke<SystemInfo>("system_info");
}

/** Opens an allow-listed URL (store pages, steam://, discord://) in the OS handler. */
export async function openUrl(url: string): Promise<void> {
  if (!inTauri()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const { openUrl: open } = await import("@tauri-apps/plugin-opener");
  await open(url);
}
