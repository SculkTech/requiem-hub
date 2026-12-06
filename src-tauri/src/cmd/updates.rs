//! Mod update alerts for the Mods screen and the Library.

use crate::*;

/// Mods in an r2modman profile with a newer version on Thunderstore.
#[tauri::command]
pub(crate) async fn r2modman_updates(
    app: AppHandle,
    game_id: String,
) -> CmdResult<Vec<modupdates::ModUpdate>> {
    let g = find_game(&app.state::<Hub>(), &game_id)?;
    if g.source != SourceKind::R2modman {
        return Ok(Vec::new());
    }
    tauri::async_runtime::spawn_blocking(move || {
        modupdates::r2modman_updates(&r2modman::list_mods(&g))
    })
    .await
    .map_err(|e| err("IO", e.to_string()))
}

/// A Modrinth App pack's update, as (installed, newest), when there is one.
#[tauri::command]
pub(crate) async fn pack_update(
    app: AppHandle,
    game_id: String,
) -> CmdResult<Option<(String, String)>> {
    let g = find_game(&app.state::<Hub>(), &game_id)?;
    if g.source != SourceKind::Modrinth {
        return Ok(None);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let root = minecraft::modrinth_dir().ok_or("Modrinth App not found")?;
        let db = minecraft::modrinth_db(&root);
        let row = db.get(&g.native_id).ok_or("Pack not found")?;
        let get = |k: &str| row.get(k).cloned().unwrap_or_default();
        modupdates::modrinth_pack_update(&get("linked_project_id"), &get("linked_version_id"))
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?
    .map_err(|e: String| err("NETWORK", e))
}
