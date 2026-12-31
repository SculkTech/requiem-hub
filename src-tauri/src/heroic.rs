//! Games installed with Heroic Games Launcher (Epic, GOG and Amazon, plus games
//! added to Heroic by hand), plus the ones you own there but haven't installed.
//! Read-only: Heroic's own JSON files, from the
//! normal install or the Flatpak (the usual one on Bazzite/Steam Deck).
//!
//! PLAY asks Heroic to start the game (`heroic://launch?appName=..&runner=..`),
//! so Heroic's own Wine/Proton settings, cloud saves and updates apply.

use crate::models::{Game, LaunchSpec, SourceKind};
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// Heroic's config folders that exist on this computer.
pub fn config_dirs() -> Vec<PathBuf> {
    let mut c = Vec::new();
    if cfg!(windows) {
        if let Some(a) = std::env::var_os("APPDATA") {
            c.push(PathBuf::from(a).join("heroic"));
        }
    } else if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        let cfg = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".config"));
        c.push(cfg.join("heroic"));
        c.push(home.join(".var/app/com.heroicgameslauncher.hgl/config/heroic"));
    }
    c.into_iter().filter(|d| d.is_dir()).collect()
}

fn read(p: &Path) -> Option<Value> {
    serde_json::from_str(&std::fs::read_to_string(p).ok()?).ok()
}

/// Online art only from the stores' own image hosts (the page's CSP allows these).
fn image_ok(u: &str) -> bool {
    let host = u
        .strip_prefix("https://")
        .and_then(|r| r.split('/').next())
        .unwrap_or("");
    host.ends_with(".gog-statics.com")
        || host.ends_with(".epicgames.com")
        || host == "m.media-amazon.com"
}

/// Heroic's lists of everything you own, per store.
const LIBRARIES: [(&str, &str); 3] = [
    ("gog", "gog_library.json"),
    ("legendary", "legendary_library.json"),
    ("nile", "nile_library.json"),
];

/// (runner, app id) of every game in those lists, without DLC.
fn owned(dir: &Path) -> Vec<(&'static str, String)> {
    let mut out = Vec::new();
    for (runner, file) in LIBRARIES {
        let Some(v) = read(&dir.join("store_cache").join(file)) else {
            continue;
        };
        // GOG keeps its list under "games", Epic and Amazon under "library".
        let list = v.get("games").or_else(|| v.get("library"));
        for g in list.and_then(Value::as_array).into_iter().flatten() {
            let dlc = g.pointer("/install/is_dlc").and_then(Value::as_bool) == Some(true);
            let no_install = g.get("installable").and_then(Value::as_bool) == Some(false);
            let titled = g
                .get("title")
                .and_then(Value::as_str)
                .is_some_and(|t| !t.trim().is_empty());
            if let (false, false, true, Some(id)) = (
                dlc,
                no_install,
                titled,
                g.get("app_name").and_then(Value::as_str),
            ) {
                out.push((runner, id.to_string()));
            }
        }
    }
    out
}

#[derive(Default, Clone)]
struct Meta {
    title: String,
    cover: Option<String>,
    banner: Option<String>,
}

/// Titles and art from Heroic's store caches: every object with an app_name and a title.
fn metadata(dir: &Path) -> HashMap<String, Meta> {
    fn walk(v: &Value, out: &mut HashMap<String, Meta>) {
        match v {
            Value::Object(o) => {
                let id = o
                    .get("app_name")
                    .or_else(|| o.get("appName"))
                    .and_then(Value::as_str);
                let title = o.get("title").and_then(Value::as_str);
                if let (Some(id), Some(title)) = (id, title) {
                    let art = |k: &str| {
                        o.get(k)
                            .and_then(Value::as_str)
                            .filter(|u| image_ok(u))
                            .map(String::from)
                    };
                    out.entry(id.to_string()).or_insert(Meta {
                        title: title.to_string(),
                        cover: art("art_square").or_else(|| art("art_cover")),
                        banner: art("art_cover"),
                    });
                }
                o.values().for_each(|x| walk(x, out));
            }
            Value::Array(a) => a.iter().for_each(|x| walk(x, out)),
            _ => {}
        }
    }
    let mut out = HashMap::new();
    for (_, f) in LIBRARIES {
        if let Some(v) = read(&dir.join("store_cache").join(f)) {
            walk(&v, &mut out);
        }
    }
    if let Some(v) = read(&dir.join("sideload_apps/library.json")) {
        walk(&v, &mut out);
    }
    out
}

/// Heroic's own playtime records: app -> (minutes, last played).
fn playtimes(dir: &Path) -> HashMap<String, (u64, Option<u64>)> {
    let Some(Value::Object(o)) = read(&dir.join("store/timestamp.json")) else {
        return HashMap::new();
    };
    o.iter()
        .map(|(id, t)| {
            let mins = t.get("totalPlayed").and_then(Value::as_f64).unwrap_or(0.0) as u64;
            let last = t
                .get("lastPlayed")
                .and_then(Value::as_str)
                .and_then(crate::curseforge::iso_to_unix);
            (id.clone(), (mins, last))
        })
        .collect()
}

/// (runner, app id, install folder) for every installed game.
fn installed(dir: &Path) -> Vec<(&'static str, String, Option<String>)> {
    let mut out = Vec::new();
    // GOG: {"installed": [{appName, install_path}]}
    if let Some(v) = read(&dir.join("gog_store/installed.json")) {
        for g in v
            .get("installed")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            if let Some(id) = g.get("appName").and_then(Value::as_str) {
                out.push((
                    "gog",
                    id.to_string(),
                    g.get("install_path")
                        .and_then(Value::as_str)
                        .map(String::from),
                ));
            }
        }
    }
    // Epic (Legendary): {"<app>": {install_path}}
    if let Some(Value::Object(o)) = read(&dir.join("legendaryConfig/legendary/installed.json")) {
        for (id, g) in o {
            out.push((
                "legendary",
                id,
                g.get("install_path")
                    .and_then(Value::as_str)
                    .map(String::from),
            ));
        }
    }
    // Amazon (Nile): [{id, path}]
    if let Some(Value::Array(a)) = read(&dir.join("nile_config/nile/installed.json")) {
        for g in a {
            if let Some(id) = g.get("id").and_then(Value::as_str) {
                out.push((
                    "nile",
                    id.to_string(),
                    g.get("path").and_then(Value::as_str).map(String::from),
                ));
            }
        }
    }
    // Added to Heroic by hand: {"games": [{app_name, is_installed}]}
    if let Some(v) = read(&dir.join("sideload_apps/library.json")) {
        for g in v
            .get("games")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let on = g
                .get("is_installed")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            if let (true, Some(id)) = (on, g.get("app_name").and_then(Value::as_str)) {
                out.push(("sideload", id.to_string(), None));
            }
        }
    }
    out
}

const STORE: [(&str, &str); 4] = [
    ("gog", "GOG"),
    ("legendary", "Epic"),
    ("nile", "Amazon"),
    ("sideload", "Added in Heroic"),
];

pub fn scan() -> Vec<Game> {
    let mut games: Vec<Game> = Vec::new();
    for dir in config_dirs() {
        let meta = metadata(&dir);
        let times = playtimes(&dir);
        let here = installed(&dir)
            .into_iter()
            .map(|(r, id, p)| (r, id, p, true));
        let rest = owned(&dir).into_iter().map(|(r, id)| (r, id, None, false));
        for (runner, id, path, is_installed) in here.chain(rest) {
            let key = format!("heroic:{runner}:{id}");
            if games.iter().any(|g| g.id == key) {
                continue;
            }
            let m = meta.get(&id).cloned().unwrap_or_default();
            let (mins, last) = times.get(&id).copied().unwrap_or((0, None));
            games.push(Game {
                id: key,
                title: if m.title.is_empty() {
                    id.clone()
                } else {
                    m.title
                },
                source: SourceKind::Heroic,
                native_id: id.clone(),
                installed: is_installed,
                install_dir: path,
                playtime_minutes: (mins > 0).then_some(mins),
                last_played: last,
                cover_path: None,
                header_path: None,
                cover_url: m.cover,
                header_url: m.banner,
                subtitle: STORE
                    .iter()
                    .find(|(r, _)| *r == runner)
                    .map(|(_, s)| format!("Heroic · {s}")),
                launch: LaunchSpec::Uri {
                    uri: format!("heroic://launch?appName={}&runner={runner}", url_part(&id)),
                },
                bound_tool_ids: vec![],
            });
        }
    }
    games
}

pub(crate) fn url_part(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn reads_heroic_files() {
        let t = tempfile::tempdir().unwrap();
        let d = t.path();
        fs::create_dir_all(d.join("gog_store")).unwrap();
        fs::create_dir_all(d.join("legendaryConfig/legendary")).unwrap();
        fs::create_dir_all(d.join("store_cache")).unwrap();
        fs::create_dir_all(d.join("store")).unwrap();
        fs::write(
            d.join("gog_store/installed.json"),
            r#"{"installed":[{"appName":"1207","install_path":"/g/a"}]}"#,
        )
        .unwrap();
        fs::write(
            d.join("legendaryConfig/legendary/installed.json"),
            r#"{"Fortnite Thing":{"install_path":"/g/b","title":"X"}}"#,
        )
        .unwrap();
        fs::write(
            d.join("store_cache/gog_library.json"),
            r#"{"games":[{"app_name":"1207","title":"Flight","art_square":"https://images.gog-statics.com/a.jpg","art_cover":"https://evil.example/b.jpg"},{"app_name":"9","title":"Not here"},{"app_name":"10","title":"Extra","install":{"is_dlc":true}}]}"#,
        )
        .unwrap();
        fs::write(
            d.join("store/timestamp.json"),
            r#"{"1207":{"totalPlayed":95,"lastPlayed":"2026-12-01T10:00:00.000Z"}}"#,
        )
        .unwrap();
        let inst = installed(d);
        assert_eq!(inst.len(), 2);
        fs::write(
            d.join("store_cache/legendary_library.json"),
            r#"{"library":[{"app_name":"Q","title":"Quail","install":{}},{"app_name":"R","title":"No","installable":false}]}"#,
        )
        .unwrap();
        // DLC and things Heroic can't install are left out.
        let own: Vec<_> = owned(d)
            .into_iter()
            .map(|(r, id)| format!("{r}:{id}"))
            .collect();
        assert_eq!(own, ["gog:1207", "gog:9", "legendary:Q"]);
        let m = metadata(d);
        assert_eq!(m["1207"].title, "Flight");
        assert!(m["1207"].cover.is_some());
        assert!(m["1207"].banner.is_none());
        assert_eq!(playtimes(d)["1207"].0, 95);
        assert_eq!(url_part("Fortnite Thing"), "Fortnite%20Thing");
    }
}
