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

/// Music → My music: read every music folder (tags, covers) and let the UI play them.
#[tauri::command]
pub(crate) async fn my_music_scan(app: AppHandle) -> CmdResult<mymusic::MyMusic> {
    let (added, data) = {
        let hub = app.state::<Hub>();
        (hub.cfg().music.folders.clone(), hub.app_data.clone())
    };
    let r = tauri::async_runtime::spawn_blocking(move || mymusic::scan(&added, &data))
        .await
        .map_err(|e| err("IO", e.to_string()))?;
    let scope = app.asset_protocol_scope();
    for f in r.folders.iter().filter(|f| f.exists) {
        let _ = scope.allow_directory(&f.path, true);
    }
    let _ = scope.allow_directory(app.state::<Hub>().app_data.join("music-art"), false);
    Ok(r)
}

/// Add a folder of songs to My music (picked in a folder dialog).
#[tauri::command]
pub(crate) async fn my_music_add_folder(app: AppHandle) -> CmdResult<bool> {
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Pick a folder with songs")
        .blocking_pick_folder()
    else {
        return Ok(false);
    };
    let p = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    let p = std::fs::canonicalize(&p).map_or(p, |c| plain_path(&c));
    if !p.is_dir() {
        return Err(err("IO", "Please pick a folder."));
    }
    let s = p.display().to_string();
    app.state::<Hub>().update(|c| {
        if !c.music.folders.contains(&s) {
            c.music.folders.push(s);
        }
    })?;
    Ok(true)
}

/// Stop reading a folder you added (the songs themselves stay where they are).
#[tauri::command]
pub(crate) fn my_music_remove_folder(hub: State<'_, Hub>, path: String) -> CmdResult<()> {
    hub.update(|c| c.music.folders.retain(|f| f != &path))?;
    Ok(())
}

/// Open a My music folder in the file manager. With no path, opens (and makes) the hub's
/// own "Music/Requiem Hub" folder, where you can drop your own songs.
#[tauri::command]
pub(crate) fn my_music_open_folder(
    app: AppHandle,
    hub: State<'_, Hub>,
    path: Option<String>,
) -> CmdResult<()> {
    let listed = mymusic::folders(&hub.cfg().music.folders);
    let dir = match path {
        Some(p) => listed
            .into_iter()
            .map(|(d, _)| d)
            .find(|d| d.display().to_string() == p)
            .ok_or_else(|| err("NOT_FOUND", "That isn't one of your music folders."))?,
        None => {
            let d =
                mymusic::my_folder().ok_or_else(|| err("NOT_FOUND", "No home folder found."))?;
            std::fs::create_dir_all(&d).map_err(|e| err("IO", e.to_string()))?;
            d
        }
    };
    app.opener()
        .open_path(dir.display().to_string(), None::<&str>)
        .map_err(|e| err("IO", e.to_string()))
}

/// One song in a playlist file.
#[derive(serde::Deserialize)]
pub(crate) struct M3uEntry {
    path: String,
    title: String,
    artist: Option<String>,
    seconds: Option<u32>,
}

/// Save a playlist as an .m3u8 file other music apps can open.
#[tauri::command]
pub(crate) async fn playlist_export(
    app: AppHandle,
    name: String,
    songs: Vec<M3uEntry>,
) -> CmdResult<bool> {
    let safe: String = name
        .chars()
        .filter(|c| !r#"<>:"/\|?*"#.contains(*c) && !c.is_control())
        .take(80)
        .collect();
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Save playlist")
        .set_file_name(format!(
            "{}.m3u8",
            if safe.trim().is_empty() {
                "Playlist"
            } else {
                safe.trim()
            }
        ))
        .add_filter("Playlist", &["m3u8", "m3u"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let mut p = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    if !matches!(
        p.extension()
            .and_then(|x| x.to_str())
            .map(str::to_lowercase)
            .as_deref(),
        Some("m3u8" | "m3u")
    ) {
        p.set_extension("m3u8");
    }
    let one_line = |s: &str| s.replace(['\r', '\n'], " ");
    let mut out = String::from("#EXTM3U\n");
    out.push_str(&format!("#PLAYLIST:{}\n", one_line(&name)));
    for s in songs.iter().take(50_000) {
        let label = match &s.artist {
            Some(a) => format!("{} - {}", one_line(a), one_line(&s.title)),
            None => one_line(&s.title),
        };
        out.push_str(&format!(
            "#EXTINF:{},{label}\n{}\n",
            s.seconds.map_or(-1, i64::from),
            one_line(&s.path)
        ));
    }
    std::fs::write(&p, out).map_err(|e| err("IO", e.to_string()))?;
    Ok(true)
}

#[derive(Serialize)]
pub(crate) struct M3uImport {
    name: String,
    /// Song files listed in the playlist that exist on this PC.
    paths: Vec<String>,
    /// Lines that point at files that aren't there (or web streams).
    missing: usize,
}

/// Read an .m3u / .m3u8 playlist file. Relative paths are taken from the file's own folder.
#[tauri::command]
pub(crate) async fn playlist_import(app: AppHandle) -> CmdResult<Option<M3uImport>> {
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Open a playlist")
        .add_filter("Playlist", &["m3u8", "m3u"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let file = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    let meta = std::fs::metadata(&file).map_err(|e| err("IO", e.to_string()))?;
    if meta.len() > 16 * 1024 * 1024 {
        return Err(err("IO", "That playlist file is too big."));
    }
    let bytes = std::fs::read(&file).map_err(|e| err("IO", e.to_string()))?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(Some(parse_m3u(&text, &file)))
}

fn parse_m3u(text: &str, file: &std::path::Path) -> M3uImport {
    let base = file.parent().unwrap_or(std::path::Path::new(""));
    let mut name = file
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Imported playlist".into());
    let (mut paths, mut missing) = (Vec::new(), 0);
    for line in text
        .lines()
        .map(|l| l.trim().trim_start_matches('\u{feff}'))
    {
        if let Some(n) = line.strip_prefix("#PLAYLIST:") {
            if !n.trim().is_empty() {
                name = n.trim().chars().take(100).collect();
            }
            continue;
        }
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let raw = line.strip_prefix("file:///").unwrap_or(line);
        if raw.contains("://") {
            missing += 1;
            continue;
        }
        let p = std::path::Path::new(raw);
        let p = if p.is_absolute() {
            p.to_path_buf()
        } else {
            base.join(p)
        };
        if p.is_file() {
            let p = std::fs::canonicalize(&p).map_or(p, |c| plain_path(&c));
            paths.push(p.display().to_string());
        } else {
            missing += 1;
        }
        if paths.len() >= 50_000 {
            break;
        }
    }
    M3uImport {
        name,
        paths,
        missing,
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_m3u_with_relative_paths_and_names() {
        let d = std::env::temp_dir().join(format!("rh-m3u-{}", std::process::id()));
        std::fs::create_dir_all(d.join("a")).unwrap();
        std::fs::write(d.join("a/one.mp3"), b"x").unwrap();
        let f = d.join("list.m3u8");
        let r = super::parse_m3u("#EXTM3U\n#PLAYLIST:Road trip\n#EXTINF:10,A - One\na/one.mp3\nmissing.mp3\nhttp://radio/stream\n", &f);
        assert_eq!(r.name, "Road trip");
        assert_eq!(r.paths.len(), 1);
        assert!(r.paths[0].ends_with("one.mp3"));
        assert_eq!(r.missing, 2);
        let _ = std::fs::remove_dir_all(&d);
    }
}
