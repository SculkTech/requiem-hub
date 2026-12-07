//! Linux GOG (and other) games from Lutris and minigalaxy. Read-only.
//!
//! - Lutris keeps its library in `pga.db` (SQLite): normal install in
//!   ~/.local/share/lutris, Flatpak in ~/.var/app/net.lutris.Lutris/data/lutris.
//!   We read a copy of it. PLAY asks Lutris to start the game
//!   (`lutris:rungameid/<id>`), so its runner/Wine settings apply.
//! - minigalaxy installs GOG games into one folder (from its config.json);
//!   native Linux games there have a `start.sh`, which PLAY runs.

use crate::models::{Game, LaunchSpec, SourceKind};
use rusqlite::Connection;
use std::path::{Path, PathBuf};

fn home() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from)
}

/// Lutris data folders that exist (normal, Flatpak).
fn lutris_dirs() -> Vec<PathBuf> {
    let Some(home) = home() else {
        return Vec::new();
    };
    let data = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".local/share"));
    [
        data.join("lutris"),
        home.join(".var/app/net.lutris.Lutris/data/lutris"),
    ]
    .into_iter()
    .filter(|d| d.join("pga.db").is_file())
    .collect()
}

struct Row {
    id: i64,
    name: String,
    slug: String,
    runner: String,
    directory: Option<String>,
    playtime_hours: f64,
    lastplayed: i64,
    service: String,
}

fn read_rows(c: &Connection) -> Result<Vec<Row>, String> {
    let mut st = c
        .prepare(
            "SELECT id, name, slug, IFNULL(runner,''), directory, IFNULL(playtime,0), IFNULL(lastplayed,0), IFNULL(service,'') \
             FROM games WHERE installed = 1 AND IFNULL(hidden,0) = 0",
        )
        .map_err(|e| e.to_string())?;
    let rows = st
        .query_map([], |r| {
            Ok(Row {
                id: r.get(0)?,
                name: r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                slug: r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                runner: r.get(3)?,
                directory: r.get(4)?,
                playtime_hours: r.get::<_, f64>(5).unwrap_or(0.0),
                lastplayed: r.get::<_, i64>(6).unwrap_or(0),
                service: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

fn art(dir: &Path, home: &Path, kind: &str, slug: &str) -> Option<String> {
    // Lutris moved its art between versions; look in each known spot.
    [dir.join(kind), home.join(".cache/lutris").join(kind)]
        .iter()
        .flat_map(|d| ["jpg", "png"].map(|e| d.join(format!("{slug}.{e}"))))
        .find(|p| p.is_file())
        .map(|p| p.display().to_string())
}

fn lutris_games(dir: &Path, rows: Vec<Row>) -> Vec<Game> {
    let home = home().unwrap_or_default();
    rows.into_iter()
        .filter(|r| !r.name.is_empty())
        .map(|r| {
            let store = match r.service.as_str() {
                "gog" => "GOG",
                "egs" => "Epic",
                "steam" => "Steam",
                "humblebundle" => "Humble",
                "itchio" => "itch.io",
                _ => "",
            };
            let sub = [
                Some("Lutris"),
                (!store.is_empty()).then_some(store),
                (!r.runner.is_empty()).then_some(r.runner.as_str()),
            ]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>()
            .join(" · ");
            let mins = (r.playtime_hours * 60.0).round() as u64;
            Game {
                id: format!("lutris:{}", r.id),
                title: r.name,
                source: SourceKind::Lutris,
                native_id: r.id.to_string(),
                installed: true,
                install_dir: r.directory.filter(|d| !d.is_empty()),
                playtime_minutes: (mins > 0).then_some(mins),
                last_played: (r.lastplayed > 0).then_some(r.lastplayed as u64),
                cover_path: art(dir, &home, "coverart", &r.slug),
                header_path: art(dir, &home, "banners", &r.slug),
                cover_url: None,
                header_url: None,
                subtitle: Some(sub),
                launch: LaunchSpec::Uri {
                    uri: format!("lutris:rungameid/{}", r.id),
                },
                bound_tool_ids: vec![],
            }
        })
        .collect()
}

/// Folder minigalaxy installs games into, from its config (normal or Flatpak).
fn minigalaxy_dir() -> Option<PathBuf> {
    let home = home()?;
    let cfg = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".config"));
    for f in [
        cfg.join("minigalaxy/config.json"),
        home.join(".var/app/io.github.sharkwouter.Minigalaxy/config/minigalaxy/config.json"),
    ] {
        let Ok(text) = std::fs::read_to_string(&f) else {
            continue;
        };
        let v: serde_json::Value = serde_json::from_str(&text).ok()?;
        if let Some(d) = v.get("install_dir").and_then(|d| d.as_str()) {
            let p = d
                .strip_prefix("~/")
                .map(|r| home.join(r))
                .unwrap_or_else(|| PathBuf::from(d));
            if p.is_dir() {
                return Some(p);
            }
        }
    }
    Some(home.join("GOG Games")).filter(|d| d.is_dir())
}

/// Native games minigalaxy installed: a folder with start.sh (title from its gameinfo file).
pub fn minigalaxy_games(dir: &Path) -> Vec<Game> {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    rd.flatten()
        .map(|e| e.path())
        .filter(|p| p.join("start.sh").is_file())
        .map(|p| {
            let folder = p
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .to_string();
            let title = std::fs::read_to_string(p.join("gameinfo"))
                .ok()
                .and_then(|t| t.lines().next().map(|l| l.trim().to_string()))
                .filter(|t| !t.is_empty())
                .unwrap_or_else(|| folder.clone());
            Game {
                id: format!("gog:minigalaxy:{folder}"),
                title,
                source: SourceKind::Gog,
                native_id: folder,
                installed: true,
                install_dir: Some(p.display().to_string()),
                playtime_minutes: None,
                last_played: None,
                cover_path: None,
                header_path: None,
                cover_url: None,
                header_url: None,
                subtitle: Some("minigalaxy".into()),
                launch: LaunchSpec::Exec {
                    exe: p.join("start.sh").display().to_string(),
                    args: vec![],
                },
                bound_tool_ids: vec![],
            }
        })
        .collect()
}

/// Lutris + minigalaxy games, plus any warnings. Nothing on Windows.
pub fn scan() -> (Vec<Game>, Vec<String>) {
    if cfg!(windows) {
        return (Vec::new(), Vec::new());
    }
    let mut games = Vec::new();
    let mut warn = Vec::new();
    for dir in lutris_dirs() {
        match crate::dbcopy::read(&dir.join("pga.db"), "lutris", read_rows) {
            Ok(rows) => games.extend(lutris_games(&dir, rows)),
            Err(e) => warn.push(format!("Couldn't read Lutris' library: {e}")),
        }
    }
    if let Some(d) = minigalaxy_dir() {
        games.extend(minigalaxy_games(&d));
    }
    games.dedup_by(|a, b| a.id == b.id);
    (games, warn)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_lutris_db() {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(
            "CREATE TABLE games (id INTEGER, name TEXT, slug TEXT, runner TEXT, directory TEXT, playtime REAL, lastplayed INTEGER, \
             installed INTEGER, hidden INTEGER, service TEXT);
             INSERT INTO games VALUES (3,'Stardew','stardew','linux','/g/s',2.5,1700000000,1,0,'gog');
             INSERT INTO games VALUES (4,'Gone','gone','wine','/g/x',0,0,0,0,NULL);",
        )
        .unwrap();
        let rows = read_rows(&c).unwrap();
        assert_eq!(rows.len(), 1);
        let g = lutris_games(Path::new("/nope"), rows);
        assert_eq!(g[0].id, "lutris:3");
        assert_eq!(g[0].playtime_minutes, Some(150));
        assert_eq!(g[0].subtitle.as_deref(), Some("Lutris · GOG · linux"));
        assert!(matches!(&g[0].launch, LaunchSpec::Uri { uri } if uri == "lutris:rungameid/3"));
    }

    #[test]
    fn finds_minigalaxy_games() {
        let t = tempfile::tempdir().unwrap();
        let g = t.path().join("Flight");
        std::fs::create_dir_all(&g).unwrap();
        std::fs::write(g.join("start.sh"), "#!/bin/sh").unwrap();
        std::fs::write(g.join("gameinfo"), "Flight of the Amazon Queen\n1.1\n").unwrap();
        std::fs::create_dir_all(t.path().join("NotAGame")).unwrap();
        let games = minigalaxy_games(t.path());
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].title, "Flight of the Amazon Queen");
    }
}
