mod config;

use config::AppConfig;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Manager, State};

/// Shared app state: where config.toml lives and the current settings.
struct Hub {
    config_path: PathBuf,
    config: Mutex<AppConfig>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SystemInfo {
    os: String,
    session_type: String,
    app_version: String,
    config_path: String,
}

#[derive(Serialize)]
struct CmdError {
    code: &'static str,
    message: String,
}
type CmdResult<T> = Result<T, CmdError>;

fn io_err(message: String) -> CmdError {
    CmdError {
        code: "IO",
        message,
    }
}

#[tauri::command]
fn config_get(hub: State<'_, Hub>) -> CmdResult<AppConfig> {
    Ok(hub
        .config
        .lock()
        .map_err(|e| io_err(e.to_string()))?
        .clone())
}

#[tauri::command]
fn config_set(hub: State<'_, Hub>, config: AppConfig) -> CmdResult<AppConfig> {
    let mut next = config;
    next.sanitize();
    config::save(&hub.config_path, &next).map_err(io_err)?;
    *hub.config.lock().map_err(|e| io_err(e.to_string()))? = next.clone();
    Ok(next)
}

/// Wayland vs X11 matters: "docked" browser mode is impossible on Wayland (spec §4).
fn session_type() -> String {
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

#[tauri::command]
fn system_info(app: tauri::AppHandle, hub: State<'_, Hub>) -> SystemInfo {
    SystemInfo {
        os: std::env::consts::OS.into(),
        session_type: session_type(),
        app_version: app.package_info().version.to_string(),
        config_path: hub.config_path.display().to_string(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            let config_path = dir.join("config.toml");
            let (cfg, warnings) = config::load(&config_path);
            for w in warnings {
                eprintln!("[config] {w}");
            }
            app.manage(Hub {
                config_path,
                config: Mutex::new(cfg),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            config_get,
            config_set,
            system_info
        ])
        .run(tauri::generate_context!())
        .expect("error while running Requiem Hub");
}
