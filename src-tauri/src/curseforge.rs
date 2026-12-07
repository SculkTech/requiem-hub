//! CurseForge Minecraft modpacks installed on this computer (read-only).
//!
//! The CurseForge app keeps one folder per modpack under
//! `~/curseforge/minecraft/Instances/<name>/`, each with a
//! `minecraftinstance.json`. We only read that file: no API key needed,
//! nothing is downloaded and nothing is changed.

use crate::models::{Game, LaunchSpec, SourceKind};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

pub fn default_instances_dir() -> Option<PathBuf> {
    let home = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })?;
    Some(
        PathBuf::from(home)
            .join("curseforge")
            .join("minecraft")
            .join("Instances"),
    )
}

pub fn instances_dir(override_dir: &str) -> Option<PathBuf> {
    let o = override_dir.trim();
    let dir = if o.is_empty() {
        default_instances_dir()?
    } else {
        PathBuf::from(o)
    };
    dir.is_dir().then_some(dir)
}

/// "2026-12-05T21:14:03.123Z" (or with +00:00) -> Unix seconds. Good enough for sorting.
pub(crate) fn iso_to_unix(s: &str) -> Option<u64> {
    let b = s.as_bytes();
    if b.len() < 19 {
        return None;
    }
    let n = |r: std::ops::Range<usize>| s.get(r)?.parse::<i64>().ok();
    let (y, mo, d, h, mi, se) = (
        n(0..4)?,
        n(5..7)?,
        n(8..10)?,
        n(11..13)?,
        n(14..16)?,
        n(17..19)?,
    );
    if y < 1971 {
        return None; // CurseForge writes 0001-01-01 for "never"
    }
    // Days from civil date (Howard Hinnant's algorithm).
    let y2 = if mo <= 2 { y - 1 } else { y };
    let era = y2.div_euclid(400);
    let yoe = y2 - era * 400;
    let doy = (153 * ((mo + 9) % 12) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146097 + doe - 719468;
    u64::try_from(days * 86400 + h * 3600 + mi * 60 + se).ok()
}

fn read_instance(dir: &Path) -> Option<Game> {
    let text = fs::read_to_string(dir.join("minecraftinstance.json")).ok()?;
    let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    let folder = dir.file_name()?.to_string_lossy().to_string();
    let name = v
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or(&folder)
        .to_string();
    let mc = v.get("gameVersion").and_then(Value::as_str).unwrap_or("");
    let loader = v
        .pointer("/baseModLoader/name")
        .and_then(Value::as_str)
        .unwrap_or("");
    let last = v
        .get("lastPlayed")
        .and_then(Value::as_str)
        .and_then(iso_to_unix);
    // CurseForge counts play time in milliseconds ("timePlayed").
    let minutes = v
        .get("timePlayed")
        .and_then(Value::as_u64)
        .map(|ms| ms / 60_000)
        .filter(|m| *m > 0);
    // Cover: the pack's own picture if CurseForge saved one, else the pack's online thumbnail.
    let local_img = v
        .get("profileImagePath")
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .filter(|p| p.is_file());
    let thumb = v
        .pointer("/installedModpack/thumbnailUrl")
        .and_then(Value::as_str)
        .filter(|u| u.starts_with("https://media.forgecdn.net/"))
        .map(str::to_string);
    let subtitle = [mc, loader]
        .iter()
        .filter(|s| !s.is_empty())
        .cloned()
        .collect::<Vec<_>>()
        .join(" · ");
    Some(Game {
        id: format!("curseforge:{folder}"),
        title: name,
        source: SourceKind::Curseforge,
        native_id: folder,
        installed: true,
        install_dir: Some(dir.display().to_string()),
        playtime_minutes: minutes,
        last_played: last,
        cover_path: local_img.map(|p| p.display().to_string()),
        header_path: None,
        cover_url: thumb,
        header_url: None,
        subtitle: (!subtitle.is_empty()).then_some(subtitle),
        launch: LaunchSpec::Tool {
            tool_id: "curseforge_app".into(),
            args: vec![],
        },
        bound_tool_ids: vec![],
    })
}

pub fn scan(override_dir: &str) -> (Option<PathBuf>, Vec<Game>) {
    let Some(dir) = instances_dir(override_dir) else {
        return (None, vec![]);
    };
    let mut games: Vec<Game> = fs::read_dir(&dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().is_dir())
                .filter_map(|e| read_instance(&e.path()))
                .collect()
        })
        .unwrap_or_default();
    games.sort_by_key(|g| std::cmp::Reverse(g.last_played));
    (Some(dir), games)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert_eq!(iso_to_unix("1970-01-02T00:00:00Z"), None);
        assert_eq!(iso_to_unix("2026-12-05T00:00:00Z"), Some(1_796_428_800));
        assert_eq!(iso_to_unix("0001-01-01T00:00:00"), None);
        assert_eq!(iso_to_unix("junk"), None);
    }

    #[test]
    fn reads_instances() {
        let t = tempfile::tempdir().unwrap();
        let a = t.path().join("Requiem of Gears");
        fs::create_dir_all(&a).unwrap();
        fs::write(
            a.join("minecraftinstance.json"),
            r#"{"name":"Requiem of Gears","gameVersion":"1.21.1","baseModLoader":{"name":"neoforge-21.1.77"},
               "lastPlayed":"2026-12-05T21:14:03.123Z","timePlayed":129396690,"installedModpack":{"thumbnailUrl":"https://media.forgecdn.net/avatars/1/2/x.png"}}"#,
        )
        .unwrap();
        fs::create_dir_all(t.path().join("Broken")).unwrap();
        fs::write(t.path().join("Broken/minecraftinstance.json"), "{not json").unwrap();
        fs::create_dir_all(t.path().join("Empty")).unwrap();

        let (_, games) = scan(t.path().to_str().unwrap());
        assert_eq!(games.len(), 1);
        let g = &games[0];
        assert_eq!(g.id, "curseforge:Requiem of Gears");
        assert_eq!(g.subtitle.as_deref(), Some("1.21.1 · neoforge-21.1.77"));
        assert_eq!(g.playtime_minutes, Some(2156)); // about 35.9 hours
        assert!(g
            .cover_url
            .as_deref()
            .unwrap()
            .starts_with("https://media.forgecdn.net/"));
        assert!(g.last_played.is_some());
    }
}
