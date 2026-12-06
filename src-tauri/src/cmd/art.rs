//! Custom cover art the user picks for a game.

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

/// Saved as "<key>~<time>.<ext>": a new name per pick, so the picture never shows stale.
pub(crate) fn art_file(dir: &std::path::Path, game_id: &str) -> Option<std::path::PathBuf> {
    let prefix = format!("{}~", art_key(game_id));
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

pub(crate) fn art_remove(dir: &std::path::Path, game_id: &str) {
    while let Some(p) = art_file(dir, game_id) {
        if std::fs::remove_file(p).is_err() {
            break;
        }
    }
}

/// Pick a picture for a game. The file is copied into the hub's own folder,
/// so moving or deleting the original doesn't break it. Returns true if set.
#[tauri::command]
pub(crate) async fn art_pick(app: AppHandle, game_id: String) -> CmdResult<bool> {
    let hub = app.state::<Hub>();
    find_any_game(&hub, &game_id)?;
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Pick a picture for this game")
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
    let dir = art_dir(&hub);
    std::fs::create_dir_all(&dir).map_err(|e| err("IO", e.to_string()))?;
    art_remove(&dir, &game_id);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or_default();
    std::fs::copy(
        &src,
        dir.join(format!("{}~{stamp}.{ext}", art_key(&game_id))),
    )
    .map_err(|e| err("IO", e.to_string()))?;
    Ok(true)
}

/// Go back to the game's normal art.
#[tauri::command]
pub(crate) fn art_clear(hub: State<'_, Hub>, game_id: String) -> CmdResult<()> {
    art_remove(&art_dir(&hub), &game_id);
    Ok(())
}
