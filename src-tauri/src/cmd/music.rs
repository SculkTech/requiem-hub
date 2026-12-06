//! Music: Spotify docked inside the hub (Windows).

use crate::*;

/// Start Spotify and dock it in the Music screen. The normal installer's Spotify.exe
/// is started directly; the Microsoft Store version (whose files can't be run directly)
/// is started through its spotify: link, and its window is found the same way.
#[tauri::command]
pub(crate) fn spotify_dock(
    window: tauri::Window,
    hub: State<'_, Hub>,
) -> CmdResult<dock::DockState> {
    let def = tools::find_def("spotify").ok_or_else(|| err("NOT_FOUND", "Unknown tool"))?;
    if let Some(found) = tools::resolve(&def, hub.cfg().tools.get("spotify")) {
        let exe = match &found.launch {
            LaunchSpec::Exec { exe, .. } => exe.clone(),
            _ => found.location.clone(),
        };
        return start_dock(&window, &hub, "music", "spotify", &exe, || {
            launch_tool(&hub, "spotify", &[])
        });
    }
    let app = window.app_handle().clone();
    start_dock(&window, &hub, "music", "spotify", "Spotify.exe", || {
        open_uri(&app, "spotify:")
            .map(|_| 0)
            .map_err(|_| err("NOT_FOUND", "Spotify isn't installed. Get it from spotify.com or the Microsoft Store, or use the web player."))
    })
}
