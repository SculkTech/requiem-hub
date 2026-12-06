mod config;
mod curseforge;
mod dock;
mod firefox;
mod gog;
mod itch;
mod market;
mod minecraft;
mod models;
mod panels;
mod r2modman;
mod steam;
mod tools;
mod vdf;
mod vortex;

use config::{AppConfig, BrowserMode};
use models::{Game, LaunchSpec, SourceKind, ToolInfo};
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
    /// Steam account (userdata number) found by the last library scan.
    steam_account: Mutex<Option<String>>,
    /// Box (CSS px, in the main window) the docked tool should cover; None = hidden.
    dock_box: Mutex<std::collections::BTreeMap<String, (f64, f64, f64, f64)>>,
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
                let bound = d.bind_games.contains(&g.id)
                    || (g.source == SourceKind::R2modman && d.id == "r2modman")
                    || (g.source == SourceKind::Steam
                        && d.id == "vortex"
                        && vortex::game_id(&g.native_id).is_some());
                bound && cfg.tools.get(&d.id).is_none_or(|t| t.enabled)
            })
            .map(|d| d.id.clone())
            .collect();
    }
}

#[tauri::command]
async fn library_scan(app: AppHandle) -> CmdResult<LibraryResult> {
    let hub = app.state::<Hub>();
    let cfg = hub.cfg();
    let lib = cfg.library.clone();
    let (scan, gog_scan, cf, mc, r2, it) = tauri::async_runtime::spawn_blocking(move || {
        let s = lib
            .steam
            .enabled
            .then(|| steam::scan(&lib.steam.root_override, &lib.steam.userdata_id));
        let g = lib.gog.enabled.then(gog::scan);
        let c = lib
            .curseforge
            .enabled
            .then(|| curseforge::scan(&lib.curseforge.instances_dir));
        // Prism Launcher and Modrinth App instances ride on the same "Minecraft" switch.
        let m = if lib.curseforge.enabled {
            let mut v = minecraft::scan_prism();
            v.extend(minecraft::scan_modrinth());
            v
        } else {
            Vec::new()
        };
        let r = if lib.r2modman.enabled {
            r2modman::scan(&lib.r2modman.data_dir)
        } else {
            Vec::new()
        };
        let i = lib.itch.enabled.then(itch::scan);
        (s, g, c, m, r, i)
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?;

    let mut games = Vec::new();
    let mut warnings = Vec::new();
    let (mut steam_root, mut account_id) = (None, None);
    if let Some(scan) = scan {
        // Let the webview show cover images from Steam's cache folder (read-only, that folder only).
        if let Some(root) = &scan.root {
            let _ = app
                .asset_protocol_scope()
                .allow_directory(root.join("appcache/librarycache"), true);
        }
        steam_root = scan.root.map(|p| p.display().to_string());
        account_id = scan.account_id;
        warnings.extend(scan.warnings);
        games.extend(scan.games);
    }
    if let Some((dir, packs)) = cf {
        for g in &packs {
            if let Some(p) = &g.cover_path {
                let _ = app.asset_protocol_scope().allow_file(p);
            }
        }
        if dir.is_some() && packs.is_empty() {
            warnings.push("CurseForge folder found, but no modpacks in it".into());
        }
        games.extend(packs);
    }
    if let Some(g) = gog_scan {
        warnings.extend(g.warnings);
        games.extend(g.games);
    }
    for g in &mc {
        if let Some(p) = &g.cover_path {
            let _ = app.asset_protocol_scope().allow_file(p);
        }
    }
    games.extend(mc);
    if let Some((g, warn)) = it {
        warnings.extend(warn);
        games.extend(g);
    }
    // r2modman profiles borrow their game's Steam art.
    for mut p in r2 {
        if let Some(s) = games
            .iter()
            .find(|g| g.source == SourceKind::Steam && g.native_id == p.native_id)
        {
            p.cover_path.clone_from(&s.cover_path);
            p.header_path.clone_from(&s.header_path);
            p.last_played = s.last_played;
        }
        games.push(p);
    }
    if let Ok(mut a) = hub.steam_account.lock() {
        a.clone_from(&account_id);
    }
    bind_tools(&mut games, &cfg);
    // The user's own art wins over everything else.
    let art = art_dir(&hub);
    if art.is_dir() {
        let _ = app.asset_protocol_scope().allow_directory(&art, false);
        for g in games.iter_mut() {
            if let Some(p) = art_file(&art, &g.id) {
                let p = Some(p.display().to_string());
                g.cover_path.clone_from(&p);
                g.header_path = p;
            }
        }
    }
    *hub.games.lock().map_err(|e| err("IO", e.to_string()))? = games.clone();
    Ok(LibraryResult {
        games,
        steam_root,
        account_id,
        warnings,
    })
}

/// Steam's UI font files from your Steam install (weight, path); the page loads them.
#[tauri::command]
fn steam_fonts(app: AppHandle, hub: State<'_, Hub>) -> Vec<(u16, String)> {
    let fonts = steam::ui_fonts(&hub.cfg().library.steam.root_override);
    fonts
        .into_iter()
        .filter(|(_, p)| app.asset_protocol_scope().allow_file(p).is_ok())
        .map(|(w, p)| (w, p.display().to_string()))
        .collect()
}

// ---------- custom art ----------

const ART_EXT: [&str; 4] = ["png", "jpg", "jpeg", "webp"];

fn art_dir(hub: &Hub) -> std::path::PathBuf {
    hub.app_data.join("art")
}

/// File-name-safe key for a game id ("steam:294100" -> "steam_294100").
fn art_key(game_id: &str) -> String {
    game_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

/// Saved as "<key>~<time>.<ext>": a new name per pick, so the picture never shows stale.
fn art_file(dir: &std::path::Path, game_id: &str) -> Option<std::path::PathBuf> {
    let prefix = format!("{}~", art_key(game_id));
    std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .find(|p| {
            p.is_file()
                && p.file_name()
                    .is_some_and(|n| n.to_string_lossy().starts_with(&prefix))
        })
}

fn art_remove(dir: &std::path::Path, game_id: &str) {
    while let Some(p) = art_file(dir, game_id) {
        if std::fs::remove_file(p).is_err() {
            break;
        }
    }
}

/// Pick a picture for a game. The file is copied into the hub's own folder,
/// so moving or deleting the original doesn't break it. Returns true if set.
#[tauri::command]
async fn art_pick(app: AppHandle, game_id: String) -> CmdResult<bool> {
    let hub = app.state::<Hub>();
    find_any_game(&hub, &game_id)?;
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Pick a picture for this game")
        .add_filter("Pictures", &ART_EXT)
        .blocking_pick_file()
    else {
        return Ok(false);
    };
    let src = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    let ext = src
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .filter(|e| ART_EXT.contains(&e.as_str()))
        .ok_or_else(|| err("IO", "Please pick a PNG, JPG or WebP picture."))?;
    let size = std::fs::metadata(&src)
        .map_err(|e| err("IO", e.to_string()))?
        .len();
    if size > 25 * 1024 * 1024 {
        return Err(err("IO", "That picture is over 25 MB. Pick a smaller one."));
    }
    let dir = art_dir(&hub);
    std::fs::create_dir_all(&dir).map_err(|e| err("IO", e.to_string()))?;
    art_remove(&dir, &game_id);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or_default();
    std::fs::copy(
        &src,
        dir.join(format!("{}~{stamp}.{ext}", art_key(&game_id))),
    )
    .map_err(|e| err("IO", e.to_string()))?;
    Ok(true)
}

/// Go back to the game's normal art.
#[tauri::command]
fn art_clear(hub: State<'_, Hub>, game_id: String) -> CmdResult<()> {
    art_remove(&art_dir(&hub), &game_id);
    Ok(())
}

fn find_any_game(hub: &Hub, game_id: &str) -> CmdResult<Game> {
    hub.games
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
        })
}

/// Opens a game's folder in the file manager.
#[tauri::command]
fn game_open_folder(app: AppHandle, hub: State<'_, Hub>, game_id: String) -> CmdResult<()> {
    let dir = hub
        .games
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .iter()
        .find(|g| g.id == game_id)
        .and_then(|g| g.install_dir.clone())
        .filter(|d| std::path::Path::new(d).is_dir())
        .ok_or_else(|| err("NOT_FOUND", "That game's folder wasn't found."))?;
    app.opener()
        .open_path(dir, None::<&str>)
        .map_err(|e| err("IO", e.to_string()))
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
        // Vortex opens straight on this game.
        let args = if tid == "vortex" && game.source == SourceKind::Steam {
            vortex::args_for(&game.native_id)
        } else {
            Vec::new()
        };
        return launch_tool(&hub, &tid, &args).map(|_| ());
    }
    if game.source == SourceKind::R2modman {
        if let Some(spec) = r2modman_modded(&hub, &game)? {
            return tools::spawn(&spec)
                .map(|_| ())
                .map_err(|e| err("IO", format!("Could not start Steam: {e}")));
        }
    }
    match &game.launch {
        LaunchSpec::Uri { uri } => open_uri(&app, uri),
        LaunchSpec::Tool { tool_id, args } => launch_tool(&hub, tool_id, args).map(|_| ()),
        spec => tools::spawn(spec).map(|_| ()).map_err(|e| err("IO", e)),
    }
}

/// "Start modded" for an r2modman BepInEx profile of a Steam game (Windows).
/// None = this profile can't be started directly, so open r2modman instead.
fn r2modman_modded(hub: &Hub, game: &Game) -> CmdResult<Option<LaunchSpec>> {
    if !cfg!(windows) || r2modman::loader(game) != Some("bepinex") || game.native_id.is_empty() {
        return Ok(None);
    }
    let steam_id = format!("steam:{}", game.native_id);
    let Some(game_dir) = hub
        .games
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .iter()
        .find(|g| g.id == steam_id && g.installed)
        .and_then(|g| g.install_dir.clone())
    else {
        return Err(err(
            "NOT_FOUND",
            format!("{} isn't installed in Steam.", game.title),
        ));
    };
    let Some(steam_exe) = steam::candidate_roots(&hub.cfg().library.steam.root_override)
        .into_iter()
        .map(|r| r.join("steam.exe"))
        .find(|p| p.is_file())
    else {
        return Ok(None);
    };
    let profile = game.install_dir.clone().unwrap_or_default();
    r2modman::prepare_bepinex(
        std::path::Path::new(&profile),
        std::path::Path::new(&game_dir),
        &steam_exe,
        &game.native_id,
    )
    .map(Some)
    .map_err(|e| err("IO", e))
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
    launch_tool(&hub, &tool_id, &[]).map(|_| ())
}

/// Start a registry tool, optionally with extra arguments (e.g. Prism's `--launch <pack>`).
/// Returns the new process id.
fn launch_tool(hub: &Hub, tool_id: &str, extra: &[String]) -> CmdResult<u32> {
    let def = tools::find_def(tool_id).ok_or_else(|| err("NOT_FOUND", "Unknown tool"))?;
    let cfg = hub.cfg();
    let found = tools::resolve(&def, cfg.tools.get(tool_id)).ok_or_else(|| {
        err(
            "NOT_FOUND",
            format!(
                "{} wasn't found. Use Browse in Mods & Tools to point at it.",
                def.name
            ),
        )
    })?;
    let mut spec = found.launch;
    match &mut spec {
        LaunchSpec::Exec { args, .. } | LaunchSpec::Flatpak { args, .. } => {
            args.extend(extra.iter().cloned())
        }
        _ => {}
    }
    tools::spawn(&spec).map_err(|e| err("IO", format!("Could not start {}: {e}", def.name)))
}

// ---------- snap-dock ----------
// Slots: "tools" (Mods & Tools) and "browser" (your own browser in the Browser tab).

fn dock_slot(slot: &str) -> CmdResult<&'static str> {
    match slot {
        "tools" => Ok("tools"),
        "browser" => Ok("browser"),
        _ => Err(err("NOT_FOUND", "Unknown dock")),
    }
}

/// Start a tool and dock its window into the Mods & Tools screen (Windows).
#[tauri::command]
fn dock_launch(
    window: tauri::Window,
    hub: State<'_, Hub>,
    tool_id: String,
) -> CmdResult<dock::DockState> {
    let def = tools::find_def(&tool_id).ok_or_else(|| err("NOT_FOUND", "Unknown tool"))?;
    let found = tools::resolve(&def, hub.cfg().tools.get(&tool_id)).ok_or_else(|| {
        err(
            "NOT_FOUND",
            format!("{} wasn't found. Use Browse to point at it.", def.name),
        )
    })?;
    let pid = launch_tool(&hub, &tool_id, &[])?;
    let exe = match &found.launch {
        LaunchSpec::Exec { exe, .. } => exe.clone(),
        _ => found.location.clone(),
    };
    Ok(start_dock(&window, &hub, "tools", &tool_id, &exe, pid))
}

#[cfg(windows)]
fn start_dock(
    window: &tauri::Window,
    hub: &Hub,
    slot: &str,
    id: &str,
    exe: &str,
    pid: u32,
) -> dock::DockState {
    let st = dock::begin(slot, id, exe, pid);
    place_dock(window, hub);
    st
}

#[cfg(not(windows))]
fn start_dock(_: &tauri::Window, _: &Hub, _: &str, _: &str, _: &str, _: u32) -> dock::DockState {
    dock::DockState::default()
}

#[tauri::command]
fn dock_poll(
    window: tauri::Window,
    hub: State<'_, Hub>,
    slot: String,
) -> CmdResult<dock::DockState> {
    let st = dock::poll(dock_slot(&slot)?);
    if st.docked {
        place_dock(&window, &hub);
    }
    Ok(st)
}

/// A screen reports the box (CSS px) its docked window should cover, or hides it.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn dock_place(
    window: tauri::Window,
    hub: State<'_, Hub>,
    slot: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    visible: bool,
) -> CmdResult<()> {
    let slot = dock_slot(&slot)?;
    if let Ok(mut b) = hub.dock_box.lock() {
        if visible {
            b.insert(slot.to_string(), (x, y, w, h));
        } else {
            b.remove(slot);
        }
    }
    place_dock(&window, &hub);
    Ok(())
}

#[tauri::command]
fn dock_undock(hub: State<'_, Hub>, slot: String) -> CmdResult<dock::DockState> {
    let slot = dock_slot(&slot)?;
    if let Ok(mut b) = hub.dock_box.lock() {
        b.remove(slot);
    }
    Ok(dock::undock(Some(slot)))
}

/// CSS boxes in the window -> screen pixels, then move each docked window there.
fn place_dock(window: &tauri::Window, hub: &Hub) {
    let boxes = hub.dock_box.lock().map(|b| b.clone()).unwrap_or_default();
    let origin = (|| {
        if window.is_minimized().unwrap_or(false) {
            return None;
        }
        Some((window.inner_position().ok()?, window.scale_factor().ok()?))
    })();
    for slot in ["tools", "browser"] {
        let rect = origin.as_ref().and_then(|(pos, k)| {
            let (x, y, w, h) = *boxes.get(slot)?;
            Some((
                pos.x + (x * k).round() as i32,
                pos.y + (y * k).round() as i32,
                (w * k).round() as i32,
                (h * k).round() as i32,
            ))
        });
        dock::place(slot, rect);
    }
}

// ---------- your own browser, docked ----------

/// The browser the Browser tab docks: the one you picked, else Firefox.
fn dock_browser_exe(cfg: &AppConfig) -> Option<String> {
    let picked = cfg.browser.custom_path.trim();
    if !picked.is_empty() && std::path::Path::new(picked).is_file() {
        return Some(picked.to_string());
    }
    firefox::detect(&cfg.browser.firefox_path)
        .path
        .filter(|p| p.to_lowercase().ends_with(".exe"))
}

/// Start your browser (optionally at a link) and dock it into the Browser tab (Windows).
#[tauri::command]
fn browser_dock(
    window: tauri::Window,
    hub: State<'_, Hub>,
    url: Option<String>,
) -> CmdResult<dock::DockState> {
    let url = url.unwrap_or_default();
    if !(url.is_empty() || url.starts_with("https://")) {
        return Err(err("UNSUPPORTED", "Only https:// links can be opened."));
    }
    let exe = dock_browser_exe(&hub.cfg()).ok_or_else(|| {
        err(
            "NOT_FOUND",
            "No browser picked yet. Use Pick browser to choose its program.",
        )
    })?;
    let args = if url.is_empty() { vec![] } else { vec![url] };
    let pid = tools::spawn(&LaunchSpec::Exec {
        exe: exe.clone(),
        args,
    })
    .map_err(|e| err("IO", format!("Could not start your browser: {e}")))?;
    Ok(start_dock(&window, &hub, "browser", "browser", &exe, pid))
}

/// Native file picker for the browser to dock. Runs in Rust so the webview never supplies a path.
#[tauri::command]
async fn browser_pick(app: AppHandle) -> CmdResult<AppConfig> {
    let mut dlg = app.dialog().file().set_title("Pick your browser's program");
    if cfg!(windows) {
        dlg = dlg.add_filter("Programs", &["exe"]);
    }
    let hub = app.state::<Hub>();
    let Some(picked) = dlg.blocking_pick_file() else {
        return Ok(hub.cfg());
    };
    let path = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    let path = std::fs::canonicalize(&path).map_or(path, |p| plain_path(&p));
    if !path.is_file() || path.to_string_lossy().starts_with("\\\\") {
        return Err(err("IO", "Please pick a program file on this computer."));
    }
    hub.update(|c| c.browser.custom_path = path.display().to_string())?;
    Ok(hub.cfg())
}

// ---------- Minecraft mods ----------

fn find_game(hub: &Hub, game_id: &str) -> CmdResult<Game> {
    hub.games
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .iter()
        .find(|g| g.id == game_id)
        .cloned()
        .filter(|g| minecraft::is_minecraft(g) || g.source == SourceKind::R2modman)
        .ok_or_else(|| {
            err(
                "NOT_FOUND",
                "That modpack isn't in the library. Try rescanning.",
            )
        })
}

#[tauri::command]
async fn mods_list(app: AppHandle, game_id: String) -> CmdResult<Vec<minecraft::ModInfo>> {
    let g = find_game(&app.state::<Hub>(), &game_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        if g.source == SourceKind::R2modman {
            r2modman::list_mods(&g)
        } else {
            minecraft::list_mods(&g)
        }
    })
    .await
    .map_err(|e| err("IO", e.to_string()))
}

#[tauri::command]
async fn mod_set(
    app: AppHandle,
    game_id: String,
    file: String,
    enabled: bool,
) -> CmdResult<Vec<minecraft::ModInfo>> {
    let g = find_game(&app.state::<Hub>(), &game_id)?;
    if g.source == SourceKind::R2modman {
        return Err(err("IO", "Switch r2modman mods on or off in r2modman."));
    }
    tauri::async_runtime::spawn_blocking(move || {
        minecraft::set_mod(&g, &file, enabled).map(|_| minecraft::list_mods(&g))
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?
    .map_err(|e| err("IO", e))
}

#[tauri::command]
fn mods_open_folder(app: AppHandle, hub: State<'_, Hub>, game_id: String) -> CmdResult<()> {
    let g = find_game(&hub, &game_id)?;
    let dir = if g.source == SourceKind::R2modman {
        r2modman::plugins_dir(&g)
    } else {
        minecraft::mods_dir(&g)
    }
    .ok_or_else(|| err("NOT_FOUND", "This pack has no mods folder."))?;
    app.opener()
        .open_path(dir.display().to_string(), None::<&str>)
        .map_err(|e| err("IO", e.to_string()))
}

// ---------- market ----------

#[tauri::command]
async fn market_wishlist(app: AppHandle) -> CmdResult<Vec<market::Deal>> {
    let hub = app.state::<Hub>();
    let account = hub
        .steam_account
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .clone()
        .unwrap_or_default();
    let region = hub.cfg().market.region;
    tauri::async_runtime::spawn_blocking(move || market::steam_wishlist(&account, &region))
        .await
        .map_err(|e| err("IO", e.to_string()))?
        .map_err(|e| err("NETWORK", e))
}

/// Windows `canonicalize` returns `\\?\C:\...`; turn that back into `C:\...`.
/// Network paths (`\\?\UNC\...`) keep their `\\` start so the caller can refuse them.
fn plain_path(p: &std::path::Path) -> std::path::PathBuf {
    let s = p.to_string_lossy();
    match s.strip_prefix(r"\\?\") {
        Some(rest) if !rest.starts_with(r"UNC\") => rest.into(),
        Some(rest) => format!(r"\\{}", &rest[4..]).into(),
        None => p.to_path_buf(),
    }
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
    let path = std::fs::canonicalize(&path).map_or(path, |p| plain_path(&p));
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

// ---------- mounted panels (Discord, browser, Steam, GOG), fullscreen, split ----------

fn kind_of(name: &str) -> CmdResult<panels::Kind> {
    panels::Kind::parse(name).ok_or_else(|| err("NOT_FOUND", "Unknown panel"))
}

/// Place a panel over the rectangle the calling window's UI reserved for it (CSS pixels).
#[tauri::command]
async fn panel_show(
    app: AppHandle,
    window: tauri::Window,
    name: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
) -> CmdResult<()> {
    panels::show(&app, &window, kind_of(&name)?, x, y, w, h).map_err(|e| err("IO", e.to_string()))
}

#[tauri::command]
async fn panel_hide(app: AppHandle, window: tauri::Window, name: String) -> CmdResult<()> {
    panels::hide(&app, &window, kind_of(&name)?).map_err(|e| err("IO", e.to_string()))
}

/// Address bar: go to a URL or search for the text. "home" goes to the panel's start page.
#[tauri::command]
fn panel_go(
    app: AppHandle,
    window: tauri::Window,
    name: String,
    address: String,
) -> CmdResult<String> {
    let kind = kind_of(&name)?;
    let url = if address == "home" {
        kind.home().parse().ok()
    } else {
        panels::parse_address(&address)
    }
    .ok_or_else(|| err("UNSUPPORTED", "Type an address or something to search for."))?;
    let v = panels::get(&app, &window, kind)
        .ok_or_else(|| err("NOT_FOUND", "That panel isn't open yet"))?;
    v.navigate(url.clone())
        .map_err(|e| err("IO", e.to_string()))?;
    Ok(url.to_string())
}

/// Back / forward / reload.
#[tauri::command]
fn panel_nav(app: AppHandle, window: tauri::Window, name: String, action: String) -> CmdResult<()> {
    let v = panels::get(&app, &window, kind_of(&name)?)
        .ok_or_else(|| err("NOT_FOUND", "That panel isn't open yet"))?;
    let js = match action.as_str() {
        "back" => "history.back()",
        "forward" => "history.forward()",
        "reload" => "location.reload()",
        _ => return Err(err("UNSUPPORTED", "Unknown action")),
    };
    v.eval(js).map_err(|e| err("IO", e.to_string()))
}

/// Toggle (or set) fullscreen for the calling window. Returns the new state.
#[tauri::command]
fn window_fullscreen(window: tauri::Window, on: Option<bool>) -> CmdResult<bool> {
    let next = on.unwrap_or(!window.is_fullscreen().unwrap_or(false));
    window
        .set_fullscreen(next)
        .map_err(|e| err("IO", e.to_string()))?;
    Ok(next)
}

const SPLIT_TABS: [&str; 7] = [
    "library",
    "market",
    "tools",
    "browser",
    "community",
    "settings",
    "discord",
];

/// Pop a screen out into its own hub window (for a second monitor).
#[tauri::command]
async fn window_split(app: AppHandle, tab: String) -> CmdResult<()> {
    if !SPLIT_TABS.contains(&tab.as_str()) {
        return Err(err("UNSUPPORTED", "Unknown screen"));
    }
    let n = (2..100)
        .find(|n| app.get_window(&format!("hub-{n}")).is_none())
        .ok_or_else(|| err("IO", "Too many windows"))?;
    let title = format!("Requiem Hub · {}", tab[..1].to_uppercase() + &tab[1..]);
    let window = tauri::window::WindowBuilder::new(&app, format!("hub-{n}"))
        .title(title)
        .inner_size(1100.0, 760.0)
        .min_inner_size(640.0, 480.0)
        .background_color(tauri::window::Color(13, 10, 20, 255))
        .build()
        .map_err(|e| err("IO", e.to_string()))?;
    let size = window
        .inner_size()
        .and_then(|s| Ok(s.to_logical::<f64>(window.scale_factor()?)))
        .map_err(|e| err("IO", e.to_string()))?;
    window
        .add_child(
            tauri::WebviewBuilder::new(
                format!("ui-{n}"),
                tauri::WebviewUrl::App(format!("index.html?solo={tab}").into()),
            )
            .auto_resize()
            .disable_drag_drop_handler(),
            tauri::LogicalPosition::new(0.0, 0.0),
            size,
        )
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
            // Main window holds several webviews: the hub UI ("main") plus the
            // Discord and browser panels, added later over spots the UI reserves.
            let window = tauri::window::WindowBuilder::new(app, "main")
                .title("Requiem Hub")
                .inner_size(1366.0, 820.0)
                .min_inner_size(1100.0, 680.0)
                .background_color(tauri::window::Color(13, 10, 20, 255))
                .build()?;
            let size = window
                .inner_size()?
                .to_logical::<f64>(window.scale_factor()?);
            window.add_child(
                tauri::WebviewBuilder::new("main", tauri::WebviewUrl::App(Default::default()))
                    .auto_resize()
                    // Let the page handle drag and drop (games onto folders).
                    .disable_drag_drop_handler(),
                tauri::LogicalPosition::new(0.0, 0.0),
                size,
            )?;
            // Keep a docked tool glued to the hub when the hub moves or resizes.
            window.on_window_event({
                let w = window.clone();
                move |ev| match ev {
                    tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
                        if let Some(hub) = w.app_handle().try_state::<Hub>() {
                            place_dock(&w, &hub);
                        }
                    }
                    tauri::WindowEvent::Focused(true) => dock::bring_to_front(),
                    // Give the tool its frame back before the hub goes away.
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                        dock::undock(None);
                    }
                    _ => {}
                }
            });
            app.manage(Hub {
                config_path,
                app_data,
                config: Mutex::new(cfg),
                games: Mutex::new(vec![]),
                steam_account: Mutex::new(None),
                dock_box: Mutex::new(std::collections::BTreeMap::new()),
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
            game_open_folder,
            tools_list,
            tool_launch,
            tool_browse,
            tool_set,
            browser_status,
            browser_open,
            wizard_detect_all,
            wizard_finish,
            panel_show,
            panel_hide,
            panel_go,
            panel_nav,
            window_fullscreen,
            window_split,
            mods_list,
            mod_set,
            mods_open_folder,
            market_wishlist,
            dock_launch,
            browser_dock,
            browser_pick,
            art_pick,
            steam_fonts,
            art_clear,
            dock_poll,
            dock_place,
            dock_undock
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
    use super::plain_path;
    use std::path::Path;

    #[test]
    fn art_keys_are_file_safe() {
        assert_eq!(super::art_key("steam:294100"), "steam_294100");
        assert_eq!(
            super::art_key("r2modman:Lethal/My Pro..file"),
            "r2modman_Lethal_My_Pro__file"
        );
    }

    #[test]
    fn plain_path_strips_verbatim_prefix_but_keeps_network_marker() {
        let p = plain_path(Path::new(r"\\?\D:\Games\RimSort\RimSort.exe"));
        assert_eq!(p, Path::new(r"D:\Games\RimSort\RimSort.exe"));
        let p = plain_path(Path::new(r"\\?\UNC\nas\share\a.exe"));
        assert!(p.to_string_lossy().starts_with(r"\\nas"));
        assert_eq!(plain_path(Path::new("/opt/a")), Path::new("/opt/a"));
    }
}
