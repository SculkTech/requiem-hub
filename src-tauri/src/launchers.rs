//! Games from the Epic Games, EA, Ubisoft Connect and Battle.net launchers
//! (Windows). Read-only: Epic's install manifests and Windows' own "installed
//! programs" list. PLAY asks the launcher to start the game where it has a
//! link for that (Epic, Ubisoft); EA and Battle.net games open their launcher.

#![cfg_attr(not(windows), allow(dead_code))]

use crate::models::{Game, LaunchSpec, SourceKind};
use serde_json::Value;

fn game(
    source: SourceKind,
    id: &str,
    title: &str,
    dir: Option<String>,
    launch: LaunchSpec,
) -> Game {
    let tag = match source {
        SourceKind::Epic => "epic",
        SourceKind::Ea => "ea",
        SourceKind::Ubisoft => "ubisoft",
        _ => "battlenet",
    };
    Game {
        id: format!("{tag}:{id}"),
        title: title.to_string(),
        source,
        native_id: id.to_string(),
        installed: true,
        install_dir: dir,
        playtime_minutes: None,
        last_played: None,
        cover_path: None,
        header_path: None,
        cover_url: None,
        header_url: None,
        subtitle: None,
        launch,
        bound_tool_ids: Vec::new(),
    }
}

/// One Epic `.item` manifest -> a game (skips add-ons and half-done installs).
pub fn epic_game(v: &Value) -> Option<Game> {
    let s = |k: &str| v.get(k).and_then(Value::as_str).unwrap_or("");
    let app = s("AppName");
    if app.is_empty()
        || s("MainGameAppName") != app
        || v.get("bIsIncompleteInstall").and_then(Value::as_bool) == Some(true)
    {
        return None;
    }
    let part = crate::heroic::url_part;
    let uri = format!(
        "com.epicgames.launcher://apps/{}%3A{}%3A{}?action=launch&silent=true",
        part(s("CatalogNamespace")),
        part(s("CatalogItemId")),
        part(app)
    );
    let dir = Some(s("InstallLocation").to_string()).filter(|d| !d.is_empty());
    Some(game(
        SourceKind::Epic,
        app,
        s("DisplayName"),
        dir,
        LaunchSpec::Uri { uri },
    ))
}

/// Which launcher an "installed programs" entry belongs to, by its publisher.
/// The launchers themselves (and their helpers) aren't games.
pub fn kind_of(name: &str, publisher: &str) -> Option<SourceKind> {
    let n = name.to_ascii_lowercase();
    if [
        "ea app",
        "origin",
        "battle.net",
        "ea desktop",
        "redistributable",
        "directx",
        "anti-cheat",
        "anticheat",
    ]
    .iter()
    .any(|x| n.contains(x))
    {
        return None;
    }
    let p = publisher.to_ascii_lowercase();
    if p.starts_with("electronic arts") {
        Some(SourceKind::Ea)
    } else if p.starts_with("blizzard") {
        Some(SourceKind::Battlenet)
    } else {
        None
    }
}

#[cfg(windows)]
pub fn scan() -> Vec<Game> {
    use std::path::Path;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;
    let mut out = Vec::new();

    // Epic: one JSON manifest per installed game.
    let data = std::env::var_os("PROGRAMDATA").unwrap_or_else(|| "C:\\ProgramData".into());
    let manifests = Path::new(&data).join(r"Epic\EpicGamesLauncher\Data\Manifests");
    for e in std::fs::read_dir(manifests).into_iter().flatten().flatten() {
        let p = e.path();
        if p.extension().is_some_and(|x| x == "item") {
            if let Some(g) = std::fs::read_to_string(&p)
                .ok()
                .and_then(|t| serde_json::from_str(&t).ok())
                .and_then(|v| epic_game(&v))
            {
                out.push(g);
            }
        }
    }

    // Everything else: Windows' installed-programs list (64- and 32-bit views, plus this user's).
    let roots = [
        (
            HKEY_LOCAL_MACHINE,
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        ),
        (
            HKEY_LOCAL_MACHINE,
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
        ),
        (
            HKEY_CURRENT_USER,
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        ),
    ];
    let mut launcher: [Option<String>; 2] = [None, None]; // EA app, Battle.net
    let mut found = Vec::new();
    for (hive, path) in roots {
        let Ok(root) = RegKey::predef(hive).open_subkey(path) else {
            continue;
        };
        for key in root.enum_keys().flatten() {
            let Ok(k) = root.open_subkey(&key) else {
                continue;
            };
            let get = |n: &str| k.get_value::<String, _>(n).unwrap_or_default();
            let (name, publisher, dir) =
                (get("DisplayName"), get("Publisher"), get("InstallLocation"));
            if name.is_empty() {
                continue;
            }
            // Ubisoft Connect names its games "Uplay Install <id>".
            if let Some(id) = key.strip_prefix("Uplay Install ") {
                let uri = format!("uplay://launch/{}/0", crate::heroic::url_part(id));
                out.push(game(
                    SourceKind::Ubisoft,
                    id,
                    &name,
                    Some(dir).filter(|d| !d.is_empty()),
                    LaunchSpec::Uri { uri },
                ));
                continue;
            }
            let exe = get("DisplayIcon")
                .split(',')
                .next()
                .unwrap_or("")
                .trim_matches('"')
                .to_string();
            let slot = match name.as_str() {
                "EA app" => Some(0),
                "Battle.net" => Some(1),
                _ => None,
            };
            if let Some(i) = slot {
                launcher[i] = Some(exe)
                    .filter(|e| e.to_ascii_lowercase().ends_with(".exe") && Path::new(e).is_file());
            } else if let Some(kind) =
                kind_of(&name, &publisher).filter(|_| Path::new(&dir).is_dir())
            {
                found.push((kind, key, name, dir));
            }
        }
    }
    for (kind, key, name, dir) in found {
        let Some(exe) = launcher[(kind == SourceKind::Battlenet) as usize].clone() else {
            continue;
        };
        if out.iter().any(|g| g.source == kind && g.title == name) {
            continue;
        }
        out.push(game(
            kind,
            &key,
            &name,
            Some(dir),
            LaunchSpec::Exec {
                exe,
                args: Vec::new(),
            },
        ));
    }
    out
}

#[cfg(not(windows))]
pub fn scan() -> Vec<Game> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn epic_manifest() {
        let v = serde_json::json!({"AppName":"Fortnite","MainGameAppName":"Fortnite","DisplayName":"Fortnite",
            "CatalogNamespace":"fn","CatalogItemId":"4fe7","InstallLocation":"C:\\Epic\\Fortnite"});
        let g = epic_game(&v).unwrap();
        assert_eq!(g.id, "epic:Fortnite");
        assert!(
            matches!(g.launch, LaunchSpec::Uri { ref uri } if uri == "com.epicgames.launcher://apps/fn%3A4fe7%3AFortnite?action=launch&silent=true")
        );
        let dlc = serde_json::json!({"AppName":"Dlc1","MainGameAppName":"Fortnite"});
        assert!(epic_game(&dlc).is_none());
    }

    #[test]
    fn publishers() {
        assert_eq!(
            kind_of("Battlefield 2042", "Electronic Arts"),
            Some(SourceKind::Ea)
        );
        assert_eq!(kind_of("EA app", "Electronic Arts"), None);
        assert_eq!(
            kind_of("Diablo IV", "Blizzard Entertainment"),
            Some(SourceKind::Battlenet)
        );
        assert_eq!(kind_of("Battle.net", "Blizzard Entertainment"), None);
        assert_eq!(kind_of("Firefox", "Mozilla"), None);
    }
}
