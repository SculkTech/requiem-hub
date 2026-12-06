//! Games you add yourself: any program on this computer, picked with Browse.

use crate::*;

/// Your added games as Library entries.
pub(crate) fn custom_games(cfg: &AppConfig) -> Vec<Game> {
    cfg.library
        .custom
        .iter()
        .map(|c| {
            let exe = std::path::Path::new(&c.exe);
            Game {
                id: c.id.clone(),
                title: c.title.clone(),
                source: SourceKind::Standalone,
                native_id: String::new(),
                installed: exe.is_file(),
                install_dir: exe.parent().map(|d| d.display().to_string()),
                playtime_minutes: None,
                last_played: None,
                cover_path: None,
                header_path: None,
                cover_url: None,
                header_url: None,
                subtitle: None,
                launch: LaunchSpec::Exec {
                    exe: c.exe.clone(),
                    args: vec![],
                },
                bound_tool_ids: vec![],
            }
        })
        .collect()
}

/// "Add game": pick its program. Named after the file; rename it afterwards. Returns the new id.
#[tauri::command]
pub(crate) async fn custom_game_add(app: AppHandle) -> CmdResult<Option<String>> {
    let Some(path) = pick_program(&app, "Pick the game's program".into())? else {
        return Ok(None);
    };
    let title = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "My game".into());
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or_default();
    let id = format!("custom:{stamp}");
    app.state::<Hub>().update(|c| {
        c.library.custom.push(config::CustomGameCfg {
            id: id.clone(),
            title,
            exe: path.display().to_string(),
        })
    })?;
    Ok(Some(id))
}

/// Rename one of your added games.
#[tauri::command]
pub(crate) fn custom_game_rename(hub: State<'_, Hub>, id: String, title: String) -> CmdResult<()> {
    let title = title.trim().to_string();
    if title.is_empty() {
        return Err(err("IO", "Give the game a name."));
    }
    hub.update(|c| {
        if let Some(g) = c.library.custom.iter_mut().find(|g| g.id == id) {
            g.title = title;
        }
    })?;
    Ok(())
}

/// Take one of your added games out of the hub (the game's files are left alone).
#[tauri::command]
pub(crate) fn custom_game_remove(hub: State<'_, Hub>, id: String) -> CmdResult<()> {
    hub.update(|c| {
        c.library.custom.retain(|g| g.id != id);
        c.library.favorites.retain(|g| *g != id);
        for f in c.library.folders.iter_mut() {
            f.games.retain(|g| *g != id);
        }
    })?;
    Ok(())
}
