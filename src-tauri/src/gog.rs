//! GOG games (read-only).
//!
//! GOG Galaxy 2 keeps its library in one SQLite file
//! (`%ProgramData%\GOG.com\Galaxy\storage\galaxy-2.0.db`). We copy it to a
//! temp folder and read the copy, so Galaxy can keep running and nothing of
//! Galaxy's is ever changed. Games installed with GOG's offline installers
//! (no Galaxy) are found in the registry instead.

use crate::models::{Game, LaunchSpec, SourceKind};
use rusqlite::Connection;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

#[derive(Default)]
pub struct GogScan {
    pub games: Vec<Game>,
    pub warnings: Vec<String>,
    pub found: bool,
}

pub fn galaxy_db() -> Option<PathBuf> {
    let base = std::env::var_os("ProgramData").map(PathBuf::from)?;
    let p = base.join("GOG.com/Galaxy/storage/galaxy-2.0.db");
    p.is_file().then_some(p)
}

/// GalaxyClient.exe, used to start GOG games so Galaxy tracks playtime.
pub fn galaxy_client() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use winreg::enums::HKEY_LOCAL_MACHINE;
        if let Ok(k) = winreg::RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey(r"SOFTWARE\WOW6432Node\GOG.com\GalaxyClient\paths")
        {
            if let Ok(dir) = k.get_value::<String, _>("client") {
                let p = PathBuf::from(dir).join("GalaxyClient.exe");
                if p.is_file() {
                    return Some(p);
                }
            }
        }
        let p = PathBuf::from(r"C:\Program Files (x86)\GOG Galaxy\GalaxyClient.exe");
        return p.is_file().then_some(p);
    }
    #[allow(unreachable_code)]
    None
}

/// One row of what we learn about a release ("gog_1207658924" or "generic_...").
#[derive(Default, Debug)]
struct Rel {
    title: Option<String>,
    cover: Option<String>,
    hero: Option<String>,
    minutes: Option<u64>,
    last: Option<u64>,
    exe: Option<String>,
    args: Option<String>,
    hidden: bool,
}

fn piece_type_id(db: &Connection, name: &str) -> Option<i64> {
    db.query_row(
        "SELECT id FROM GamePieceTypes WHERE type = ?1",
        [name],
        |r| r.get(0),
    )
    .ok()
}

/// Run a two-column query, ignoring it if the table doesn't exist in this Galaxy version.
fn pairs<T: rusqlite::types::FromSql>(db: &Connection, sql: &str) -> Vec<(String, T)> {
    let Ok(mut st) = db.prepare(sql) else {
        return Vec::new();
    };
    st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, T>(1)?)))
        .map(|rows| rows.flatten().collect())
        .unwrap_or_default()
}

fn wanted(key: &str) -> bool {
    key.starts_with("gog_") || key.starts_with("generic_")
}

/// Read releases from an opened Galaxy database.
fn read_db(db: &Connection) -> BTreeMap<String, Rel> {
    let mut rels: BTreeMap<String, Rel> = BTreeMap::new();
    let keys = [
        "SELECT gameReleaseKey, 0 FROM ProductPurchaseDates",
        "SELECT releaseKey, 0 FROM LibraryReleases",
        "SELECT gameReleaseKey, 0 FROM PlayTasks",
    ];
    for sql in keys {
        for (k, _) in pairs::<i64>(db, sql) {
            if wanted(&k) {
                rels.entry(k).or_default();
            }
        }
    }

    let json_piece = |name: &str| -> Vec<(String, Value)> {
        let Some(id) = piece_type_id(db, name) else {
            return Vec::new();
        };
        pairs::<String>(
            db,
            &format!("SELECT releaseKey, value FROM GamePieces WHERE gamePieceTypeId = {id}"),
        )
        .into_iter()
        .filter_map(|(k, v)| Some((k, serde_json::from_str(&v).ok()?)))
        .collect()
    };
    for piece in ["originalTitle", "title"] {
        for (k, v) in json_piece(piece) {
            if let (Some(r), Some(t)) = (rels.get_mut(&k), v.get("title").and_then(Value::as_str)) {
                if !t.trim().is_empty() {
                    r.title = Some(t.trim().to_string());
                }
            }
        }
    }
    for piece in ["originalImages", "images"] {
        for (k, v) in json_piece(piece) {
            let Some(r) = rels.get_mut(&k) else { continue };
            // Galaxy keeps GOG's "url_format" with {formatter}/{ext} placeholders;
            // fill them with the sizes Galaxy itself shows.
            let url = |key: &str, formatter: &str| {
                v.get(key)
                    .and_then(Value::as_str)
                    .map(|u| u.replace("{formatter}", formatter).replace("{ext}", "webp"))
                    .filter(|u| gog_image_ok(u))
            };
            if let Some(u) = url("verticalCover", "_glx_vertical_cover") {
                r.cover = Some(u);
            }
            if let Some(u) = url("background", "_glx_bg_top_padding_7") {
                r.hero = Some(u);
            }
        }
    }
    for (k, m) in pairs::<i64>(db, "SELECT releaseKey, minutesInGame FROM GameTimes") {
        if let Some(r) = rels.get_mut(&k) {
            r.minutes = u64::try_from(m).ok().filter(|m| *m > 0);
        }
    }
    for (k, d) in pairs::<String>(
        db,
        "SELECT gameReleaseKey, lastPlayedDate FROM LastPlayedDates",
    ) {
        if let Some(r) = rels.get_mut(&k) {
            r.last = crate::curseforge::iso_to_unix(&d);
        }
    }
    for (k, h) in pairs::<i64>(db, "SELECT releaseKey, isHidden FROM UserReleaseProperties") {
        if let Some(r) = rels.get_mut(&k) {
            r.hidden = h != 0;
        }
    }
    // Primary play task = how Galaxy starts the game (exe + arguments).
    if let Ok(mut st) = db.prepare(
        "SELECT t.gameReleaseKey, p.executablePath, p.commandLineArgs \
         FROM PlayTasks t JOIN PlayTaskLaunchParameters p ON p.playTaskId = t.id \
         WHERE t.isPrimary = 1",
    ) {
        if let Ok(rows) = st.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, Option<String>>(2)?,
            ))
        }) {
            for (k, exe, args) in rows.flatten() {
                if let Some(r) = rels.get_mut(&k) {
                    r.exe = exe.filter(|e| !e.trim().is_empty());
                    r.args = args.filter(|a| !a.trim().is_empty());
                }
            }
        }
    }
    rels
}

/// Art Galaxy already downloaded: `ProgramData/GOG.com/Galaxy/webcache/<user>/<platform>/<game id>/`
/// holds files like `<hash>_glx_vertical_cover.webp`. Maps game id -> (cover, banner).
fn webcache_art() -> HashMap<String, (Option<PathBuf>, Option<PathBuf>)> {
    let mut out: HashMap<String, (Option<PathBuf>, Option<PathBuf>)> = HashMap::new();
    let Some(base) = std::env::var_os("ProgramData").map(PathBuf::from) else {
        return out;
    };
    let mut stack = vec![(base.join("GOG.com/Galaxy/webcache"), 0)];
    while let Some((d, depth)) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&d) else {
            continue;
        };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                if depth < 3 {
                    stack.push((p, depth + 1));
                }
                continue;
            }
            let name = p
                .file_name()
                .map(|n| n.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let Some(id) = d.file_name().map(|n| n.to_string_lossy().to_string()) else {
                continue;
            };
            let slot = out.entry(id).or_default();
            if name.contains("vertical_cover") {
                slot.0 = Some(p);
            } else if name.contains("_glx_bg") || name.contains("background") {
                slot.1 = Some(p);
            }
        }
    }
    out
}

/// Only GOG's own image hosts (the page's CSP allows those).
fn gog_image_ok(u: &str) -> bool {
    u.strip_prefix("https://")
        .and_then(|rest| rest.split('/').next())
        .is_some_and(|host| host == "gog-statics.com" || host.ends_with(".gog-statics.com"))
}

/// Split Galaxy's argument string on spaces, keeping "quoted parts" together.
fn split_args(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut quoted = false;
    for ch in s.chars() {
        match ch {
            '"' => quoted = !quoted,
            c if c.is_whitespace() && !quoted => {
                if !cur.is_empty() {
                    out.push(std::mem::take(&mut cur));
                }
            }
            c => cur.push(c),
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

fn to_game(key: &str, r: Rel, client: Option<&Path>) -> Option<Game> {
    if r.hidden {
        return None;
    }
    let title = r.title?;
    let exe = r.exe.filter(|e| Path::new(e).is_file());
    let installed = exe.is_some();
    let install_dir = exe
        .as_deref()
        .and_then(|e| Path::new(e).parent())
        .map(|d| d.display().to_string());
    let native = key.split_once('_').map_or(key, |(_, id)| id).to_string();
    let launch = match (&exe, client, key.starts_with("gog_")) {
        // GOG game + Galaxy installed: start through Galaxy so it tracks playtime and overlay.
        (Some(_), Some(client), true) => LaunchSpec::Exec {
            exe: client.display().to_string(),
            args: vec![
                "/command=runGame".into(),
                format!("/gameId={native}"),
                format!("/path={}", install_dir.clone().unwrap_or_default()),
            ],
        },
        (Some(exe), _, _) => LaunchSpec::Exec {
            exe: exe.clone(),
            args: r.args.as_deref().map(split_args).unwrap_or_default(),
        },
        // Owned but not installed: show it in Galaxy, where it can be installed.
        (None, _, _) => LaunchSpec::Uri {
            uri: format!("goggalaxy://openGameView/{key}"),
        },
    };
    Some(Game {
        id: format!("gog:{key}"),
        title,
        source: SourceKind::Gog,
        native_id: native,
        installed,
        install_dir,
        playtime_minutes: r.minutes,
        last_played: r.last,
        cover_path: None,
        header_path: None,
        cover_url: r.cover,
        header_url: r.hero,
        subtitle: key
            .starts_with("generic_")
            .then(|| "Added in Galaxy".to_string()),
        launch,
        bound_tool_ids: Vec::new(),
    })
}

/// Games from the GOG offline-installer registry keys (no Galaxy needed).
#[cfg(windows)]
fn registry_games() -> HashMap<String, (String, String, String)> {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    let mut out = HashMap::new();
    let Ok(root) = winreg::RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SOFTWARE\WOW6432Node\GOG.com\Games")
    else {
        return out;
    };
    for id in root.enum_keys().flatten() {
        let Ok(k) = root.open_subkey(&id) else {
            continue;
        };
        let name: String = k.get_value("gameName").unwrap_or_default();
        let path: String = k.get_value("path").unwrap_or_default();
        let exe: String = k.get_value("exe").unwrap_or_default();
        if !name.is_empty() && Path::new(&exe).is_file() {
            out.insert(format!("gog_{id}"), (name, path, exe));
        }
    }
    out
}
#[cfg(not(windows))]
fn registry_games() -> HashMap<String, (String, String, String)> {
    HashMap::new()
}

pub fn scan() -> GogScan {
    let mut out = GogScan::default();
    let mut rels = BTreeMap::new();
    if let Some(db) = galaxy_db() {
        out.found = true;
        match crate::dbcopy::read(&db, "gog", |c| Ok(read_db(c))) {
            Ok(r) => rels = r,
            Err(e) => out
                .warnings
                .push(format!("Couldn't read GOG Galaxy's library: {e}")),
        }
    }
    let client = galaxy_client();
    let mut games: Vec<Game> = rels
        .into_iter()
        .filter_map(|(k, r)| to_game(&k, r, client.as_deref()))
        .collect();
    for (key, (name, path, exe)) in registry_games() {
        out.found = true;
        match games.iter_mut().find(|g| g.id == format!("gog:{key}")) {
            Some(g) if !g.installed => {
                g.installed = true;
                g.install_dir = Some(path);
                g.launch = LaunchSpec::Exec {
                    exe,
                    args: Vec::new(),
                };
            }
            Some(_) => {}
            None => games.push(Game {
                id: format!("gog:{key}"),
                title: name,
                source: SourceKind::Gog,
                native_id: key.trim_start_matches("gog_").to_string(),
                installed: true,
                install_dir: Some(path),
                playtime_minutes: None,
                last_played: None,
                cover_path: None,
                header_path: None,
                cover_url: None,
                header_url: None,
                subtitle: None,
                launch: LaunchSpec::Exec {
                    exe,
                    args: Vec::new(),
                },
                bound_tool_ids: Vec::new(),
            }),
        }
    }
    // Prefer the pictures Galaxy already has on disk (they work offline, custom art too).
    let cached = webcache_art();
    for g in games.iter_mut() {
        if let Some((cover, hero)) = cached.get(&g.native_id) {
            g.cover_path = cover.as_ref().map(|p| p.display().to_string());
            g.header_path = hero.as_ref().map(|p| p.display().to_string());
        }
    }
    out.games = games;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fake_db() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(
            r#"
            CREATE TABLE GamePieceTypes (id INTEGER, type TEXT);
            INSERT INTO GamePieceTypes VALUES (1,'title'),(2,'originalImages'),(3,'meta');
            CREATE TABLE GamePieces (releaseKey TEXT, gamePieceTypeId INTEGER, value TEXT);
            INSERT INTO GamePieces VALUES
              ('gog_1','1','{"title":"MENACE"}'),
              ('gog_1','2','{"verticalCover":"https://images.gog-statics.com/abc{formatter}.{ext}"}'),
              ('generic_9','1','{"title":"S.T.A.L.K.E.R. G.A.M.M.A."}'),
              ('steam_5','1','{"title":"Steam game, skip"}'),
              ('gog_2','1','{"title":"Owned not installed"}'),
              ('gog_3','1','{"title":"Hidden"}');
            CREATE TABLE ProductPurchaseDates (gameReleaseKey TEXT);
            INSERT INTO ProductPurchaseDates VALUES ('gog_1'),('gog_2'),('gog_3'),('steam_5');
            CREATE TABLE PlayTasks (id INTEGER, gameReleaseKey TEXT, isPrimary INTEGER);
            INSERT INTO PlayTasks VALUES (10,'gog_1',1),(11,'generic_9',1);
            CREATE TABLE PlayTaskLaunchParameters (playTaskId INTEGER, executablePath TEXT, commandLineArgs TEXT);
            CREATE TABLE GameTimes (releaseKey TEXT, minutesInGame INTEGER);
            INSERT INTO GameTimes VALUES ('gog_1', 125);
            CREATE TABLE LastPlayedDates (gameReleaseKey TEXT, lastPlayedDate TEXT);
            INSERT INTO LastPlayedDates VALUES ('gog_1','2026-12-01 10:00:00');
            CREATE TABLE UserReleaseProperties (releaseKey TEXT, isHidden INTEGER);
            INSERT INTO UserReleaseProperties VALUES ('gog_3', 1);
            "#,
        )
        .unwrap();
        db
    }

    #[test]
    fn reads_galaxy_library() {
        let dir = tempfile::tempdir().unwrap();
        let exe1 = dir.path().join("menace.exe");
        let exe9 = dir.path().join("gamma.exe");
        std::fs::write(&exe1, "").unwrap();
        std::fs::write(&exe9, "").unwrap();
        let db = fake_db();
        db.execute(
            "INSERT INTO PlayTaskLaunchParameters VALUES (10, ?1, NULL), (11, ?2, '-a \"b c\"')",
            [exe1.to_str().unwrap(), exe9.to_str().unwrap()],
        )
        .unwrap();
        let rels = read_db(&db);
        assert!(!rels.contains_key("steam_5"));
        let games: Vec<Game> = rels
            .into_iter()
            .filter_map(|(k, r)| to_game(&k, r, None))
            .collect();
        assert_eq!(games.len(), 3, "hidden game skipped");
        let menace = games.iter().find(|g| g.id == "gog:gog_1").unwrap();
        assert!(menace.installed);
        assert_eq!(menace.playtime_minutes, Some(125));
        assert!(menace.last_played.is_some());
        assert_eq!(
            menace.cover_url.as_deref(),
            Some("https://images.gog-statics.com/abc_glx_vertical_cover.webp")
        );
        let gamma = games.iter().find(|g| g.id == "gog:generic_9").unwrap();
        assert_eq!(
            gamma.launch,
            LaunchSpec::Exec {
                exe: exe9.display().to_string(),
                args: vec!["-a".into(), "b c".into()]
            }
        );
        let owned = games.iter().find(|g| g.id == "gog:gog_2").unwrap();
        assert!(!owned.installed);
        assert!(
            matches!(&owned.launch, LaunchSpec::Uri { uri } if uri == "goggalaxy://openGameView/gog_2")
        );
    }

    #[test]
    fn galaxy_launch_args() {
        let dir = tempfile::tempdir().unwrap();
        let exe = dir.path().join("game.exe");
        std::fs::write(&exe, "").unwrap();
        let r = Rel {
            title: Some("X".into()),
            exe: Some(exe.display().to_string()),
            ..Default::default()
        };
        let g = to_game("gog_42", r, Some(Path::new("/c/GalaxyClient.exe"))).unwrap();
        let LaunchSpec::Exec { args, .. } = g.launch else {
            panic!()
        };
        assert_eq!(args[0], "/command=runGame");
        assert_eq!(args[1], "/gameId=42");
    }

    #[test]
    fn image_hosts() {
        assert!(gog_image_ok("https://images-1.gog-statics.com/x.jpg"));
        assert!(!gog_image_ok("https://evil.com/gog-statics.com"));
        assert!(!gog_image_ok("http://images.gog-statics.com/x.jpg"));
    }
}
