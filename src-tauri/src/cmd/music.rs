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

/// What Spotify is playing (Windows; empty elsewhere).
#[tauri::command]
pub(crate) async fn spotify_now() -> spotifyctl::NowPlaying {
    tauri::async_runtime::spawn_blocking(spotifyctl::now_playing)
        .await
        .unwrap_or_default()
}

/// Play/pause, next or previous in the Spotify app.
#[tauri::command]
pub(crate) async fn spotify_control(action: String) -> CmdResult<bool> {
    tauri::async_runtime::spawn_blocking(move || spotifyctl::control(&action))
        .await
        .map_err(|e| err("IO", e.to_string()))?
        .map_err(|e| err("IO", e))
}

/// Open a Spotify page in the Spotify app: a search, or Liked Songs etc. Only spotify: links
/// the hub builds itself.
#[tauri::command]
pub(crate) fn spotify_open(app: AppHandle, what: String, query: Option<String>) -> CmdResult<()> {
    let uri = match what.as_str() {
        "search" => {
            let q: String = query.unwrap_or_default().trim().chars().take(200).collect();
            if q.is_empty() {
                return Err(err("IO", "Type something to search for."));
            }
            let enc: String = q
                .bytes()
                .map(|b| match b {
                    b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                        (b as char).to_string()
                    }
                    _ => format!("%{b:02X}"),
                })
                .collect();
            format!("spotify:search:{enc}")
        }
        "liked" => "spotify:collection:tracks".into(),
        "library" => "spotify:collection".into(),
        "home" => "spotify:".into(),
        _ => return Err(err("IO", "Unknown Spotify page.")),
    };
    open_uri(&app, &uri).map_err(|_| {
        err(
            "NOT_FOUND",
            "Spotify isn't installed (or doesn't open spotify: links).",
        )
    })
}
