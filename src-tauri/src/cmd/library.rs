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

/// Leave out Heroic's "owned, not installed" games that GOG Galaxy or the Epic launcher
/// already gave us.
fn drop_heroic_doubles(games: &mut Vec<Game>) {
    let have: std::collections::HashSet<String> = games
        .iter()
        .filter(|g| matches!(g.source, SourceKind::Gog | SourceKind::Epic))
        .map(|g| steamweb::plain(&g.title))
        .collect();
    games.retain(|g| {
        g.source != SourceKind::Heroic || g.installed || !have.contains(&steamweb::plain(&g.title))
    });
}

/// Add the Steam games you own but haven't installed, and use Steam's all-PC play
/// time where it's higher than this PC's. Uses your Steam key; the last answer is
/// kept in app data so it still works offline.
async fn merge_owned(
    app: &AppHandle,
    games: &mut Vec<Game>,
    root: Option<&str>,
    account: Option<&str>,
) {
    let (Some(key), Some(sid)) = (steamweb::key(), account.and_then(market::steamid64)) else {
        return;
    };
    let cache = app.state::<Hub>().app_data.join("steam_owned.json");
    let owned =
        tauri::async_runtime::spawn_blocking(move || match steamweb::owned_games(&key, sid) {
            Ok(list) if !list.is_empty() => {
                if let Ok(text) = serde_json::to_string(&list) {
                    let _ = std::fs::write(&cache, text);
                }
                list
            }
            _ => std::fs::read_to_string(&cache)
                .ok()
                .and_then(|t| serde_json::from_str::<Vec<steamweb::Owned>>(&t).ok())
                .unwrap_or_default(),
        })
        .await
        .unwrap_or_default();
    let root = root.map(std::path::PathBuf::from);
    for o in owned {
        let id = format!("steam:{}", o.appid);
        if let Some(g) = games.iter_mut().find(|g| g.id == id) {
            if o.minutes > g.playtime_minutes.unwrap_or(0) {
                g.playtime_minutes = Some(o.minutes);
            }
            if o.last_played > g.last_played.unwrap_or(0) {
                g.last_played = Some(o.last_played);
            }
        } else if let Some(g) =
            steam::owned_game(root.as_deref(), o.appid, &o.name, o.minutes, o.last_played)
        {
            games.push(g);
        }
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
        if lib.heroic.enabled {
            found.add(heroic::scan(), None);
        }
        if lib.lutris.enabled {
            let (g, w) = lutris::scan();
            found.add(g, w);
        }
        if lib.launchers.enabled {
            found.add(launchers::scan(), None);
        }
        drop_heroic_doubles(&mut found.games);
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
        merge_owned(
            &app,
            &mut games,
            steam_root.as_deref(),
            account_id.as_deref(),
        )
        .await;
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
pub(crate) async fn game_launch(
    app: AppHandle,
    game_id: String,
    tool_id: Option<String>,
) -> CmdResult<()> {
    // Off the UI thread: the hub never freezes while a game (or a modded profile) starts.
    tauri::async_runtime::spawn_blocking(move || game_launch_now(&app, game_id, tool_id))
        .await
        .map_err(|e| err("IO", e.to_string()))?
}

fn game_launch_now(app: &AppHandle, game_id: String, tool_id: Option<String>) -> CmdResult<()> {
    let hub = app.state::<Hub>();
    let via_tool = tool_id
        .as_deref()
        .is_some_and(|t| !t.is_empty() && t != "default");
    let cfg = hub.cfg();
    let opts = cfg
        .library
        .launch
        .get(&game_id)
        .cloned()
        .unwrap_or_default();
    if cfg.library.snapshot_before_launch && !via_tool {
        if let Ok((kind, dir)) = super::hubdata::snapshot_target(&hub, &game_id) {
            let _ =
                hubdata::snapshot_take(&hub.app_data, &game_id, kind, &dir, super::hubdata::now());
        }
    }
    if !via_tool && !opts.pre.trim().is_empty() {
        launchopts::run_hook(&opts.pre)
            .map_err(|e| err("IO", format!("Pre-launch command: {e}")))?;
    }
    let (game, pid) = launch_game(app, &hub, game_id, tool_id)?;
    let watch = match (game.source, pid) {
        _ if via_tool => None,
        (SourceKind::Steam, _) => game.native_id.parse().ok().map(presence::Watch::SteamApp),
        (_, Some(pid)) => Some(presence::Watch::Pid(pid)),
        _ => None,
    };
    if let Some(w) = watch.clone() {
        watch_session(app.clone(), game.id.clone(), w, opts.post, cfg.library.play);
    }
    // Discord "Playing ..." (only when we can tell when the game closes).
    let d = cfg.discord;
    if d.enabled && d.rich_presence {
        if let Some(w) = watch {
            let image = game
                .header_url
                .clone()
                .or_else(|| game.cover_url.clone())
                .or_else(|| {
                    (game.source == SourceKind::Steam).then(|| {
                        format!(
                            "https://cdn.cloudflare.steamstatic.com/steam/apps/{}/header.jpg",
                            game.native_id
                        )
                    })
                });
            presence::start(
                d.app_id,
                d.show_game_name.then(|| game.title.clone()),
                image,
                w,
            );
        }
    }
    Ok(())
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Session {
    game_id: String,
    secs: u64,
}

/// Follow a game the hub started until it closes: keep the screen on and tuck the hub
/// away meanwhile (if you want that), then report the session (time played,
/// and a very short one may be a crash) and run its post-exit command.
fn watch_session(
    app: AppHandle,
    game_id: String,
    watch: presence::Watch,
    post: String,
    play: config::PlayCfg,
) {
    std::thread::spawn(move || {
        let running = || match &watch {
            presence::Watch::SteamApp(id) => presence::steam_running_app() == Some(*id),
            presence::Watch::Pid(pid) => presence::pid_alive(*pid),
        };
        // Steam takes a moment to start the game: give it two minutes to show up.
        let mut started = None;
        for _ in 0..60 {
            if running() {
                started = Some(std::time::Instant::now());
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(2));
        }
        let Some(t) = started else { return };
        let awake = play.keep_awake.then(awake::Awake::new).flatten();
        let window = app.get_window("main").filter(|_| play.tuck_away);
        let tucked = window.filter(|w| !w.is_minimized().unwrap_or(true) && w.minimize().is_ok());
        while running() {
            std::thread::sleep(std::time::Duration::from_secs(2));
        }
        drop(awake);
        // Bring the hub back, unless this was only a small starter program that closed
        // right away (the real game may be on screen now).
        if let Some(w) = tucked.filter(|_| t.elapsed().as_secs() >= 20) {
            let _ = w.unminimize();
        }
        use tauri::Emitter;
        let _ = app.emit(
            "game:session",
            Session {
                game_id,
                secs: t.elapsed().as_secs(),
            },
        );
        if !post.trim().is_empty() {
            let _ = launchopts::run_hook(&post);
        }
    });
}

/// Start a game; returns it and the process id when the hub started a program itself.
fn launch_game(
    app: &AppHandle,
    hub: &Hub,
    game_id: String,
    tool_id: Option<String>,
) -> CmdResult<(Game, Option<u32>)> {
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
        return launch_tool(hub, &tid, &args).map(|_| (game, None));
    }
    if game.source == SourceKind::R2modman {
        if let Some(spec) = r2modman_modded(hub, &game)? {
            return tools::spawn(&spec)
                .map(|_| (game, None))
                .map_err(|e| err("IO", format!("Could not start Steam: {e}")));
        }
    }
    let cfg = hub.cfg();
    let Some(opts) = cfg.library.launch.get(&game.id) else {
        let pid = match &game.launch {
            LaunchSpec::Uri { uri } => open_uri(app, uri).map(|_| None),
            LaunchSpec::Tool { tool_id, args } => launch_tool(hub, tool_id, args).map(|_| None),
            spec => tools::spawn(spec).map(Some).map_err(|e| err("IO", e)),
        }?;
        return Ok((game, pid));
    };
    // Your launch options for this game (hub launches only).
    let is_steam = game.source == SourceKind::Steam;
    let steam_cmd = (is_steam && !opts.args.trim().is_empty())
        .then(|| steam_command(&cfg.library.steam.root_override))
        .flatten();
    if is_steam && !opts.args.trim().is_empty() && steam_cmd.is_none() {
        return Err(err(
            "NOT_FOUND",
            "Couldn't find Steam to pass your launch options to.",
        ));
    }
    let roots = steam::candidate_roots(&cfg.library.steam.root_override);
    let runner_path;
    let runner = match (&game.launch, opts.proton.is_empty(), cfg!(windows)) {
        (LaunchSpec::Exec { .. }, false, false) => {
            let pick = launchopts::protons(
                &roots,
                &steam::library_dirs(&cfg.library.steam.root_override),
            )
            .into_iter()
            .chain(launchopts::wines(app.path().home_dir().ok().as_deref()))
            .find(|p| p.name == opts.proton)
            .ok_or_else(|| {
                err(
                    "NOT_FOUND",
                    format!(
                        "{} isn't installed any more. Pick another one.",
                        opts.proton
                    ),
                )
            })?;
            let prefix = proton_prefix(app, &game.id)?;
            if pick.wine {
                runner_path = (
                    std::path::PathBuf::from(pick.path),
                    prefix.join("pfx"),
                    std::path::PathBuf::new(),
                );
                Some(launchopts::Runner::Wine {
                    bin: &runner_path.0,
                    prefix: &runner_path.1,
                })
            } else {
                let client = roots
                    .first()
                    .cloned()
                    .ok_or_else(|| err("NOT_FOUND", "Proton needs Steam installed."))?;
                runner_path = (std::path::PathBuf::from(pick.path), prefix, client);
                Some(launchopts::Runner::Proton {
                    script: &runner_path.0,
                    compat: &runner_path.1,
                    client: &runner_path.2,
                })
            }
        }
        _ => None,
    };
    let p = launchopts::plan(
        &game.launch,
        is_steam.then_some(game.native_id.as_str()),
        opts,
        steam_cmd,
        runner,
    );
    let p = if cfg!(windows) || !matches!(p.spec, LaunchSpec::Exec { .. }) || is_steam {
        p
    } else {
        let words = launchopts::wrappers(opts, screen_size(app));
        for (name, label) in WRAPPERS {
            if words.iter().any(|w| w == name) && !tools::on_host(name) {
                return Err(err(
                    "NOT_FOUND",
                    format!(
                        "{label} isn't installed. Turn it off in Launch options, or install it."
                    ),
                ));
            }
        }
        launchopts::wrap(p, &words)
    };
    let pid = match &p.spec {
        LaunchSpec::Uri { uri } => open_uri(app, uri).map(|_| None),
        LaunchSpec::Tool { tool_id, args } => {
            let mut a = args.clone();
            a.extend(launchopts::split_args(&opts.args));
            launch_tool(hub, tool_id, &a).map(|_| None)
        }
        // Steam started with -applaunch exits right away; the game is followed through Steam instead.
        spec => tools::spawn_with(spec, &p.env, p.cwd.as_deref())
            .map(|pid| (!is_steam).then_some(pid))
            .map_err(|e| err("IO", e)),
    }?;
    Ok((game, pid))
}

/// Linux programs that can go around a game, and their names.
const WRAPPERS: [(&str, &str); 3] = [
    ("gamemoderun", "GameMode"),
    ("mangohud", "MangoHud"),
    ("gamescope", "Gamescope"),
];

/// Your main screen in pixels.
fn screen_size(app: &AppHandle) -> (u32, u32) {
    app.primary_monitor()
        .ok()
        .flatten()
        .map(|m| (m.size().width, m.size().height))
        .filter(|(w, h)| *w > 0 && *h > 0)
        .unwrap_or((1920, 1080))
}

/// The same switches as a line for a Steam game's own launch options (the hub can't
/// put programs in front of a game Steam starts).
#[tauri::command]
pub(crate) fn steam_launch_line(app: AppHandle, opts: config::LaunchOptsCfg) -> String {
    let mut words = launchopts::wrappers(&opts, screen_size(&app));
    words.push("%command%".into());
    words.join(" ")
}

/// How to call Steam with arguments: steam.exe, the `steam` command, or the Steam Flatpak.
fn steam_command(root_override: &str) -> Option<LaunchSpec> {
    let roots = steam::candidate_roots(root_override);
    if cfg!(windows) {
        return roots
            .into_iter()
            .map(|r| r.join("steam.exe"))
            .find(|p| p.is_file())
            .map(|p| LaunchSpec::Exec {
                exe: p.display().to_string(),
                args: vec![],
            });
    }
    if let Some(s) = tools::which("steam") {
        return Some(LaunchSpec::Exec {
            exe: s.display().to_string(),
            args: vec![],
        });
    }
    roots
        .first()
        .filter(|r| r.to_string_lossy().contains("com.valvesoftware.Steam"))
        .map(|_| LaunchSpec::Flatpak {
            app_id: "com.valvesoftware.Steam".into(),
            args: vec![],
        })
}

/// The hub's own Proton prefix for a game you added (one per game, in the hub's data folder).
fn proton_prefix(app: &AppHandle, game_id: &str) -> CmdResult<std::path::PathBuf> {
    let safe: String = game_id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    let dir = app
        .state::<Hub>()
        .app_data
        .join("proton-prefixes")
        .join(safe);
    std::fs::create_dir_all(&dir).map_err(|e| err("IO", e.to_string()))?;
    Ok(dir)
}

/// Proton builds you can pick for a Windows game you added (Linux), and which
/// Proton Steam uses for each Steam game (read-only, from Steam's config).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProtonInfo {
    protons: Vec<launchopts::Proton>,
    steam_picks: std::collections::HashMap<String, String>,
    /// Which of gamemoderun, mangohud and gamescope are installed.
    wrappers: Vec<&'static str>,
}

#[tauri::command]
pub(crate) async fn proton_list(app: AppHandle, hub: State<'_, Hub>) -> CmdResult<ProtonInfo> {
    let root_override = hub.cfg().library.steam.root_override;
    let home = app.path().home_dir().ok();
    tauri::async_runtime::spawn_blocking(move || {
        let roots = steam::candidate_roots(&root_override);
        ProtonInfo {
            protons: if cfg!(windows) {
                Vec::new()
            } else {
                let mut v = launchopts::protons(&roots, &steam::library_dirs(&root_override));
                v.extend(launchopts::wines(home.as_deref()));
                v
            },
            steam_picks: roots
                .first()
                .map(|r| steam::compat_picks(r))
                .unwrap_or_default(),
            wrappers: WRAPPERS
                .iter()
                .map(|(name, _)| *name)
                .filter(|name| cfg!(not(windows)) && tools::on_host(name))
                .collect(),
        }
    })
    .await
    .map_err(|e| err("IO", e.to_string()))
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

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DiskUse {
    game: u64,
    snapshots: u64,
    snapshot_count: usize,
}

/// How much disk a game takes: its folder and the hub's mod snapshots of it.
#[tauri::command]
pub(crate) async fn game_disk(app: AppHandle, game_id: String) -> CmdResult<DiskUse> {
    let hub = app.state::<Hub>();
    let dir = find_any_game(&hub, &game_id)?.install_dir;
    let data = hub.app_data.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let snaps = hubdata::snapshots_dir(&data, &game_id);
        DiskUse {
            game: dir
                .map(|d| backups::dir_size(std::path::Path::new(&d)))
                .unwrap_or(0),
            snapshots: backups::dir_size(&snaps),
            snapshot_count: hubdata::snapshot_list(&data, &game_id).len(),
        }
    })
    .await
    .map_err(|e| err("IO", e.to_string()))
}

/// Delete every mod snapshot of a game but the newest.
#[tauri::command]
pub(crate) fn snapshots_purge(hub: State<'_, Hub>, game_id: String) {
    backups::prune(&hubdata::snapshots_dir(&hub.app_data, &game_id), 1);
}

/// Linux: open the game's own Windows folder (C: drive of its prefix).
#[tauri::command]
pub(crate) fn prefix_open(app: AppHandle, game_id: String) -> CmdResult<()> {
    let c = proton_prefix(&app, &game_id)?.join("pfx/drive_c");
    std::fs::create_dir_all(&c).map_err(|e| err("IO", e.to_string()))?;
    app.opener()
        .open_path(c.display().to_string(), None::<&str>)
        .map_err(|e| err("IO", e.to_string()))
}

/// Linux: start Winetricks on the game's prefix.
#[tauri::command]
pub(crate) fn prefix_winetricks(app: AppHandle, game_id: String) -> CmdResult<()> {
    let prefix = proton_prefix(&app, &game_id)?.join("pfx");
    let wt = tools::which("winetricks")
        .ok_or_else(|| err("NOT_FOUND", "Winetricks isn't installed (on Bazzite it's already there; elsewhere install the winetricks package)."))?;
    let spec = LaunchSpec::Exec {
        exe: wt.display().to_string(),
        args: vec!["--gui".into()],
    };
    tools::spawn_with(
        &spec,
        &[("WINEPREFIX".into(), prefix.display().to_string())],
        None,
    )
    .map(|_| ())
    .map_err(|e| err("IO", e))
}
