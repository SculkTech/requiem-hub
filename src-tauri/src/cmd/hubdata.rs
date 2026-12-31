//! The hub's own data (collections, notes, goals, price alerts...), backing it up,
//! mod setup snapshots, screenshot copy/delete, games you share with a friend,
//! and ProtonDB ratings.

use super::{blocking, blocking_as};
use crate::*;
use serde_json::{Map, Value};

pub(crate) fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default()
}

#[tauri::command]
pub(crate) fn userdata_get(hub: State<'_, Hub>) -> Map<String, Value> {
    hubdata::load(&hub.app_data)
}

#[tauri::command]
pub(crate) fn userdata_set(hub: State<'_, Hub>, key: String, value: Value) -> CmdResult<()> {
    hubdata::set(&hub.app_data, &key, value).map_err(|e| err("IO", e))
}

/// Copy the hub's settings, lists, notes and custom art to the backup folder.
#[tauri::command]
pub(crate) async fn hub_settings_backup(app: AppHandle) -> CmdResult<u64> {
    let hub = app.state::<Hub>();
    let cfg = hub.cfg();
    let target = PathBuf::from(&cfg.backups.target);
    if cfg.backups.target.is_empty() || !target.is_dir() {
        return Err(err(
            "NOT_FOUND",
            "Pick a backup folder first (is the backup drive plugged in?).",
        ));
    }
    let (config_path, app_data) = (hub.config_path.clone(), hub.app_data.clone());
    blocking(move || {
        hubdata::backup_settings(&config_path, &app_data, &target, cfg.backups.keep, now())
    })
    .await
}

/// Hub settings backups in the backup folder, newest first.
#[tauri::command]
pub(crate) fn hub_settings_backups(hub: State<'_, Hub>) -> CmdResult<Vec<String>> {
    let cfg = hub.cfg();
    if cfg.backups.target.is_empty() {
        return Ok(vec![]);
    }
    Ok(hubdata::list_settings_backups(&PathBuf::from(
        &cfg.backups.target,
    )))
}

/// Put a hub settings backup back, then load its settings (the page reloads itself after).
#[tauri::command]
pub(crate) async fn hub_settings_restore(app: AppHandle, name: String) -> CmdResult<()> {
    let target = PathBuf::from(&app.state::<Hub>().cfg().backups.target);
    restore(&app, move |cp, data| {
        hubdata::restore_settings(&target, &name, cp, data)
    })
    .await
}

/// Pick a backup folder (another drive, or a copy from another computer) and restore its
/// newest hub backup. Returns false if you cancelled.
#[tauri::command]
pub(crate) async fn hub_settings_restore_pick(app: AppHandle) -> CmdResult<bool> {
    use tauri_plugin_dialog::DialogExt;
    let Some(dir) = app
        .dialog()
        .file()
        .set_title("Pick your Requiem Hub backup folder")
        .blocking_pick_folder()
        .and_then(|p| p.into_path().ok())
    else {
        return Ok(false);
    };
    let from = hubdata::find_backup(&dir).ok_or_else(|| err("NOT_FOUND", "No Requiem Hub backup in that folder. Pick the folder you backed up to (it has a \"Requiem Hub\" folder inside)."))?;
    restore(&app, move |cp, data| hubdata::restore_from(&from, cp, data))
        .await
        .map(|_| true)
}

async fn restore(
    app: &AppHandle,
    f: impl FnOnce(&std::path::Path, &std::path::Path) -> Result<(), String> + Send + 'static,
) -> CmdResult<()> {
    let hub = app.state::<Hub>();
    let (config_path, app_data) = (hub.config_path.clone(), hub.app_data.clone());
    let cp = config_path.clone();
    blocking(move || f(&cp, &app_data)).await?;
    let (mut cfg, _) = config::load(&config_path);
    cfg.drop_missing_paths();
    hub.update(|c| *c = cfg.clone())?;
    allow_background(app, &cfg.ui.look);
    Ok(())
}

// ---------- mod setup snapshots ----------

pub(crate) fn snapshot_target(hub: &Hub, game_id: &str) -> CmdResult<(&'static str, PathBuf)> {
    let g = find_any_game(hub, game_id)?;
    let kind = match g.source {
        SourceKind::R2modman => "r2modman",
        SourceKind::Curseforge => "curseforge",
        _ => {
            return Err(err(
                "NOT_FOUND",
                "Snapshots work for r2modman profiles and CurseForge packs.",
            ))
        }
    };
    let dir = g
        .install_dir
        .ok_or_else(|| err("NOT_FOUND", "The profile folder is missing."))?;
    Ok((kind, PathBuf::from(dir)))
}

#[tauri::command]
pub(crate) fn mod_snapshot_list(hub: State<'_, Hub>, game_id: String) -> Vec<String> {
    hubdata::snapshot_list(&hub.app_data, &game_id)
}

#[tauri::command]
pub(crate) async fn mod_snapshot_take(app: AppHandle, game_id: String) -> CmdResult<Vec<String>> {
    let hub = app.state::<Hub>();
    let (kind, dir) = snapshot_target(&hub, &game_id)?;
    let data = hub.app_data.clone();
    blocking(move || {
        hubdata::snapshot_take(&data, &game_id, kind, &dir, now())?;
        Ok(hubdata::snapshot_list(&data, &game_id))
    })
    .await
}

/// Put a saved mod setup back (what's there now is saved first, so it can be undone).
#[tauri::command]
pub(crate) async fn mod_snapshot_restore(
    app: AppHandle,
    game_id: String,
    name: String,
) -> CmdResult<Vec<String>> {
    let hub = app.state::<Hub>();
    let (kind, dir) = snapshot_target(&hub, &game_id)?;
    let data = hub.app_data.clone();
    blocking(move || {
        hubdata::snapshot_restore(&data, &game_id, kind, &dir, &name, now())?;
        Ok(hubdata::snapshot_list(&data, &game_id))
    })
    .await
}

// ---------- named mod profiles ----------

#[tauri::command]
pub(crate) fn mod_profile_list(hub: State<'_, Hub>, game_id: String) -> Vec<String> {
    hubdata::profile_list(&hub.app_data, &game_id)
}

/// Save the current mods and configs under a name.
#[tauri::command]
pub(crate) async fn mod_profile_save(
    app: AppHandle,
    game_id: String,
    name: String,
) -> CmdResult<Vec<String>> {
    let hub = app.state::<Hub>();
    let (kind, dir) = snapshot_target(&hub, &game_id)?;
    let data = hub.app_data.clone();
    blocking(move || {
        hubdata::profile_save(&data, &game_id, kind, &dir, &name)?;
        Ok(hubdata::profile_list(&data, &game_id))
    })
    .await
}

/// Switch to a named profile (the current setup is saved as a dated snapshot first).
#[tauri::command]
pub(crate) async fn mod_profile_switch(
    app: AppHandle,
    game_id: String,
    name: String,
) -> CmdResult<()> {
    let hub = app.state::<Hub>();
    let (kind, dir) = snapshot_target(&hub, &game_id)?;
    let data = hub.app_data.clone();
    blocking(move || hubdata::profile_switch(&data, &game_id, kind, &dir, &name, now())).await
}

#[tauri::command]
pub(crate) fn mod_profile_delete(
    hub: State<'_, Hub>,
    game_id: String,
    name: String,
) -> CmdResult<Vec<String>> {
    hubdata::profile_delete(&hub.app_data, &game_id, &name).map_err(|e| err("IO", e))?;
    Ok(hubdata::profile_list(&hub.app_data, &game_id))
}

// ---------- screenshots ----------

/// Put a screenshot on the clipboard as a picture.
#[tauri::command]
pub(crate) async fn screenshot_copy(path: String) -> CmdResult<()> {
    blocking(move || {
        let (p, _) = screenshots::check(&path).ok_or("Not a Steam screenshot.")?;
        let img = image::open(&p).map_err(|e| e.to_string())?.into_rgba8();
        let (w, h) = img.dimensions();
        let mut cb = arboard::Clipboard::new().map_err(|e| e.to_string())?;
        cb.set_image(arboard::ImageData {
            width: w as usize,
            height: h as usize,
            bytes: std::borrow::Cow::Owned(img.into_raw()),
        })
        .map_err(|e| e.to_string())
    })
    .await
}

/// Send a screenshot (and its thumbnail) to the Recycle Bin / Trash.
#[tauri::command]
pub(crate) async fn screenshot_delete(path: String) -> CmdResult<()> {
    blocking(move || {
        let (p, thumb) = screenshots::check(&path).ok_or("Not a Steam screenshot.")?;
        trash::delete(&p).map_err(|e| e.to_string())?;
        if let Some(t) = thumb {
            let _ = trash::delete(t);
        }
        Ok(())
    })
    .await
}

// ---------- friends and ProtonDB ----------

/// Steam app ids a friend owns (needs their game details to be public).
#[tauri::command]
pub(crate) async fn steam_owned_of(steamid: String) -> CmdResult<Vec<String>> {
    let id: u64 = steamid
        .parse()
        .map_err(|_| err("NOT_FOUND", "Not a Steam account."))?;
    let key = steamweb::key().ok_or_else(|| {
        err(
            "NO_KEY",
            "Add your Steam Web API key in Settings → Library first.",
        )
    })?;
    let games = blocking_as("NETWORK", move || steamweb::owned_games(&key, id)).await?;
    if games.is_empty() {
        return Err(err(
            "NOT_FOUND",
            "Their game list is private, so the hub can't compare.",
        ));
    }
    Ok(games.into_iter().map(|g| g.appid.to_string()).collect())
}

/// Linux facts for Steam games: native build, Deck rating, anti-cheat status.
#[tauri::command]
pub(crate) async fn linux_ready(
    app: AppHandle,
    app_ids: Vec<String>,
) -> CmdResult<std::collections::HashMap<String, crate::linuxready::Ready>> {
    let ids: Vec<u64> = app_ids
        .iter()
        .filter_map(|a| a.parse().ok())
        .take(3000)
        .collect();
    let cache = app.state::<Hub>().app_data.join("linux_ready.json");
    blocking(move || Ok(crate::linuxready::check(&cache, &ids, now()))).await
}

/// Steam's store tags for these Library games (other stores' games by name; no Minecraft packs).
#[tauri::command]
pub(crate) async fn store_tags(
    app: AppHandle,
    game_ids: Vec<String>,
) -> CmdResult<std::collections::HashMap<String, Vec<String>>> {
    use SourceKind::*;
    let hub = app.state::<Hub>();
    let cache = hub.app_data.join("store_tags.json");
    let games = hub
        .games
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .clone();
    let ask: std::collections::HashSet<String> = game_ids.into_iter().collect();
    // Owned on Steam as well? Then there's no need to search for it.
    let on_steam: std::collections::HashMap<String, u64> = games
        .iter()
        .filter(|g| g.source == Steam)
        .filter_map(|g| Some((steamweb::plain(&g.title), g.native_id.parse().ok()?)))
        .collect();
    let wanted: Vec<_> = games
        .into_iter()
        .filter(|g| ask.contains(&g.id))
        .filter(|g| !matches!(g.source, Curseforge | Prism | Modrinth | R2modman | Modtool))
        .map(|g| crate::storetags::Wanted {
            app: if g.source == Steam {
                g.native_id.parse().ok()
            } else {
                on_steam.get(&steamweb::plain(&g.title)).copied()
            },
            game_id: g.id,
            title: g.title,
        })
        .collect();
    blocking(move || Ok(crate::storetags::tags(&cache, &wanted, now()))).await
}

/// ProtonDB tiers for Steam games ("" = not rated yet).
#[tauri::command]
pub(crate) async fn protondb_tiers(
    app: AppHandle,
    app_ids: Vec<String>,
) -> CmdResult<std::collections::HashMap<String, String>> {
    let ids: Vec<u64> = app_ids
        .iter()
        .filter_map(|a| a.parse().ok())
        .take(3000)
        .collect();
    let cache = app.state::<Hub>().app_data.join("protondb.json");
    blocking(move || Ok(protondb::tiers(&cache, &ids, now()))).await
}
