//! Settings, system info and the first-run wizard.

use crate::*;

// ---------- config ----------

#[tauri::command]
pub(crate) fn config_get(hub: State<'_, Hub>) -> AppConfig {
    hub.cfg()
}

#[tauri::command]
pub(crate) fn config_set(hub: State<'_, Hub>, config: AppConfig) -> CmdResult<AppConfig> {
    hub.update(|c| *c = config)
}

// ---------- system ----------

/// Wayland vs X11 matters: "docked" browser mode is impossible on Wayland (spec §4).
pub(crate) fn session_type() -> String {
    if cfg!(windows) {
        return "windows".into();
    }
    match std::env::var("XDG_SESSION_TYPE") {
        Ok(s) if !s.is_empty() => s.to_lowercase(),
        _ if std::env::var_os("WAYLAND_DISPLAY").is_some() => "wayland".into(),
        _ if std::env::var_os("DISPLAY").is_some() => "x11".into(),
        _ => "unknown".into(),
    }
}

/// Country guess from the system language, e.g. en-US -> US. Only a guess: the wizard asks to confirm.
pub(crate) fn region_guess() -> String {
    sys_locale::get_locale()
        .and_then(|l| {
            l.split(['-', '_', '.'])
                .skip(1)
                .find(|p| p.len() == 2 && p.chars().all(|c| c.is_ascii_alphabetic()))
                .map(|p| p.to_ascii_uppercase())
        })
        .unwrap_or_else(|| "US".into())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SystemInfo {
    os: String,
    session_type: String,
    app_version: String,
    config_path: String,
    region_guess: String,
}

#[tauri::command]
pub(crate) fn system_info(app: AppHandle, hub: State<'_, Hub>) -> SystemInfo {
    SystemInfo {
        os: std::env::consts::OS.into(),
        session_type: session_type(),
        app_version: app.package_info().version.to_string(),
        config_path: hub.config_path.display().to_string(),
        region_guess: region_guess(),
    }
}

// ---------- first-run wizard ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Detection {
    steam_found: bool,
    steam_root: Option<String>,
    steam_games: usize,
    steam_account: Option<String>,
    firefox: firefox::FirefoxInfo,
    tools: Vec<ToolInfo>,
    session_type: String,
    region_guess: String,
}

/// Looks around without changing anything.
#[tauri::command]
pub(crate) async fn wizard_detect_all(app: AppHandle) -> Detection {
    let cfg = app.state::<Hub>().cfg();
    tauri::async_runtime::spawn_blocking(move || {
        let s = steam::scan(
            &cfg.library.steam.root_override,
            &cfg.library.steam.userdata_id,
        );
        Detection {
            steam_found: s.root.is_some(),
            steam_root: s.root.map(|p| p.display().to_string()),
            steam_games: s.games.len(),
            steam_account: s.account_id,
            firefox: firefox::detect(&cfg.browser.firefox_path),
            tools: tools::list(&cfg.tools),
            session_type: session_type(),
            region_guess: region_guess(),
        }
    })
    .await
    .expect("detection task")
}

#[tauri::command]
pub(crate) fn wizard_finish(hub: State<'_, Hub>, config: AppConfig) -> CmdResult<AppConfig> {
    hub.update(|c| {
        *c = config;
        c.first_run_completed = true;
    })
}
