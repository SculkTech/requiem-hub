//! Games installed with the itch.io app (read-only).
//!
//! The itch app keeps its library in `butler.db` (SQLite) in its own data
//! folder: `caves` are installed games, `games` holds titles and cover links,
//! `install_locations` holds the folders. We copy the database to a temp
//! folder and read the copy, like the GOG reader.
//!
//! PLAY starts the game's own program, picked by the itch app's scan of the
//! install folder ("verdict" candidates): the same target itch uses for its
//! "direct" Steam shortcuts. If there's no native program, PLAY opens the
//! game in the itch app.

use crate::models::{Game, LaunchSpec, SourceKind};
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;
use std::path::{Path, PathBuf};

pub fn butler_db() -> Option<PathBuf> {
    let base = if cfg!(windows) {
        PathBuf::from(std::env::var_os("APPDATA")?).join("itch")
    } else {
        let home = PathBuf::from(std::env::var_os("HOME")?);
        std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".config"))
            .join("itch")
    };
    Some(base.join("db").join("butler.db")).filter(|p| p.is_file())
}

/// Cover links only from itch's own image host (the page's CSP allows it).
fn image_ok(u: &str) -> bool {
    u.strip_prefix("https://")
        .and_then(|rest| rest.split('/').next())
        .is_some_and(|host| host == "img.itch.zone")
}

/// "2026-12-05T21:14:03.123456789Z" or "2026-12-05 21:14:03" -> Unix seconds.
fn when(s: &str) -> Option<u64> {
    crate::curseforge::iso_to_unix(&s.replacen(' ', "T", 1))
}

/// The program to start: a native one for this OS, shallowest first.
fn pick_target(verdict: &str, folder: &Path) -> Option<PathBuf> {
    let v: Value = serde_json::from_str(verdict).ok()?;
    let want = if cfg!(windows) { "windows" } else { "linux" };
    let base = v
        .get("basePath")
        .and_then(Value::as_str)
        .filter(|b| !b.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| folder.to_path_buf());
    let mut c: Vec<(i64, String)> = v
        .get("candidates")?
        .as_array()?
        .iter()
        .filter(|c| c.get("flavor").and_then(Value::as_str) == Some(want))
        .filter_map(|c| {
            Some((
                c.get("depth").and_then(Value::as_i64).unwrap_or(0),
                c.get("path")?.as_str()?.to_string(),
            ))
        })
        .collect();
    c.sort();
    c.into_iter()
        // Stay inside the game's folder.
        .filter(|(_, rel)| {
            !rel.split(['/', '\\']).any(|p| p == "..") && !Path::new(rel).is_absolute()
        })
        .map(|(_, rel)| base.join(rel))
        .find(|p| p.is_file())
}

fn read_db(db: &Connection) -> rusqlite::Result<Vec<Game>> {
    let mut st = db.prepare(
        "SELECT c.game_id, g.title, g.cover_url, g.still_cover_url, c.verdict,
                COALESCE(NULLIF(c.custom_install_folder, ''), l.path || '/' || c.install_folder_name),
                c.seconds_run, c.last_touched_at
         FROM caves c
         LEFT JOIN games g ON g.id = c.game_id
         LEFT JOIN install_locations l ON l.id = c.install_location_id",
    )?;
    let rows = st.query_map([], |r| {
        Ok((
            r.get::<_, i64>(0)?,
            r.get::<_, Option<String>>(1)?,
            r.get::<_, Option<String>>(2)?,
            r.get::<_, Option<String>>(3)?,
            r.get::<_, Option<String>>(4)?,
            r.get::<_, Option<String>>(5)?,
            r.get::<_, Option<i64>>(6)?,
            r.get::<_, Option<String>>(7)?,
        ))
    })?;
    let mut out: Vec<Game> = Vec::new();
    for (id, title, cover, still, verdict, folder, secs, touched) in rows.flatten() {
        let id_str = format!("itch:{id}");
        if out.iter().any(|g| g.id == id_str) {
            continue; // several uploads of one game: keep the first
        }
        let folder = folder.map(PathBuf::from);
        let target = folder
            .as_deref()
            .zip(verdict.as_deref())
            .and_then(|(f, v)| pick_target(v, f));
        let launch = match target {
            Some(exe) => LaunchSpec::Exec {
                exe: exe.display().to_string(),
                args: vec![],
            },
            None => LaunchSpec::Uri {
                uri: format!("itch://games/{id}"),
            },
        };
        out.push(Game {
            id: id_str,
            title: title.unwrap_or_else(|| format!("itch.io game {id}")),
            source: SourceKind::Itch,
            native_id: id.to_string(),
            installed: true,
            install_dir: folder.map(|f| f.display().to_string()),
            playtime_minutes: secs.filter(|s| *s > 0).map(|s| (s as u64) / 60),
            last_played: touched.as_deref().and_then(when),
            cover_path: None,
            header_path: None,
            // Animated GIF covers have a still version; prefer it.
            cover_url: still
                .filter(|u| image_ok(u))
                .or(cover.filter(|u| image_ok(u))),
            subtitle: None,
            launch,
            bound_tool_ids: vec![],
        });
    }
    Ok(out)
}

fn read_copy(db_path: &Path) -> Result<Vec<Game>, String> {
    let tmp = std::env::temp_dir().join(format!("requiem-hub-itch-{}", std::process::id()));
    std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let copy = tmp.join("butler.db");
    let res = (|| {
        std::fs::copy(db_path, &copy).map_err(|e| e.to_string())?;
        // Recent changes may still sit in the write-ahead log next to it.
        let wal = db_path.with_extension("db-wal");
        if wal.is_file() {
            let _ = std::fs::copy(&wal, tmp.join("butler.db-wal"));
        }
        let db = Connection::open_with_flags(&copy, OpenFlags::SQLITE_OPEN_READ_WRITE)
            .map_err(|e| e.to_string())?;
        read_db(&db).map_err(|e| e.to_string())
    })();
    let _ = std::fs::remove_dir_all(&tmp);
    res
}

/// Installed itch.io games, plus a warning if the itch database couldn't be read.
pub fn scan() -> (Vec<Game>, Option<String>) {
    match butler_db() {
        None => (Vec::new(), None),
        Some(db) => match read_copy(&db) {
            Ok(g) => (g, None),
            Err(e) => (
                Vec::new(),
                Some(format!("Couldn't read the itch app's library: {e}")),
            ),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_itch_library() {
        let d = tempfile::tempdir().unwrap();
        let game_dir = d.path().join("apps/celeste-classic");
        std::fs::create_dir_all(game_dir.join("bin")).unwrap();
        let exe = if cfg!(windows) {
            "bin/game.exe"
        } else {
            "bin/game"
        };
        std::fs::write(game_dir.join(exe), "x").unwrap();
        let flavor = if cfg!(windows) { "windows" } else { "linux" };
        let verdict = format!(
            r#"{{"basePath":"","candidates":[{{"path":"{exe}","depth":2,"flavor":"{flavor}"}},{{"path":"../evil","depth":1,"flavor":"{flavor}"}}]}}"#
        );

        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE games (id INTEGER, title TEXT, cover_url TEXT, still_cover_url TEXT);
             CREATE TABLE install_locations (id TEXT, path TEXT);
             CREATE TABLE caves (id TEXT, game_id INTEGER, verdict TEXT, install_location_id TEXT,
               install_folder_name TEXT, custom_install_folder TEXT, seconds_run INTEGER, last_touched_at TEXT);",
        )
        .unwrap();
        db.execute(
            "INSERT INTO games VALUES (7, 'Celeste Classic', 'https://img.itch.zone/a.gif', 'https://img.itch.zone/a.png')",
            [],
        )
        .unwrap();
        db.execute(
            "INSERT INTO games VALUES (8, 'Web Toy', 'https://evil.example/x.png', NULL)",
            [],
        )
        .unwrap();
        db.execute(
            "INSERT INTO install_locations VALUES ('loc', ?1)",
            [d.path().join("apps").display().to_string()],
        )
        .unwrap();
        db.execute(
            "INSERT INTO caves VALUES ('c1', 7, ?1, 'loc', 'celeste-classic', '', 3600, '2026-12-05 21:14:03')",
            [&verdict],
        )
        .unwrap();
        db.execute(
            "INSERT INTO caves VALUES ('c2', 8, NULL, 'loc', 'web-toy', '', 0, NULL)",
            [],
        )
        .unwrap();

        let games = read_db(&db).unwrap();
        assert_eq!(games.len(), 2);
        let g = &games[0];
        assert_eq!(g.id, "itch:7");
        assert_eq!(g.title, "Celeste Classic");
        assert_eq!(g.playtime_minutes, Some(60));
        assert_eq!(g.last_played, Some(1_796_505_243));
        assert_eq!(g.cover_url.as_deref(), Some("https://img.itch.zone/a.png"));
        match &g.launch {
            LaunchSpec::Exec { exe, .. } => {
                assert!(exe.ends_with("game.exe") || exe.ends_with("game"))
            }
            other => panic!("{other:?}"),
        }
        let w = &games[1];
        assert_eq!(w.cover_url, None);
        assert_eq!(
            w.launch,
            LaunchSpec::Uri {
                uri: "itch://games/8".into()
            }
        );
    }
}
