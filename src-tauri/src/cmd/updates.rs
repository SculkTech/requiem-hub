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
    if g.source == SourceKind::Curseforge {
        return curseforge_update(g).await;
    }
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

/// A CurseForge pack's update, from its minecraftinstance.json and your CurseForge key.
async fn curseforge_update(g: Game) -> CmdResult<Option<(String, String)>> {
    let Some(key) = secrets::get("curseforge") else {
        return Ok(None);
    };
    tauri::async_runtime::spawn_blocking(move || {
        let dir = g.install_dir.ok_or("Pack folder unknown")?;
        let text =
            std::fs::read_to_string(std::path::Path::new(&dir).join("minecraftinstance.json"))
                .map_err(|e| e.to_string())?;
        let v: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        let pack = v
            .get("installedModpack")
            .ok_or("Not installed from a CurseForge modpack")?;
        let addon = pack.get("addonID").and_then(|x| x.as_u64()).unwrap_or(0);
        let file = pack
            .pointer("/installedFile/id")
            .and_then(|x| x.as_u64())
            .unwrap_or(0);
        let name = pack
            .pointer("/installedFile/displayName")
            .and_then(|x| x.as_str())
            .unwrap_or("");
        if addon == 0 || file == 0 {
            return Ok(None);
        }
        modupdates::curseforge_pack_update(&key, addon, file, name)
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?
    .map_err(|e: String| err("NETWORK", e))
}
