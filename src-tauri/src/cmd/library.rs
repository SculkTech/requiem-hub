//! The game library: scanning every store, launching games, opening folders.

use crate::*;

// ---------- library ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LibraryResult {
    games: Vec<Game>,
    soundtracks: Vec<soundtracks::Soundtrack>,
    steam_root: Option<String>,
    account_id: Option<String>,
    warnings: Vec<String>,
}

pub(crate) fn bind_tools(games: &mut [Game], cfg: &AppConfig) {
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

/// Games and warnings gathered from the stores.
#[derive(Default)]
struct Found {
    games: Vec<Game>,
    warnings: Vec<String>,
}

impl Found {
    fn add(&mut self, games: Vec<Game>, warnings: impl IntoIterator<Item = String>) {
        self.games.extend(games);
        self.warnings.extend(warnings);
    }
}

#[tauri::command]
pub(crate) async fn library_scan(app: AppHandle) -> CmdResult<LibraryResult> {
    let hub = app.state::<Hub>();
    let cfg = hub.cfg();
    let lib = cfg.library.clone();
    let (scan, found, r2) = tauri::async_runtime::spawn_blocking(move || {
        let steam = lib
            .steam
            .enabled
            .then(|| steam::scan(&lib.steam.root_override, &lib.steam.userdata_id));
        // Every other store just hands back games plus warnings.
        let mut found = Found::default();
        if lib.gog.enabled {
            let g = gog::scan();
            found.add(g.games, g.warnings);
        }
        if lib.curseforge.enabled {
            let (dir, packs) = curseforge::scan(&lib.curseforge.instances_dir);
            let empty = dir.is_some() && packs.is_empty();
            found.add(
                packs,
                empty.then(|| "CurseForge folder found, but no modpacks in it".to_string()),
            );
            // Prism Launcher and Modrinth App instances ride on the same "Minecraft" switch.
            found.add(minecraft::scan_prism(), None);
            found.add(minecraft::scan_modrinth(), None);
        }
        if lib.itch.enabled {
            let (g, w) = itch::scan();
            found.add(g, w);
        }
        let r2 = if lib.r2modman.enabled {
            r2modman::scan(&lib.r2modman.data_dir)
        } else {
            Vec::new()
        };
        (steam, found, r2)
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?;

    let mut games = Vec::new();
    let mut warnings = Vec::new();
    let (mut steam_root, mut account_id) = (None, None);
    let mut music = Vec::new();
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
        // Let the player read just the soundtrack folders.
        for s in &scan.soundtracks {
            let _ = app.asset_protocol_scope().allow_directory(&s.dir, true);
            if let Some(c) = &s.cover_path {
                let _ = app.asset_protocol_scope().allow_file(c);
            }
        }
        music = scan.soundtracks;
    }
    // Pack logos and GOG Galaxy's cached art: allow just those files.
    for p in found
        .games
        .iter()
        .flat_map(|g| [g.cover_path.as_ref(), g.header_path.as_ref()])
        .flatten()
    {
        let _ = app.asset_protocol_scope().allow_file(p);
    }
    warnings.extend(found.warnings);
    games.extend(found.games);
    games.extend(custom_games(&cfg));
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
            if let Some(p) = art_file(&art, &art_slot(&g.id, false)) {
                g.cover_path = Some(p.display().to_string());
            }
            if let Some(p) = art_file(&art, &art_slot(&g.id, true)) {
                g.header_path = Some(p.display().to_string());
            }
        }
    }
    *hub.games.lock().map_err(|e| err("IO", e.to_string()))? = games.clone();
    Ok(LibraryResult {
        games,
        soundtracks: music,
        steam_root,
        account_id,
        warnings,
    })
}

/// Steam's UI font files from your Steam install (weight, path); the page loads them.
#[tauri::command]
pub(crate) fn steam_fonts(app: AppHandle, hub: State<'_, Hub>) -> Vec<(u16, String)> {
    let fonts = steam::ui_fonts(&hub.cfg().library.steam.root_override);
    fonts
        .into_iter()
        .filter(|(_, p)| app.asset_protocol_scope().allow_file(p).is_ok())
        .map(|(w, p)| (w, p.display().to_string()))
        .collect()
}

pub(crate) fn find_any_game(hub: &Hub, game_id: &str) -> CmdResult<Game> {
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
pub(crate) fn game_open_folder(
    app: AppHandle,
    hub: State<'_, Hub>,
    game_id: String,
) -> CmdResult<()> {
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

pub(crate) fn open_uri(app: &AppHandle, uri: &str) -> CmdResult<()> {
    app.opener()
        .open_url(uri, None::<&str>)
        .map_err(|e| err("IO", e.to_string()))
}

/// Launch a game from the scanned library (by id only; the webview can't pass a program path).
/// With `tool_id`, starts that bound mod manager instead.
#[tauri::command]
pub(crate) fn game_launch(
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
pub(crate) fn r2modman_modded(hub: &Hub, game: &Game) -> CmdResult<Option<LaunchSpec>> {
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
