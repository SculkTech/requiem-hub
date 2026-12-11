//! Read-only Steam library reader (spec §6.1).
//!
//! Finds every Steam install, every library folder, every installed game, plus
//! playtime from localconfig.vdf and cover art from Steam's own image cache.
//! Never writes anything to Steam's folders.

use crate::models::{Game, LaunchSpec, SourceKind};
use crate::vdf::{self, Node};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

/// Things Steam installs that are not games.
const NOT_GAMES: &[u64] = &[
    228980,  // Steamworks Common Redistributables
    1070560, // Steam Linux Runtime 1.0 (scout)
    1391110, // Steam Linux Runtime 2.0 (soldier)
    1628350, // Steam Linux Runtime 3.0 (sniper)
    4183110, // Steam Linux Runtime 4.0
];

fn is_tool(appid: u64, name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    NOT_GAMES.contains(&appid)
        || n.starts_with("proton ")
        || n == "proton experimental"
        || n.starts_with("proton hotfix")
        || n.starts_with("steam linux runtime")
        || n.contains("steamworks common redistributables")
        || n.starts_with("steamvr")
}

pub struct SteamScan {
    pub root: Option<PathBuf>,
    pub games: Vec<Game>,
    pub soundtracks: Vec<crate::soundtracks::Soundtrack>,
    pub account_id: Option<String>,
    pub warnings: Vec<String>,
}

/// Steam's own UI font (Motiva Sans) from the Steam install, as (CSS weight, file).
/// Read from your copy of Steam at runtime, never shipped with the hub.
pub fn ui_fonts(override_root: &str) -> Vec<(u16, PathBuf)> {
    let Some(root) = candidate_roots(override_root)
        .into_iter()
        .find(|r| r.is_dir())
    else {
        return Vec::new();
    };
    let mut out = Vec::new();
    let mut stack: Vec<(PathBuf, u8)> = ["steamui", "clientui", "resource"]
        .iter()
        .map(|d| (root.join(d), 0))
        .collect();
    while let Some((dir, depth)) = stack.pop() {
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                if depth < 3 {
                    stack.push((p, depth + 1));
                }
                continue;
            }
            let name = e.file_name().to_string_lossy().to_lowercase();
            let font = [".ttf", ".otf", ".woff2", ".woff"]
                .iter()
                .any(|x| name.ends_with(x));
            if !font || !name.starts_with("motivasans") || name.contains("italic") {
                continue;
            }
            let weight = [
                ("thin", 100),
                ("light", 300),
                ("medium", 500),
                ("bold", 700),
                ("black", 900),
            ]
            .iter()
            .find(|(k, _)| name.contains(k))
            .map_or(400, |(_, w)| *w);
            if !out.iter().any(|(w, _)| *w == weight) {
                out.push((weight, p));
            }
        }
    }
    out.sort();
    out
}

/// All plausible Steam roots for this OS, best first, de-duplicated after resolving symlinks.
pub fn candidate_roots(override_root: &str) -> Vec<PathBuf> {
    let mut c: Vec<PathBuf> = Vec::new();
    if !override_root.trim().is_empty() {
        c.push(PathBuf::from(override_root.trim()));
    }
    #[cfg(windows)]
    {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(k) = hkcu.open_subkey("Software\\Valve\\Steam") {
            if let Ok(p) = k.get_value::<String, _>("SteamPath") {
                c.push(PathBuf::from(p.replace('/', "\\")));
            }
        }
        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        for key in [
            "SOFTWARE\\Wow6432Node\\Valve\\Steam",
            "SOFTWARE\\Valve\\Steam",
        ] {
            if let Ok(k) = hklm.open_subkey(key) {
                if let Ok(p) = k.get_value::<String, _>("InstallPath") {
                    c.push(PathBuf::from(p));
                }
            }
        }
        c.push(PathBuf::from("C:\\Program Files (x86)\\Steam"));
    }
    #[cfg(not(windows))]
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        let data = std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".local/share"));
        c.push(data.join("Steam"));
        c.push(home.join(".steam/steam"));
        c.push(home.join(".steam/root"));
        c.push(home.join(".steam/debian-installation"));
        c.push(home.join(".var/app/com.valvesoftware.Steam/.local/share/Steam"));
        c.push(home.join(".var/app/com.valvesoftware.Steam/.steam/steam"));
        c.push(home.join("snap/steam/common/.local/share/Steam"));
        c.push(home.join("snap/steam/common/.local/share/steam"));
    }
    let mut seen = HashSet::new();
    c.into_iter()
        .filter(|p| p.join("steamapps").is_dir())
        .filter(|p| seen.insert(fs::canonicalize(p).unwrap_or_else(|_| p.clone())))
        .collect()
}

/// Library folders from libraryfolders.vdf (new object format and old string format).
/// Every Steam library folder (for finding Proton builds).
pub fn library_dirs(root_override: &str) -> Vec<PathBuf> {
    candidate_roots(root_override)
        .first()
        .map(|r| library_folders(r))
        .unwrap_or_default()
}

/// Which Proton (or other tool) Steam is set to use per game: app id -> tool name.
/// Read-only, from Steam's config/config.vdf.
pub fn compat_picks(root: &Path) -> HashMap<String, String> {
    let Ok(text) = fs::read_to_string(root.join("config/config.vdf")) else {
        return HashMap::new();
    };
    let doc = vdf::parse(&text);
    doc.path(&[
        "InstallConfigStore",
        "Software",
        "Valve",
        "Steam",
        "CompatToolMapping",
    ])
    .map(|m| {
        m.entries()
            .iter()
            .filter(|(id, _)| id != "0")
            .filter_map(|(id, n)| Some((id.clone(), n.get_str("name")?.to_string())))
            .filter(|(_, name)| !name.is_empty())
            .collect()
    })
    .unwrap_or_default()
}

fn library_folders(root: &Path) -> Vec<PathBuf> {
    let mut out = vec![root.to_path_buf()];
    for file in [
        root.join("steamapps/libraryfolders.vdf"),
        root.join("config/libraryfolders.vdf"),
    ] {
        let Ok(text) = fs::read_to_string(&file) else {
            continue;
        };
        let doc = vdf::parse(&text);
        let Some(lf) = doc
            .get("libraryfolders")
            .or_else(|| doc.get("LibraryFolders"))
        else {
            continue;
        };
        for (key, node) in lf.entries() {
            if !key.chars().all(|c| c.is_ascii_digit()) {
                continue;
            }
            let path = match node {
                Node::Str(s) => Some(s.as_str()),
                Node::Obj(_) => node.get_str("path"),
            };
            if let Some(p) = path {
                out.push(PathBuf::from(p));
            }
        }
    }
    let mut seen = HashSet::new();
    out.into_iter()
        .filter(|p| p.join("steamapps").is_dir())
        .filter(|p| seen.insert(fs::canonicalize(p).unwrap_or_else(|_| p.clone())))
        .collect()
}

#[derive(Default, Clone, Copy)]
struct PlayStats {
    minutes: u64,
    last_played: u64,
}

/// Pick the userdata folder: the one asked for, else the most recently changed localconfig.vdf.
fn pick_userdata(root: &Path, wanted: &str) -> Option<(String, PathBuf)> {
    let base = root.join("userdata");
    if !wanted.trim().is_empty() {
        let f = base.join(wanted.trim()).join("config/localconfig.vdf");
        if f.is_file() {
            return Some((wanted.trim().to_string(), f));
        }
    }
    fs::read_dir(&base)
        .ok()?
        .flatten()
        .filter_map(|e| {
            let id = e.file_name().to_string_lossy().to_string();
            if id == "0" || !id.chars().all(|c| c.is_ascii_digit()) {
                return None;
            }
            let f = e.path().join("config/localconfig.vdf");
            let modified = fs::metadata(&f).and_then(|m| m.modified()).ok()?;
            Some((modified, id, f))
        })
        .max_by_key(|(m, _, _)| *m)
        .map(|(_, id, f)| (id, f))
}

/// Your Steam friends (SteamID64, name) from localconfig.vdf, which Steam keeps
/// offline. No key or internet needed, but no online status either.
pub fn local_friends(root_override: &str, account: &str) -> Vec<(u64, String)> {
    let Some((_, f)) = candidate_roots(root_override)
        .iter()
        .find_map(|r| pick_userdata(r, account))
    else {
        return vec![];
    };
    let doc = vdf::parse(&fs::read_to_string(f).unwrap_or_default());
    let Some(friends) = doc.path(&["UserLocalConfigStore", "friends"]) else {
        return vec![];
    };
    friends
        .entries()
        .iter()
        .filter_map(|(id, n)| {
            let id: u64 = id.parse().ok()?;
            let name = n.get_str("NickName").or(n.get_str("name"))?;
            Some((76561197960265728 + id, name.to_string()))
        })
        .collect()
}

fn playtimes(localconfig: &Path) -> HashMap<u64, PlayStats> {
    let mut out = HashMap::new();
    let Ok(text) = fs::read_to_string(localconfig) else {
        return out;
    };
    let doc = vdf::parse(&text);
    let Some(apps) = doc.path(&["UserLocalConfigStore", "Software", "Valve", "Steam", "apps"])
    else {
        return out;
    };
    for (id, node) in apps.entries() {
        let Ok(appid) = id.parse::<u64>() else {
            continue;
        };
        out.insert(
            appid,
            PlayStats {
                minutes: node.get_u64("Playtime").unwrap_or(0),
                last_played: node.get_u64("LastPlayed").unwrap_or(0),
            },
        );
    }
    out
}

/// Wide banner from Steam's cache: the big library "hero" picture if Steam has it,
/// else the store header. Legacy `<appid>_<name>` files, or `<name>` inside `<appid>/...`.
fn find_header(cache: &Path, appid: u64) -> Option<PathBuf> {
    for name in ["library_hero.jpg", "header.jpg"] {
        let legacy = cache.join(format!("{appid}_{name}"));
        if legacy.is_file() {
            return Some(legacy);
        }
        if let Some(p) = find_in_app_dir(cache, appid, &[name]) {
            return Some(p);
        }
    }
    None
}

/// Look for one of `names` in `<cache>/<appid>/` and up to two folders below it.
fn find_in_app_dir(cache: &Path, appid: u64, names: &[&str]) -> Option<PathBuf> {
    let dir = cache.join(appid.to_string());
    for n in names {
        let direct = dir.join(n);
        if direct.is_file() {
            return Some(direct);
        }
    }
    let mut stack = vec![(dir, 0)];
    while let Some((d, depth)) = stack.pop() {
        let Ok(rd) = fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() && depth < 2 {
                stack.push((p, depth + 1));
            } else if p.file_name().is_some_and(|f| names.iter().any(|n| f == *n)) {
                return Some(p);
            }
        }
    }
    None
}

/// Portrait cover from Steam's cache: legacy `<appid>_library_600x900.jpg`, or the
/// newer `<appid>/<hash>/library_600x900.jpg` / `<appid>/library_600x900.jpg` layout.
fn find_cover(cache: &Path, appid: u64) -> Option<PathBuf> {
    let legacy = cache.join(format!("{appid}_library_600x900.jpg"));
    if legacy.is_file() {
        return Some(legacy);
    }
    let dir = cache.join(appid.to_string());
    let direct = dir.join("library_600x900.jpg");
    if direct.is_file() {
        return Some(direct);
    }
    let mut stack = vec![(dir, 0)];
    while let Some((d, depth)) = stack.pop() {
        let Ok(rd) = fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() && depth < 2 {
                stack.push((p, depth + 1));
            } else if p
                .file_name()
                .is_some_and(|n| n == "library_600x900.jpg" || n == "library_capsule.jpg")
            {
                return Some(p);
            }
        }
    }
    None
}

pub fn scan(root_override: &str, userdata_id: &str) -> SteamScan {
    let mut warnings = Vec::new();
    let roots = candidate_roots(root_override);
    let Some(root) = roots.first().cloned() else {
        return SteamScan {
            root: None,
            games: vec![],
            soundtracks: vec![],
            account_id: None,
            warnings: vec!["Steam was not found".into()],
        };
    };

    let user = pick_userdata(&root, userdata_id);
    let stats = user.as_ref().map(|(_, f)| playtimes(f)).unwrap_or_default();
    if user.is_none() {
        warnings.push("No Steam user data found, so playtime is unknown".into());
    }
    let cache = root.join("appcache/librarycache");

    let mut games: Vec<Game> = Vec::new();
    let mut soundtracks = Vec::new();
    let mut seen = HashSet::new();
    for lib in library_folders(&root) {
        let Ok(rd) = fs::read_dir(lib.join("steamapps")) else {
            continue;
        };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
                continue;
            }
            let Ok(text) = fs::read_to_string(e.path()) else {
                warnings.push(format!("Could not read {name}"));
                continue;
            };
            let doc = vdf::parse(&text);
            let Some(app) = doc.get("AppState") else {
                continue;
            };
            let (Some(appid), Some(title)) = (app.get_u64("appid"), app.get_str("name")) else {
                continue;
            };
            if is_tool(appid, title) || !seen.insert(appid) {
                continue;
            }
            let music = app
                .get_str("installdir")
                .map(|d| lib.join("steamapps/music").join(d));
            if crate::soundtracks::is_soundtrack(music.as_deref(), title) {
                if let Some(dir) = music.filter(|d| d.is_dir()) {
                    let mut s = crate::soundtracks::read(&appid.to_string(), title, &dir);
                    if s.cover_path.is_none() {
                        s.cover_path = find_cover(&cache, appid).map(|p| p.display().to_string());
                    }
                    soundtracks.push(s);
                }
                continue;
            }
            let st = stats.get(&appid).copied().unwrap_or_default();
            // StateFlags bit 4 (value 4) = fully installed.
            let installed = app.get_u64("StateFlags").is_some_and(|f| f & 4 != 0);
            games.push(Game {
                id: format!("steam:{appid}"),
                title: title.to_string(),
                source: SourceKind::Steam,
                native_id: appid.to_string(),
                installed,
                install_dir: app
                    .get_str("installdir")
                    .map(|d| lib.join("steamapps/common").join(d).display().to_string()),
                playtime_minutes: (st.minutes > 0).then_some(st.minutes),
                last_played: (st.last_played > 0).then_some(st.last_played),
                cover_path: find_cover(&cache, appid).map(|p| p.display().to_string()),
                header_path: find_header(&cache, appid).map(|p| p.display().to_string()),
                cover_url: None,
                header_url: None,
                subtitle: None,
                launch: LaunchSpec::Uri {
                    uri: format!("steam://rungameid/{appid}"),
                },
                bound_tool_ids: vec![],
            });
        }
    }
    games.sort_by(|a, b| {
        b.last_played
            .cmp(&a.last_played)
            .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
    });
    crate::soundtracks::link(&mut soundtracks, &games);
    SteamScan {
        root: Some(root),
        games,
        soundtracks,
        account_id: user.map(|(id, _)| id),
        warnings,
    }
}

/// A game you own but haven't installed on this PC (from the Steam Web API).
/// Returns None for tools, soundtracks and other non-games.
pub fn owned_game(
    root: Option<&Path>,
    appid: u64,
    title: &str,
    minutes: u64,
    last: u64,
) -> Option<Game> {
    let lower = title.to_lowercase();
    if is_tool(appid, title) || lower.contains("soundtrack") || lower.ends_with(" ost") {
        return None;
    }
    let cache = root.map(|r| r.join("appcache/librarycache"));
    Some(Game {
        id: format!("steam:{appid}"),
        title: title.to_string(),
        source: SourceKind::Steam,
        native_id: appid.to_string(),
        installed: false,
        install_dir: None,
        playtime_minutes: (minutes > 0).then_some(minutes),
        last_played: (last > 0).then_some(last),
        cover_path: cache
            .as_ref()
            .and_then(|c| find_cover(c, appid))
            .map(|p| p.display().to_string()),
        header_path: cache
            .as_ref()
            .and_then(|c| find_header(c, appid))
            .map(|p| p.display().to_string()),
        cover_url: None,
        header_url: None,
        subtitle: None,
        // Steam offers to install it.
        launch: LaunchSpec::Uri {
            uri: format!("steam://rungameid/{appid}"),
        },
        bound_tool_ids: vec![],
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(p: &Path, s: &str) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, s).unwrap();
    }

    #[test]
    fn reads_local_friends() {
        let t = tempfile::tempdir().unwrap();
        fs::create_dir_all(t.path().join("steamapps")).unwrap();
        write(
            &t.path().join("userdata/123/config/localconfig.vdf"),
            r#""UserLocalConfigStore" { "friends" { "PersonaName" "me"
               "22202" { "name" "Ann" } "44" { "name" "Bo" "NickName" "Bobby" } } }"#,
        );
        let root = t.path().to_string_lossy();
        assert_eq!(
            local_friends(&root, "123"),
            vec![
                (76561197960287930, "Ann".into()),
                (76561197960265772, "Bobby".into())
            ]
        );
    }

    #[test]
    fn scans_a_fake_steam_folder() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path().join("Steam");
        let lib2 = t.path().join("Games2");
        write(
            &root.join("steamapps/libraryfolders.vdf"),
            &format!(
                "\"libraryfolders\" {{ \"0\" {{ \"path\" \"{}\" }} \"1\" {{ \"path\" \"{}\" }} }}",
                root.display(),
                lib2.display()
            ),
        );
        write(&root.join("steamapps/appmanifest_294100.acf"), "\"AppState\" { \"appid\" \"294100\" \"name\" \"RimWorld\" \"StateFlags\" \"4\" \"installdir\" \"RimWorld\" }");
        write(&root.join("steamapps/appmanifest_1493710.acf"), "\"AppState\" { \"appid\" \"1493710\" \"name\" \"Proton Experimental\" \"StateFlags\" \"4\" }");
        write(&lib2.join("steamapps/appmanifest_394360.acf"), "\"AppState\" { \"appid\" \"394360\" \"name\" \"Hearts of Iron IV\" \"StateFlags\" \"6\" }");
        write(&root.join("steamapps/appmanifest_1149640.acf"), "\"AppState\" { \"appid\" \"1149640\" \"name\" \"RimWorld - Soundtrack\" \"StateFlags\" \"4\" \"installdir\" \"RimWorld Soundtrack\" }");
        write(
            &root.join("steamapps/music/RimWorld Soundtrack/02 - Night.mp3"),
            "x",
        );
        write(
            &root.join("steamapps/music/RimWorld Soundtrack/01 - Dawn.mp3"),
            "x",
        );
        write(
            &root.join("steamapps/music/RimWorld Soundtrack/cover.jpg"),
            "x",
        );
        write(
            &root.join("userdata/123/config/localconfig.vdf"),
            "\"UserLocalConfigStore\" { \"Software\" { \"Valve\" { \"Steam\" { \"apps\" { \"294100\" { \"Playtime\" \"61200\" \"LastPlayed\" \"1765000000\" } } } } } }",
        );
        write(
            &root.join("appcache/librarycache/294100/abc123/library_600x900.jpg"),
            "x",
        );

        let s = scan(root.to_str().unwrap(), "");
        let names: Vec<_> = s.games.iter().map(|g| g.title.as_str()).collect();
        assert_eq!(names, vec!["RimWorld", "Hearts of Iron IV"]);
        let rim = &s.games[0];
        assert_eq!(rim.playtime_minutes, Some(61200));
        assert!(rim
            .cover_path
            .as_deref()
            .unwrap()
            .ends_with("library_600x900.jpg"));
        assert_eq!(s.account_id.as_deref(), Some("123"));
        // The soundtrack is not a game: it's listed apart and linked to RimWorld.
        let ost = &s.soundtracks[0];
        assert_eq!(ost.game_id.as_deref(), Some("steam:294100"));
        let tracks: Vec<_> = ost.tracks.iter().map(|t| t.title.as_str()).collect();
        assert_eq!(tracks, ["Dawn", "Night"]);
        assert!(ost.cover_path.as_deref().unwrap().ends_with("cover.jpg"));
    }

    #[test]
    fn missing_steam_is_not_an_error() {
        let s = scan("/definitely/not/here", "");
        // Falls back to the OS default locations, which don't exist in CI.
        if s.root.is_none() {
            assert!(s.games.is_empty());
        }
    }
}
