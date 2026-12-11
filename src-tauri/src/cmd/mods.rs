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
    let deadlock = format!("steam:{}", deadlock::STEAM_ID);
    let g = if game_id == rimworld || game_id == deadlock {
        find_any_game(&hub, &game_id)?
    } else {
        find_game(&hub, &game_id)?
    };
    tauri::async_runtime::spawn_blocking(move || {
        if g.source == SourceKind::R2modman {
            r2modman::list_mods(&g)
        } else if g.id == deadlock {
            deadlock::list_mods(g.install_dir.as_deref().map(std::path::Path::new))
        } else if g.id == rimworld {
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
    if game_id == format!("steam:{}", deadlock::STEAM_ID) {
        let g = find_any_game(&app.state::<Hub>(), &game_id)?;
        let dir = std::path::PathBuf::from(g.install_dir.unwrap_or_default());
        deadlock::set_mod(&dir, &file, enabled).map_err(|e| err("IO", e))?;
        return Ok(deadlock::list_mods(Some(&dir)));
    }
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

/// RimWorld's saved mod lists (from the game's mod menu or RimSort).
#[tauri::command]
pub(crate) fn rimworld_modlists() -> Vec<String> {
    rimworld::modlists()
}

/// Make a saved mod list RimWorld's active one.
#[tauri::command]
pub(crate) fn rimworld_modlist_apply(name: String) -> CmdResult<()> {
    rimworld::apply_modlist(&name).map_err(|e| err("IO", e))
}

/// HellForge's folder: where its HellForge.exe was found, else Documents\HellForge.
fn hellforge_root(hub: &Hub) -> Option<std::path::PathBuf> {
    let found = tools::find_def("hellforge")
        .and_then(|d| tools::resolve(&d, hub.cfg().tools.get("hellforge")))
        .and_then(|f| Some(std::path::PathBuf::from(f.location).parent()?.to_path_buf()));
    found
        .or_else(|| {
            Some(
                std::path::PathBuf::from(std::env::var_os("USERPROFILE")?)
                    .join("Documents/HellForge"),
            )
        })
        .filter(|p| p.is_dir())
}

#[derive(serde::Serialize)]
pub(crate) struct HellForgeInfo {
    mods: Vec<String>,
    profiles: Vec<String>,
}

/// HellForge's installed mods and profiles (folder names).
#[tauri::command]
pub(crate) fn hellforge_info(hub: State<'_, Hub>) -> CmdResult<HellForgeInfo> {
    let root =
        hellforge_root(&hub).ok_or_else(|| err("NOT_FOUND", "HellForge's folder wasn't found."))?;
    let names = |sub: &str| {
        let mut v: Vec<String> = std::fs::read_dir(root.join(sub))
            .map(|rd| {
                rd.flatten()
                    .filter(|e| e.path().is_dir())
                    .map(|e| e.file_name().to_string_lossy().to_string())
                    .collect()
            })
            .unwrap_or_default();
        v.sort();
        v
    };
    Ok(HellForgeInfo {
        mods: names("mods"),
        profiles: names("profiles"),
    })
}

/// Open HellForge's modding SDK (app\sdk) in VSCodium.
#[tauri::command]
pub(crate) fn hellforge_sdk(hub: State<'_, Hub>) -> CmdResult<()> {
    let sdk = hellforge_root(&hub)
        .map(|r| r.join("app").join("sdk"))
        .filter(|p| p.is_dir())
        .ok_or_else(|| {
            err(
                "NOT_FOUND",
                "HellForge's SDK folder (app\\sdk) wasn't found.",
            )
        })?;
    launch_tool(&hub, "vscodium", &[sdk.display().to_string()]).map(|_| ())
}
