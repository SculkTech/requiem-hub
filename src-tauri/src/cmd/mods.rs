//! Mod lists for modpacks and r2modman profiles.

use crate::*;

// ---------- Minecraft mods ----------

pub(crate) fn find_game(hub: &Hub, game_id: &str) -> CmdResult<Game> {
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
pub(crate) async fn mods_list(
    app: AppHandle,
    game_id: String,
) -> CmdResult<Vec<minecraft::ModInfo>> {
    let hub = app.state::<Hub>();
    // RimWorld's list is read-only (RimSort changes it), so it's allowed here only.
    let rimworld = format!("steam:{}", rimworld::STEAM_ID);
    let g = if game_id == rimworld {
        find_any_game(&hub, &game_id)?
    } else {
        find_game(&hub, &game_id)?
    };
    tauri::async_runtime::spawn_blocking(move || {
        if g.source == SourceKind::R2modman {
            r2modman::list_mods(&g)
        } else if g.id == format!("steam:{}", rimworld::STEAM_ID) {
            rimworld::list_mods(g.install_dir.as_deref().map(std::path::Path::new))
        } else {
            minecraft::list_mods(&g)
        }
    })
    .await
    .map_err(|e| err("IO", e.to_string()))
}

#[tauri::command]
pub(crate) async fn mod_set(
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
pub(crate) fn mods_open_folder(
    app: AppHandle,
    hub: State<'_, Hub>,
    game_id: String,
) -> CmdResult<()> {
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
