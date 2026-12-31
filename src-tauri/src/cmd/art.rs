//! Custom art the user picks for a game: a cover (the tile) and a banner (the details panel).

use crate::*;

// ---------- custom art ----------

pub(crate) const ART_EXT: [&str; 4] = ["png", "jpg", "jpeg", "webp"];

pub(crate) fn art_dir(hub: &Hub) -> std::path::PathBuf {
    hub.app_data.join("art")
}

/// File-name-safe key for a game id ("steam:294100" -> "steam_294100").
pub(crate) fn art_key(game_id: &str) -> String {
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

/// Key for a game's cover, or its banner ("steam_294100__banner").
pub(crate) fn art_slot(game_id: &str, banner: bool) -> String {
    let key = art_key(game_id);
    if banner {
        format!("{key}__banner")
    } else {
        key
    }
}

/// Saved as "<slot>~<time>.<ext>": a new name per pick, so the picture never shows stale.
pub(crate) fn art_file(dir: &std::path::Path, slot: &str) -> Option<std::path::PathBuf> {
    let prefix = format!("{slot}~");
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

pub(crate) fn art_remove(dir: &std::path::Path, slot: &str) {
    while let Some(p) = art_file(dir, slot) {
        if std::fs::remove_file(p).is_err() {
            break;
        }
    }
}

/// Pick a picture for a game. The file is copied into the hub's own folder,
/// so moving or deleting the original doesn't break it. Returns true if set.
#[tauri::command]
pub(crate) async fn art_pick(
    app: AppHandle,
    game_id: String,
    banner: Option<bool>,
) -> CmdResult<bool> {
    let hub = app.state::<Hub>();
    find_any_game(&hub, &game_id)?;
    let slot = art_slot(&game_id, banner == Some(true));
    let title = if banner == Some(true) {
        "Pick a wide banner picture for this game"
    } else {
        "Pick a cover picture for this game"
    };
    pick_into_slot(&app, &hub, &slot, title)
}

/// Ask for a picture and copy it in as `slot`. Returns true if one was picked.
fn pick_into_slot(app: &AppHandle, hub: &Hub, slot: &str, title: &str) -> CmdResult<bool> {
    let Some(picked) = app
        .dialog()
        .file()
        .set_title(title)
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
    let to = new_art(hub, slot, &ext)?;
    std::fs::copy(&src, to).map_err(|e| err("IO", e.to_string()))?;
    Ok(true)
}

/// Clear the slot and give the path its next picture goes to.
fn new_art(hub: &Hub, slot: &str, ext: &str) -> CmdResult<std::path::PathBuf> {
    let dir = art_dir(hub);
    std::fs::create_dir_all(&dir).map_err(|e| err("IO", e.to_string()))?;
    art_remove(&dir, slot);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or_default();
    Ok(dir.join(format!("{slot}~{stamp}.{ext}")))
}

/// Covers (or banners) for a game on SteamGridDB. `query` searches another name.
#[tauri::command]
pub(crate) async fn art_search(
    app: AppHandle,
    game_id: String,
    banner: bool,
    query: Option<String>,
) -> CmdResult<Vec<steamgriddb::Art>> {
    let game = find_any_game(&app.state::<Hub>(), &game_id)?;
    let key = secrets::get("steamgriddb").ok_or_else(|| {
        err(
            "NO_KEY",
            "Add your free SteamGridDB key in Settings → Library first.",
        )
    })?;
    let steam_app = (query.is_none()
        && matches!(game.source, SourceKind::Steam | SourceKind::R2modman))
    .then(|| game.native_id.parse().ok())
    .flatten();
    blocking_as("NETWORK", move || {
        steamgriddb::search(
            &key,
            steam_app,
            query.as_deref().unwrap_or(&game.title),
            banner,
        )
    })
    .await
}

/// Use a SteamGridDB picture as this game's cover or banner.
#[tauri::command]
pub(crate) async fn art_download(
    app: AppHandle,
    game_id: String,
    banner: bool,
    url: String,
) -> CmdResult<()> {
    find_any_game(&app.state::<Hub>(), &game_id)?;
    let (bytes, ext) = blocking_as("NETWORK", move || steamgriddb::download(&url)).await?;
    let to = new_art(&app.state::<Hub>(), &art_slot(&game_id, banner), ext)?;
    std::fs::write(to, bytes).map_err(|e| err("IO", e.to_string()))
}

/// Go back to the game's normal art.
#[tauri::command]
pub(crate) fn art_clear(
    hub: State<'_, Hub>,
    game_id: String,
    banner: Option<bool>,
) -> CmdResult<()> {
    art_remove(&art_dir(&hub), &art_slot(&game_id, banner == Some(true)));
    Ok(())
}

// ---------- pictures for collections and folders ----------

/// Slot for a collection's or folder's picture ("tile__collection__<id>").
fn tile_slot(kind: &str, id: &str) -> CmdResult<String> {
    let look = kind == "look" && matches!(id, "logo" | "background");
    if !(look || matches!(kind, "collection" | "folder" | "album"))
        || id.is_empty()
        || id.len() > 100
    {
        return Err(err(
            "NOT_FOUND",
            "Pictures can be set for collections, folders and albums.",
        ));
    }
    Ok(format!("tile__{kind}__{}", art_key(id)))
}

/// Pick a picture for a collection or folder tile.
#[tauri::command]
pub(crate) async fn tile_art_pick(app: AppHandle, kind: String, id: String) -> CmdResult<bool> {
    let slot = tile_slot(&kind, &id)?;
    let hub = app.state::<Hub>();
    let ok = pick_into_slot(
        &app,
        &hub,
        &slot,
        &if kind == "look" {
            format!("Pick a picture for the {id}")
        } else {
            format!("Pick a picture for this {kind}")
        },
    )?;
    let _ = app
        .asset_protocol_scope()
        .allow_directory(art_dir(&hub), false);
    Ok(ok)
}

#[tauri::command]
pub(crate) fn tile_art_clear(hub: State<'_, Hub>, kind: String, id: String) -> CmdResult<()> {
    art_remove(&art_dir(&hub), &tile_slot(&kind, &id)?);
    Ok(())
}

/// The picture file for each of these tiles ("collection:<id>" or "folder:<name>"), if set.
#[tauri::command]
pub(crate) fn tile_art_get(
    app: AppHandle,
    hub: State<'_, Hub>,
    keys: Vec<String>,
) -> std::collections::HashMap<String, String> {
    let dir = art_dir(&hub);
    let _ = app.asset_protocol_scope().allow_directory(&dir, false);
    keys.into_iter()
        .take(500)
        .filter_map(|k| {
            let (kind, id) = k.split_once(':')?;
            let p = art_file(&dir, &tile_slot(kind, id).ok()?)?;
            Some((k, p.display().to_string()))
        })
        .collect()
}
