//! Mods & Tools: the tool registry, picking a tool's program, and snap-dock.

use crate::*;

// ---------- tools ----------

#[tauri::command]
pub(crate) async fn tools_list(app: AppHandle) -> Vec<ToolInfo> {
    let cfg = app.state::<Hub>().cfg();
    tauri::async_runtime::spawn_blocking(move || tools::list(&cfg.tools))
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub(crate) fn tool_launch(hub: State<'_, Hub>, tool_id: String) -> CmdResult<()> {
    launch_tool(&hub, &tool_id, &[]).map(|_| ())
}

/// Start a registry tool, optionally with extra arguments (e.g. Prism's `--launch <pack>`).
/// Returns the new process id.
pub(crate) fn launch_tool(hub: &Hub, tool_id: &str, extra: &[String]) -> CmdResult<u32> {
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

/// Every dock slot (one per screen that can hold a docked window).
pub(crate) const DOCK_SLOTS: [&str; 4] = ["tools", "browser", "mods", "music"];

pub(crate) fn dock_slot(slot: &str) -> CmdResult<&'static str> {
    match slot {
        "tools" => Ok("tools"),
        "browser" => Ok("browser"),
        "mods" => Ok("mods"),
        "music" => Ok("music"),
        _ => Err(err("NOT_FOUND", "Unknown dock")),
    }
}

/// Start a tool and dock its window into a screen (Windows): Mods & Tools by default,
/// or the Mods screen. With a game, Vortex opens straight on that game.
#[tauri::command]
pub(crate) fn dock_launch(
    window: tauri::Window,
    hub: State<'_, Hub>,
    tool_id: String,
    slot: Option<String>,
    game_id: Option<String>,
) -> CmdResult<dock::DockState> {
    let slot = dock_slot(slot.as_deref().unwrap_or("tools"))?;
    let extra = match game_id {
        Some(g) if tool_id == "vortex" => vortex::args_for(&find_any_game(&hub, &g)?.native_id),
        _ => Vec::new(),
    };
    let def = tools::find_def(&tool_id).ok_or_else(|| err("NOT_FOUND", "Unknown tool"))?;
    let found = tools::resolve(&def, hub.cfg().tools.get(&tool_id)).ok_or_else(|| {
        err(
            "NOT_FOUND",
            format!("{} wasn't found. Use Browse to point at it.", def.name),
        )
    })?;
    let exe = match &found.launch {
        LaunchSpec::Exec { exe, .. } => exe.clone(),
        _ => found.location.clone(),
    };
    start_dock(&window, &hub, slot, &tool_id, &exe, || {
        launch_tool(&hub, &tool_id, &extra)
    })
}

/// Start a program with `spawn` and dock its window in `slot`. Its windows from just
/// before the start are noted, so a window the launch opens can be told apart.
#[cfg(windows)]
pub(crate) fn start_dock(
    window: &tauri::Window,
    hub: &Hub,
    slot: &str,
    id: &str,
    exe: &str,
    spawn: impl FnOnce() -> CmdResult<u32>,
) -> CmdResult<dock::DockState> {
    let before = dock::windows_of(exe);
    let pid = spawn()?;
    let st = dock::begin(slot, id, exe, pid, before);
    place_dock(window, hub);
    Ok(st)
}

#[cfg(not(windows))]
pub(crate) fn start_dock(
    _: &tauri::Window,
    _: &Hub,
    _: &str,
    _: &str,
    _: &str,
    spawn: impl FnOnce() -> CmdResult<u32>,
) -> CmdResult<dock::DockState> {
    spawn()?;
    Ok(dock::DockState::default())
}

/// Recent docking events, for "Copy docking log" in Settings.
#[tauri::command]
pub(crate) fn dock_log() -> Vec<String> {
    dock::log_lines()
}

#[tauri::command]
pub(crate) fn dock_poll(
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
pub(crate) fn dock_place(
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
pub(crate) fn dock_undock(hub: State<'_, Hub>, slot: String) -> CmdResult<dock::DockState> {
    let slot = dock_slot(&slot)?;
    if let Ok(mut b) = hub.dock_box.lock() {
        b.remove(slot);
    }
    Ok(dock::undock(Some(slot)))
}

/// CSS boxes in the window -> screen pixels, then move each docked window there.
pub(crate) fn place_dock(window: &tauri::Window, hub: &Hub) {
    let boxes = hub.dock_box.lock().map(|b| b.clone()).unwrap_or_default();
    let origin = (|| {
        if window.is_minimized().unwrap_or(false) {
            return None;
        }
        Some((window.inner_position().ok()?, window.scale_factor().ok()?))
    })();
    for slot in DOCK_SLOTS {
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

/// Windows `canonicalize` returns `\\?\C:\...`; turn that back into `C:\...`.
/// Network paths (`\\?\UNC\...`) keep their `\\` start so the caller can refuse them.
pub(crate) fn plain_path(p: &std::path::Path) -> std::path::PathBuf {
    let s = p.to_string_lossy();
    match s.strip_prefix(r"\\?\") {
        Some(rest) if !rest.starts_with(r"UNC\") => rest.into(),
        Some(rest) => format!(r"\\{}", &rest[4..]).into(),
        None => p.to_path_buf(),
    }
}

/// Native file picker for a program (an .exe on Windows). Runs in Rust so the webview
/// never supplies a path. None = the user cancelled.
pub(crate) fn pick_program(app: &AppHandle, title: String) -> CmdResult<Option<PathBuf>> {
    let mut dlg = app.dialog().file().set_title(title);
    if cfg!(windows) {
        dlg = dlg.add_filter("Programs", &["exe"]);
    }
    let Some(picked) = dlg.blocking_pick_file() else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    let path = std::fs::canonicalize(&path).map_or(path, |p| plain_path(&p));
    if !path.is_file() || path.to_string_lossy().starts_with("\\\\") {
        return Err(err("IO", "Please pick a program file on this computer."));
    }
    Ok(Some(path))
}

#[tauri::command]
pub(crate) async fn tool_browse(app: AppHandle, tool_id: String) -> CmdResult<Vec<ToolInfo>> {
    let def = tools::find_def(&tool_id).ok_or_else(|| err("NOT_FOUND", "Unknown tool"))?;
    if let Some(path) = pick_program(&app, format!("Find {}", def.name))? {
        app.state::<Hub>()
            .update(|c| c.tools.entry(tool_id).or_default().exe = path.display().to_string())?;
    }
    Ok(tools_list(app).await)
}

#[tauri::command]
pub(crate) async fn tool_set(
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
