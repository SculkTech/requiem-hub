//! Settings → Appearance: background video, Wallpaper Engine, see-through window glass,
//! UI size, and theme files.

use crate::*;

const VIDEO_EXT: [&str; 3] = ["mp4", "webm", "m4v"];

/// Let the page load the background video (the asset protocol only serves allowed files).
pub(crate) fn allow_background(app: &AppHandle, look: &config::Look) {
    if matches!(look.background.as_str(), "video" | "wallpaper") && !look.background_file.is_empty()
    {
        let _ = app.asset_protocol_scope().allow_file(&look.background_file);
    }
}

/// Pick a video file for the background. Returns its path, or None if cancelled.
#[tauri::command]
pub(crate) async fn look_pick_video(app: AppHandle) -> CmdResult<Option<String>> {
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Pick a background video")
        .add_filter("Videos", &VIDEO_EXT)
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    let ok = path
        .extension()
        .is_some_and(|e| VIDEO_EXT.contains(&e.to_string_lossy().to_lowercase().as_str()));
    if !ok {
        return Err(err("IO", "Please pick an MP4 or WebM video."));
    }
    let _ = app.asset_protocol_scope().allow_file(&path);
    Ok(Some(plain_path(&path).to_string_lossy().into_owned()))
}

/// Your Wallpaper Engine wallpapers (Workshop and your own projects), read-only.
#[tauri::command]
pub(crate) async fn wallpaper_engine_list(
    app: AppHandle,
) -> CmdResult<Vec<wallpaperengine::Wallpaper>> {
    let root = app.state::<Hub>().cfg().library.steam.root_override.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let roots = wallpaperengine::roots(&steam::library_dirs(&root));
        for r in &roots {
            let _ = app.asset_protocol_scope().allow_directory(r, true);
        }
        wallpaperengine::list(&roots)
    })
    .await
    .map_err(|e| err("IO", e.to_string()))
}

/// Window material behind a see-through window (Windows 11 Mica, Acrylic, or fully clear).
#[tauri::command]
pub(crate) fn window_glass(window: tauri::Window, glass: String) -> CmdResult<()> {
    apply_glass(&window, &glass);
    Ok(())
}

pub(crate) fn apply_glass(window: &tauri::Window, glass: &str) {
    use tauri::window::{Effect, EffectsBuilder};
    let effect = match glass {
        "mica" => Some(Effect::Mica),
        "acrylic" => Some(Effect::Acrylic),
        _ => None,
    };
    let _ = window.set_effects(effect.map(|e| EffectsBuilder::new().effect(e).build()));
}

/// Size of the whole UI (text size), as a zoom of this window's hub page.
#[tauri::command]
pub(crate) fn ui_zoom(webview: tauri::Webview, scale: f64) -> CmdResult<()> {
    webview
        .set_zoom(scale.clamp(0.8, 1.5))
        .map_err(|e| err("IO", e.to_string()))
}

/// Save a theme file (JSON made by the page).
#[tauri::command]
pub(crate) async fn theme_export(app: AppHandle, text: String) -> CmdResult<bool> {
    if text.len() > 64 * 1024 {
        return Err(err("IO", "That theme is too big."));
    }
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Save your theme")
        .set_file_name("my-theme.requiem-theme.json")
        .add_filter("Requiem Hub theme", &["json"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let mut path = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    if path
        .extension()
        .is_none_or(|e| !e.eq_ignore_ascii_case("json"))
    {
        path.set_extension("json");
    }
    std::fs::write(&path, text).map_err(|e| err("IO", e.to_string()))?;
    Ok(true)
}

/// Open a theme file; the page checks and applies what's inside.
#[tauri::command]
pub(crate) async fn theme_import(app: AppHandle) -> CmdResult<Option<String>> {
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Load a theme")
        .add_filter("Requiem Hub theme", &["json"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    if std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0) > 64 * 1024 {
        return Err(err("IO", "That file is too big to be a theme."));
    }
    std::fs::read_to_string(&path)
        .map(Some)
        .map_err(|e| err("IO", e.to_string()))
}
