mod config;
mod firefox;
mod models;
mod steam;
mod tools;
mod vdf;

use config::{AppConfig, BrowserMode};
use models::{Game, LaunchSpec, ToolInfo};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// Shared app state.
struct Hub {
    config_path: PathBuf,
    app_data: PathBuf,
    config: Mutex<AppConfig>,
    games: Mutex<Vec<Game>>,
    firefox: Mutex<firefox::Running>,
}

impl Hub {
    fn cfg(&self) -> AppConfig {
        self.config.lock().map(|c| c.clone()).unwrap_or_default()
    }
    fn update(&self, f: impl FnOnce(&mut AppConfig)) -> CmdResult<AppConfig> {
        let mut guard = self.config.lock().map_err(|e| err("IO", e.to_string()))?;
        let mut next = guard.clone();
        f(&mut next);
        next.sanitize();
        config::save(&self.config_path, &next).map_err(|e| err("IO", e))?;
        *guard = next.clone();
        Ok(next)
    }
}

/// Error shape the frontend sees: `{ code, message }` (spec §10.3).
#[derive(Serialize, Debug)]
struct CmdError {
    code: &'static str,
    message: String,
}
type CmdResult<T> = Result<T, CmdError>;
fn err(code: &'static str, message: impl Into<String>) -> CmdError {
    CmdError {
        code,
        message: message.into(),
    }
}

// ---------- config ----------

#[tauri::command]
fn config_get(hub: State<'_, Hub>) -> AppConfig {
    hub.cfg()
}

#[tauri::command]
fn config_set(hub: State<'_, Hub>, config: AppConfig) -> CmdResult<AppConfig> {
    hub.update(|c| *c = config)
}

// ---------- system ----------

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

/// Country guess from the system language, e.g. en-US -> US. Only a guess: the wizard asks to confirm.
fn region_guess() -> String {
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
struct SystemInfo {
    os: String,
    session_type: String,
    app_version: String,
    config_path: String,
    region_guess: String,
}

#[tauri::command]
fn system_info(app: AppHandle, hub: State<'_, Hub>) -> SystemInfo {
    SystemInfo {
        os: std::env::consts::OS.into(),
        session_type: session_type(),
        app_version: app.package_info().version.to_string(),
        config_path: hub.config_path.display().to_string(),
        region_guess: region_guess(),
    }
}

// ---------- library ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryResult {
    games: Vec<Game>,
    steam_root: Option<String>,
    account_id: Option<String>,
    warnings: Vec<String>,
}

fn bind_tools(games: &mut [Game], cfg: &AppConfig) {
    let defs = tools::registry();
    for g in games.iter_mut() {
        g.bound_tool_ids = defs
            .iter()
            .filter(|d| {
                d.bind_games.contains(&g.id) && cfg.tools.get(&d.id).is_none_or(|t| t.enabled)
            })
            .map(|d| d.id.clone())
            .collect();
    }
}

#[tauri::command]
async fn library_scan(app: AppHandle) -> CmdResult<LibraryResult> {
    let hub = app.state::<Hub>();
    let cfg = hub.cfg();
    if !cfg.library.steam.enabled {
        *hub.games.lock().map_err(|e| err("IO", e.to_string()))? = vec![];
        return Ok(LibraryResult {
            games: vec![],
            steam_root: None,
            account_id: None,
            warnings: vec!["Steam is turned off in Settings".into()],
        });
    }
    let s = cfg.library.steam.clone();
    let scan =
        tauri::async_runtime::spawn_blocking(move || steam::scan(&s.root_override, &s.userdata_id))
            .await
            .map_err(|e| err("IO", e.to_string()))?;
    let mut games = scan.games;
    bind_tools(&mut games, &cfg);
    // Let the webview show cover images from Steam's cache folder (read-only, that folder only).
    if let Some(root) = &scan.root {
        let _ = app
            .asset_protocol_scope()
            .allow_directory(root.join("appcache/librarycache"), true);
    }
    *hub.games.lock().map_err(|e| err("IO", e.to_string()))? = games.clone();
    Ok(LibraryResult {
        games,
        steam_root: scan.root.map(|p| p.display().to_string()),
        account_id: scan.account_id,
        warnings: scan.warnings,
    })
}

fn open_uri(app: &AppHandle, uri: &str) -> CmdResult<()> {
    app.opener()
        .open_url(uri, None::<&str>)
        .map_err(|e| err("IO", e.to_string()))
}

/// Launch a game from the scanned library (by id only; the webview can't pass a program path).
/// With `tool_id`, starts that bound mod manager instead.
#[tauri::command]
fn game_launch(
    app: AppHandle,
    hub: State<'_, Hub>,
    game_id: String,
    tool_id: Option<String>,
) -> CmdResult<()> {
    let game = hub
        .games
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .iter()
        .find(|g| g.id == game_id)
        .cloned()
        .ok_or_else(|| {
            err(
                "NOT_FOUND",
                "That game isn't in the library. Try rescanning.",
            )
        })?;
    if let Some(tid) = tool_id.filter(|t| !t.is_empty() && t != "default") {
        if !game.bound_tool_ids.contains(&tid) {
            return Err(err("NOT_FOUND", "That tool isn't linked to this game."));
        }
        return tool_launch(hub, tid);
    }
    match &game.launch {
        LaunchSpec::Uri { uri } => open_uri(&app, uri),
        spec => tools::spawn(spec).map(|_| ()).map_err(|e| err("IO", e)),
    }
}

// ---------- tools ----------

#[tauri::command]
async fn tools_list(app: AppHandle) -> Vec<ToolInfo> {
    let cfg = app.state::<Hub>().cfg();
    tauri::async_runtime::spawn_blocking(move || tools::list(&cfg.tools))
        .await
        .unwrap_or_default()
}

#[tauri::command]
fn tool_launch(hub: State<'_, Hub>, tool_id: String) -> CmdResult<()> {
    let def = tools::find_def(&tool_id).ok_or_else(|| err("NOT_FOUND", "Unknown tool"))?;
    let cfg = hub.cfg();
    let found = tools::resolve(&def, cfg.tools.get(&tool_id)).ok_or_else(|| {
        err(
            "NOT_FOUND",
            format!("{} wasn't found. Use Browse to point at it.", def.name),
        )
    })?;
    tools::spawn(&found.launch)
        .map(|_| ())
        .map_err(|e| err("IO", format!("Could not start {}: {e}", def.name)))
}

/// Native file picker for a tool's program. Runs in Rust so the webview never supplies a path.
#[tauri::command]
async fn tool_browse(app: AppHandle, tool_id: String) -> CmdResult<Vec<ToolInfo>> {
    let def = tools::find_def(&tool_id).ok_or_else(|| err("NOT_FOUND", "Unknown tool"))?;
    let mut dlg = app.dialog().file().set_title(format!("Find {}", def.name));
    if cfg!(windows) {
        dlg = dlg.add_filter("Programs", &["exe"]);
    }
    let Some(picked) = dlg.blocking_pick_file() else {
        return Ok(tools_list(app).await);
    };
    let path = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    let path = std::fs::canonicalize(&path).unwrap_or(path);
    if !path.is_file() || path.to_string_lossy().starts_with("\\\\") {
        return Err(err("IO", "Please pick a program file on this computer."));
    }
    app.state::<Hub>()
        .update(|c| c.tools.entry(tool_id).or_default().exe = path.display().to_string())?;
    Ok(tools_list(app).await)
}

#[tauri::command]
async fn tool_set(
    app: AppHandle,
    tool_id: String,
    enabled: Option<bool>,
    pinned: Option<bool>,
    clear_path: Option<bool>,
) -> CmdResult<Vec<ToolInfo>> {
    tools::find_def(&tool_id).ok_or_else(|| err("NOT_FOUND", "Unknown tool"))?;
    app.state::<Hub>().update(|c| {
        let t = c.tools.entry(tool_id).or_default();
        if let Some(v) = enabled {
            t.enabled = v;
        }
        if let Some(v) = pinned {
            t.pinned = v;
        }
        if clear_path == Some(true) {
            t.exe.clear();
        }
    })?;
    Ok(tools_list(app).await)
}

// ---------- browser ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BrowserStatus {
    firefox: firefox::FirefoxInfo,
    running: bool,
    profile_dir: Option<String>,
}

fn profile_for(hub: &Hub, cfg: &AppConfig, ff: &firefox::FirefoxInfo) -> Option<PathBuf> {
    ff.flavor
        .as_ref()
        .map(|f| firefox::profile_dir(&hub.app_data, f, &cfg.browser.profile_dir))
}

#[tauri::command]
fn browser_status(hub: State<'_, Hub>) -> BrowserStatus {
    let cfg = hub.cfg();
    let ff = firefox::detect(&cfg.browser.firefox_path);
    let running = hub
        .firefox
        .lock()
        .map(|mut r| r.is_running())
        .unwrap_or(false);
    BrowserStatus {
        profile_dir: profile_for(&hub, &cfg, &ff).map(|p| p.display().to_string()),
        firefox: ff,
        running,
    }
}

/// Open a store page or other link according to the browser mode.
#[tauri::command]
fn browser_open(app: AppHandle, hub: State<'_, Hub>, url: Option<String>) -> CmdResult<()> {
    let url = url.unwrap_or_default();
    if !(url.is_empty() || url.starts_with("https://") || url.starts_with("steam://")) {
        return Err(err(
            "UNSUPPORTED",
            "Only https:// and steam:// links can be opened.",
        ));
    }
    let cfg = hub.cfg();
    if url.starts_with("steam://") || cfg.browser.mode == BrowserMode::Disabled {
        return if url.is_empty() {
            Err(err("UNSUPPORTED", "The browser is turned off in Settings."))
        } else {
            open_uri(&app, &url)
        };
    }
    // "docked" isn't built yet (experimental, later step): behaves like external.
    let ff = firefox::detect(&cfg.browser.firefox_path);
    if !ff.found {
        return Err(err("NOT_FOUND", "Firefox isn't installed. Install it, or set Browser to Disabled to use your default browser."));
    }
    let profile =
        profile_for(&hub, &cfg, &ff).ok_or_else(|| err("NOT_FOUND", "Firefox not found"))?;
    firefox::prepare_profile(&profile, cfg.browser.apply_user_chrome).map_err(|e| err("IO", e))?;
    let mut running = hub.firefox.lock().map_err(|e| err("IO", e.to_string()))?;
    firefox::open(&ff, &profile, &url, &mut running).map_err(|e| err("IO", e))
}

// ---------- Discord panel ----------

fn discord_host_ok(url: &tauri::Url) -> bool {
    url.scheme() == "https"
        && url.host_str().is_some_and(|h| {
            [
                "discord.com",
                "discordapp.com",
                "discord.gg",
                "discord.new",
                "discordapp.net",
                "discord.media",
                "hcaptcha.com",
            ]
            .iter()
            .any(|d| h == *d || h.ends_with(&format!(".{d}")))
        })
}

/// Opens Discord's own web app in a separate hub window, next to the main one.
/// The window loads only Discord's site and has no access to the hub's commands
/// (capabilities/main.json grants permissions to the "main" window only).
#[tauri::command]
async fn discord_panel(app: AppHandle) -> CmdResult<()> {
    if let Some(w) = app.get_webview_window("discord") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    let mut b = tauri::WebviewWindowBuilder::new(
        &app,
        "discord",
        tauri::WebviewUrl::External("https://discord.com/app".parse().expect("valid url")),
    )
    .title("Discord · Requiem Hub")
    .min_inner_size(380.0, 500.0)
    .background_color(tauri::window::Color(13, 10, 20, 255));
    // Sit to the right of the hub window, same height.
    if let Some(main) = app.get_webview_window("main") {
        if let (Ok(pos), Ok(size), Ok(scale)) = (
            main.outer_position(),
            main.outer_size(),
            main.scale_factor(),
        ) {
            let h = size.height as f64 / scale;
            b = b.inner_size(460.0, h.max(500.0)).position(
                (pos.x as f64 + size.width as f64) / scale,
                pos.y as f64 / scale,
            );
        }
    }
    let opener = app.clone();
    b.on_navigation(move |url| {
        if discord_host_ok(url) || url.scheme() == "about" || url.scheme() == "blob" {
            true
        } else {
            // Links people post in chat open in the normal browser, not in the Discord window.
            if url.scheme() == "https" || url.scheme() == "http" {
                let _ = opener.opener().open_url(url.as_str(), None::<&str>);
            }
            false
        }
    })
    .build()
    .map(|_| ())
    .map_err(|e| err("IO", e.to_string()))
}

// ---------- first-run wizard ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Detection {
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
async fn wizard_detect_all(app: AppHandle) -> Detection {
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
fn wizard_finish(hub: State<'_, Hub>, config: AppConfig) -> CmdResult<AppConfig> {
    hub.update(|c| {
        *c = config;
        c.first_run_completed = true;
    })
}

fn app_dirs(app: &tauri::App) -> tauri::Result<(PathBuf, PathBuf)> {
    Ok((app.path().app_config_dir()?, app.path().app_data_dir()?))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let (config_dir, app_data) = app_dirs(app)?;
            let config_path = config_dir.join("config.toml");
            let (cfg, warnings) = config::load(&config_path);
            for w in warnings {
                eprintln!("[config] {w}");
            }
            app.manage(Hub {
                config_path,
                app_data,
                config: Mutex::new(cfg),
                games: Mutex::new(vec![]),
                firefox: Mutex::new(firefox::Running::default()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            config_get,
            config_set,
            system_info,
            library_scan,
            game_launch,
            tools_list,
            tool_launch,
            tool_browse,
            tool_set,
            browser_status,
            browser_open,
            wizard_detect_all,
            wizard_finish,
            discord_panel
        ])
        .build(tauri::generate_context!())
        .expect("error while building Requiem Hub")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                let hub = app.state::<Hub>();
                if hub.cfg().browser.close_with_hub {
                    if let Ok(mut r) = hub.firefox.lock() {
                        r.close();
                    }
                }
            }
        });
}

#[cfg(test)]
mod tests {
    #[test]
    fn discord_window_only_allows_discord() {
        let ok = |u: &str| super::discord_host_ok(&u.parse().unwrap());
        assert!(ok("https://discord.com/app"));
        assert!(ok("https://cdn.discordapp.com/x.png"));
        assert!(!ok("https://evil-discord.com/"));
        assert!(!ok("http://discord.com/"));
        assert!(!ok("https://example.com/"));
    }
}
