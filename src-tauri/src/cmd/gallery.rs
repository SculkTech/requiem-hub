//! Gallery: your Steam screenshots, by game.

use crate::*;

#[tauri::command]
pub(crate) async fn screenshots_list(app: AppHandle) -> CmdResult<Vec<screenshots::ShotGroup>> {
    let hub = app.state::<Hub>();
    let cfg = hub.cfg();
    let account = hub
        .steam_account
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .clone()
        .or_else(|| Some(cfg.library.steam.userdata_id.clone()).filter(|s| !s.is_empty()))
        .ok_or_else(|| err("NOT_FOUND", "No Steam account found on this PC yet."))?;
    let titles: std::collections::HashMap<String, (String, String)> = hub
        .games
        .lock()
        .map(|g| {
            g.iter()
                .filter_map(|g| {
                    Some((
                        g.id.strip_prefix("steam:")?.to_string(),
                        (g.title.clone(), g.id.clone()),
                    ))
                })
                .collect()
        })
        .unwrap_or_default();
    let root_override = cfg.library.steam.root_override.clone();
    let mut groups = tauri::async_runtime::spawn_blocking(move || {
        steam::candidate_roots(&root_override)
            .first()
            .map(|r| screenshots::scan(r, &account))
            .unwrap_or_default()
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?;
    for g in &mut groups {
        // Let the page show these pictures (only these folders).
        let _ = app.asset_protocol_scope().allow_directory(&g.dir, true);
        if let Some((t, id)) = titles.get(&g.app_id) {
            g.title = t.clone();
            g.game_id = Some(id.clone());
        }
    }
    Ok(groups)
}

/// Open a game's screenshot folder in the file manager (only folders the gallery listed).
#[tauri::command]
pub(crate) fn screenshots_open_folder(app: AppHandle, dir: String) -> CmdResult<()> {
    let p = std::path::Path::new(&dir);
    let ok =
        p.is_dir() && p.ends_with("screenshots") && dir.replace('\\', "/").contains("/760/remote/");
    if !ok {
        return Err(err("NOT_FOUND", "Not a Steam screenshot folder."));
    }
    app.opener()
        .open_path(dir, None::<&str>)
        .map_err(|e| err("IO", e.to_string()))
}

/// Steam's own collections, read one way so they can be copied into the hub.
#[tauri::command]
pub(crate) async fn steam_collections(
    app: AppHandle,
) -> CmdResult<Vec<steamcollections::SteamCollection>> {
    let hub = app.state::<Hub>();
    let cfg = hub.cfg();
    let account = hub
        .steam_account
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .clone()
        .or_else(|| Some(cfg.library.steam.userdata_id.clone()).filter(|s| !s.is_empty()))
        .unwrap_or_default();
    let root_override = cfg.library.steam.root_override.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let root = steam::candidate_roots(&root_override)
            .into_iter()
            .next()
            .ok_or("Steam was not found.")?;
        steamcollections::read(&root, &account)
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?
    .map_err(|e| err("NOT_FOUND", e))
}
