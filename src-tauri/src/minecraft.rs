//! Minecraft instances from Prism Launcher and the Modrinth App, plus the mod
//! list for any modpack (CurseForge, Prism, Modrinth).
//!
//! Reading is read-only. The one change we make is turning a mod off or on,
//! which renames `name.jar` <-> `name.jar.disabled` inside that pack's own
//! `mods` folder: the same trick CurseForge, Prism and Modrinth use.

use crate::models::{Game, LaunchSpec, SourceKind};
use rusqlite::types::ValueRef;
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

fn home() -> Option<PathBuf> {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from)
}

fn first_dir(cands: Vec<PathBuf>) -> Option<PathBuf> {
    cands.into_iter().find(|p| p.is_dir())
}

// ---------- Prism Launcher ----------

pub fn prism_dir() -> Option<PathBuf> {
    let mut c = Vec::new();
    if cfg!(windows) {
        if let Some(a) = std::env::var_os("APPDATA") {
            c.push(PathBuf::from(a).join("PrismLauncher/instances"));
        }
    } else if let Some(h) = home() {
        c.push(h.join(".local/share/PrismLauncher/instances"));
        c.push(h.join(".var/app/org.prismlauncher.PrismLauncher/data/PrismLauncher/instances"));
    }
    first_dir(c)
}

/// Tiny reader for Prism's `instance.cfg` (INI-style `key=value`).
fn ini(text: &str) -> HashMap<String, String> {
    text.lines()
        .filter_map(|l| l.split_once('='))
        .map(|(k, v)| (k.trim().to_string(), v.trim().to_string()))
        .collect()
}

fn loader_name(uid: &str) -> Option<&'static str> {
    Some(match uid {
        "net.minecraftforge" => "forge",
        "net.neoforged" => "neoforge",
        "net.fabricmc.fabric-loader" => "fabric",
        "org.quiltmc.quilt-loader" => "quilt",
        _ => return None,
    })
}

fn read_prism(dir: &Path) -> Option<Game> {
    let cfg = ini(&fs::read_to_string(dir.join("instance.cfg")).ok()?);
    let folder = dir.file_name()?.to_string_lossy().to_string();
    let name = cfg
        .get("name")
        .filter(|n| !n.is_empty())
        .cloned()
        .unwrap_or(folder.clone());
    let (mut mc, mut loader) = (String::new(), String::new());
    if let Ok(t) = fs::read_to_string(dir.join("mmc-pack.json")) {
        if let Ok(v) = serde_json::from_str::<Value>(&t) {
            for c in v
                .get("components")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                let uid = c.get("uid").and_then(Value::as_str).unwrap_or("");
                let ver = c.get("version").and_then(Value::as_str).unwrap_or("");
                if uid == "net.minecraft" {
                    mc = ver.to_string();
                } else if let Some(l) = loader_name(uid) {
                    loader = l.to_string();
                }
            }
        }
    }
    let num = |k: &str| {
        cfg.get(k)
            .and_then(|v| v.parse::<u64>().ok())
            .filter(|n| *n > 0)
    };
    let subtitle = [mc.as_str(), loader.as_str()]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" · ");
    Some(Game {
        id: format!("prism:{folder}"),
        title: name,
        source: SourceKind::Prism,
        native_id: folder.clone(),
        installed: true,
        install_dir: Some(dir.display().to_string()),
        playtime_minutes: num("totalTimePlayed").map(|s| s / 60),
        last_played: num("lastLaunchTime").map(|ms| ms / 1000),
        cover_path: None,
        header_path: None,
        cover_url: None,
        header_url: None,
        subtitle: (!subtitle.is_empty()).then_some(subtitle),
        // Prism can start an instance directly: `prismlauncher --launch <folder>`.
        launch: LaunchSpec::Tool {
            tool_id: "prism_launcher".into(),
            args: vec!["--launch".into(), folder],
        },
        bound_tool_ids: vec![],
    })
}

pub fn scan_prism() -> Vec<Game> {
    let Some(dir) = prism_dir() else {
        return vec![];
    };
    let mut games: Vec<Game> = fs::read_dir(&dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().is_dir())
                .filter_map(|e| read_prism(&e.path()))
                .collect()
        })
        .unwrap_or_default();
    games.sort_by_key(|g| std::cmp::Reverse(g.last_played));
    games
}

// ---------- Modrinth App ----------

pub fn modrinth_dir() -> Option<PathBuf> {
    let mut c = Vec::new();
    let base = if cfg!(windows) {
        std::env::var_os("APPDATA").map(PathBuf::from)
    } else {
        home().map(|h| h.join(".local/share"))
    };
    if let Some(b) = base {
        c.push(b.join("ModrinthApp"));
        c.push(b.join("com.modrinth.theseus"));
    }
    if let Some(h) = home().filter(|_| !cfg!(windows)) {
        c.push(h.join(".var/app/com.modrinth.ModrinthApp/data/ModrinthApp"));
    }
    first_dir(
        c.into_iter()
            .filter(|p| p.join("profiles").is_dir())
            .collect(),
    )
}

/// Profile details from the Modrinth App's database, keyed by profile folder.
/// Columns are read by name so small schema changes don't break us.
pub fn modrinth_db(root: &Path) -> HashMap<String, HashMap<String, String>> {
    let mut out = HashMap::new();
    let db = root.join("app.db");
    if !db.is_file() {
        return out;
    }
    let tmp = std::env::temp_dir().join(format!("requiem-hub-mr-{}", std::process::id()));
    if fs::create_dir_all(&tmp).is_err() {
        return out;
    }
    let copy = tmp.join("app.db");
    let _ = (|| -> rusqlite::Result<()> {
        fs::copy(&db, &copy).map_err(|_| rusqlite::Error::InvalidQuery)?;
        let wal = root.join("app.db-wal");
        if wal.is_file() {
            let _ = fs::copy(&wal, tmp.join("app.db-wal"));
        }
        let conn = Connection::open_with_flags(&copy, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        // Older Modrinth App versions keep one "profiles" table; newer ones moved to
        // "instances", with the game version and loader in "instance_content_sets".
        let mut st = conn.prepare("SELECT * FROM profiles").or_else(|_| {
            conn.prepare(
                "SELECT i.*, cs.game_version AS game_version, cs.loader AS mod_loader \
                 FROM instances i LEFT JOIN instance_content_sets cs \
                 ON cs.id = i.applied_content_set_id AND cs.instance_id = i.id",
            )
        })?;
        let cols: Vec<String> = st.column_names().map(|s| s.to_string()).collect();
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let mut m = HashMap::new();
            for (i, c) in cols.iter().enumerate() {
                let v = match r.get_ref(i)? {
                    ValueRef::Text(t) => String::from_utf8_lossy(t).to_string(),
                    ValueRef::Integer(n) => n.to_string(),
                    ValueRef::Real(f) => (f as i64).to_string(),
                    _ => continue,
                };
                m.insert(c.clone(), v);
            }
            if let Some(p) = m.get("path").cloned() {
                out.insert(p, m);
            }
        }
        Ok(())
    })();
    let _ = fs::remove_dir_all(&tmp);
    out
}

pub fn scan_modrinth() -> Vec<Game> {
    let Some(root) = modrinth_dir() else {
        return vec![];
    };
    let info = modrinth_db(&root);
    let mut games: Vec<Game> = fs::read_dir(root.join("profiles"))
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().is_dir())
                .map(|e| {
                    let folder = e.file_name().to_string_lossy().to_string();
                    let m = info.get(&folder);
                    let get = |k: &str| m.and_then(|m| m.get(k)).filter(|v| !v.is_empty()).cloned();
                    let secs = |k: &str| {
                        get(k)
                            .and_then(|v| v.parse::<u64>().ok())
                            .filter(|n| *n > 0)
                    };
                    let played = secs("submitted_time_played").unwrap_or(0)
                        + secs("recent_time_played").unwrap_or(0);
                    let subtitle = [
                        get("game_version"),
                        get("mod_loader").filter(|l| l != "vanilla"),
                    ]
                    .into_iter()
                    .flatten()
                    .collect::<Vec<_>>()
                    .join(" · ");
                    Game {
                        id: format!("modrinth:{folder}"),
                        title: get("name").unwrap_or(folder.clone()),
                        source: SourceKind::Modrinth,
                        native_id: folder.clone(),
                        installed: true,
                        install_dir: Some(e.path().display().to_string()),
                        playtime_minutes: (played > 0).then_some(played / 60),
                        last_played: secs("last_played").map(|t| {
                            if t > 100_000_000_000 {
                                t / 1000
                            } else {
                                t
                            }
                        }),
                        cover_path: get("icon_path").filter(|p| Path::new(p).is_file()),
                        header_path: None,
                        cover_url: None,
                        header_url: None,
                        subtitle: (!subtitle.is_empty()).then_some(subtitle),
                        launch: LaunchSpec::Tool {
                            tool_id: "modrinth_app".into(),
                            args: vec![],
                        },
                        bound_tool_ids: vec![],
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    games.sort_by_key(|g| std::cmp::Reverse(g.last_played));
    games
}

// ---------- mods in a pack ----------

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModInfo {
    /// File name without ".disabled".
    pub file: String,
    pub name: String,
    pub enabled: bool,
    pub size_bytes: u64,
    /// Installed version, when the mod manager records one (r2modman).
    pub version: Option<String>,
}

pub fn is_minecraft(g: &Game) -> bool {
    matches!(
        g.source,
        SourceKind::Curseforge | SourceKind::Prism | SourceKind::Modrinth
    )
}

pub fn mods_dir(g: &Game) -> Option<PathBuf> {
    let base = PathBuf::from(g.install_dir.as_ref()?);
    let cands = match g.source {
        SourceKind::Prism => vec![base.join(".minecraft/mods"), base.join("minecraft/mods")],
        SourceKind::Curseforge | SourceKind::Modrinth => vec![base.join("mods")],
        _ => vec![],
    };
    first_dir(cands)
}

/// Friendly names: CurseForge's own list, Prism's .index files, or a tidied file name.
fn known_names(g: &Game, mods: &Path) -> HashMap<String, String> {
    let mut out = HashMap::new();
    if g.source == SourceKind::Curseforge {
        let p = mods.parent().map(|d| d.join("minecraftinstance.json"));
        if let Some(v) = p
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|t| serde_json::from_str::<Value>(t.trim_start_matches('\u{feff}')).ok())
        {
            for a in v
                .get("installedAddons")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                if let (Some(n), Some(f)) = (
                    a.get("name").and_then(Value::as_str),
                    a.pointer("/installedFile/fileName").and_then(Value::as_str),
                ) {
                    out.insert(f.to_string(), n.to_string());
                }
            }
        }
    }
    if let Ok(rd) = fs::read_dir(mods.join(".index")) {
        for e in rd.flatten() {
            let Ok(t) = fs::read_to_string(e.path()) else {
                continue;
            };
            let Ok(v) = t.parse::<toml::Table>() else {
                continue;
            };
            if let (Some(n), Some(f)) = (
                v.get("name").and_then(|x| x.as_str()),
                v.get("filename").and_then(|x| x.as_str()),
            ) {
                out.insert(f.to_string(), n.to_string());
            }
        }
    }
    out
}

fn tidy(file: &str) -> String {
    file.trim_end_matches(".jar").replace(['_', '-'], " ")
}

pub fn list_mods(g: &Game) -> Vec<ModInfo> {
    let Some(dir) = mods_dir(g) else {
        return vec![];
    };
    let names = known_names(g, &dir);
    let mut mods: Vec<ModInfo> = fs::read_dir(&dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().is_file())
                .filter_map(|e| {
                    let n = e.file_name().to_string_lossy().to_string();
                    let (file, enabled) = match n.strip_suffix(".disabled") {
                        Some(f) => (f.to_string(), false),
                        None => (n, true),
                    };
                    file.ends_with(".jar").then(|| ModInfo {
                        name: names.get(&file).cloned().unwrap_or_else(|| tidy(&file)),
                        size_bytes: e.metadata().map(|m| m.len()).unwrap_or(0),
                        version: None,
                        file,
                        enabled,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    mods.sort_by_key(|m| m.name.to_lowercase());
    mods
}

/// Turn one mod on or off. `file` must be a plain .jar name inside this pack's mods folder.
pub fn set_mod(g: &Game, file: &str, enabled: bool) -> Result<(), String> {
    let plain = !file.is_empty()
        && file.ends_with(".jar")
        && !file.contains(['/', '\\', ':'])
        && file != "."
        && !file.starts_with("..");
    if !plain {
        return Err("That isn't a mod file name.".into());
    }
    let dir = mods_dir(g).ok_or("This pack has no mods folder.")?;
    let on = dir.join(file);
    let off = dir.join(format!("{file}.disabled"));
    let (from, to) = if enabled { (off, on) } else { (on, off) };
    if !from.is_file() {
        return Ok(()); // already in the wanted state
    }
    if to.exists() {
        return Err(
            "Both an enabled and a disabled copy exist; sort it out in the mods folder.".into(),
        );
    }
    fs::rename(&from, &to).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prism_instance() {
        let d = tempfile::tempdir().unwrap();
        let inst = d.path().join("ATM10");
        fs::create_dir_all(inst.join(".minecraft/mods/.index")).unwrap();
        fs::write(
            inst.join("instance.cfg"),
            "[General]\nname=All the Mods 10\nlastLaunchTime=1764900000000\ntotalTimePlayed=7260\n",
        )
        .unwrap();
        fs::write(
            inst.join("mmc-pack.json"),
            r#"{"components":[{"uid":"net.minecraft","version":"1.21.1"},{"uid":"net.neoforged","version":"21.1.1"}]}"#,
        )
        .unwrap();
        let g = read_prism(&inst).unwrap();
        assert_eq!(g.title, "All the Mods 10");
        assert_eq!(g.subtitle.as_deref(), Some("1.21.1 · neoforge"));
        assert_eq!(g.playtime_minutes, Some(121));
        assert_eq!(g.last_played, Some(1_764_900_000));
        assert_eq!(
            g.launch,
            LaunchSpec::Tool {
                tool_id: "prism_launcher".into(),
                args: vec!["--launch".into(), "ATM10".into()]
            }
        );

        let mods = inst.join(".minecraft/mods");
        fs::write(mods.join("jei-1.21.jar"), "x").unwrap();
        fs::write(mods.join("sodium.jar.disabled"), "x").unwrap();
        fs::write(mods.join("notes.txt"), "x").unwrap();
        fs::write(
            mods.join(".index/jei.pw.toml"),
            "name = \"Just Enough Items\"\nfilename = \"jei-1.21.jar\"\n",
        )
        .unwrap();
        let list = list_mods(&g);
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].name, "Just Enough Items");
        assert!(list[0].enabled);
        assert!(!list[1].enabled);

        set_mod(&g, "jei-1.21.jar", false).unwrap();
        assert!(mods.join("jei-1.21.jar.disabled").is_file());
        set_mod(&g, "sodium.jar", true).unwrap();
        assert!(mods.join("sodium.jar").is_file());
        assert!(set_mod(&g, "../evil.jar", true).is_err());
        assert!(set_mod(&g, "a/b.jar", true).is_err());
        assert!(set_mod(&g, "notes.txt", true).is_err());
    }

    #[test]
    fn modrinth_db_old_and_new_schema() {
        let d = tempfile::tempdir().unwrap();
        let conn = Connection::open(d.path().join("app.db")).unwrap();
        conn.execute_batch(
            "CREATE TABLE profiles (path TEXT, name TEXT, game_version TEXT, mod_loader TEXT, submitted_time_played INTEGER, recent_time_played INTEGER);
             INSERT INTO profiles VALUES ('Pack', 'My Pack', '1.20.1', 'forge', 3600, 60);",
        )
        .unwrap();
        drop(conn);
        let m = modrinth_db(d.path());
        assert_eq!(m["Pack"]["submitted_time_played"], "3600");

        let n = tempfile::tempdir().unwrap();
        let conn = Connection::open(n.path().join("app.db")).unwrap();
        conn.execute_batch(
            "CREATE TABLE instances (id TEXT, path TEXT, name TEXT, applied_content_set_id TEXT, last_played INTEGER, submitted_time_played INTEGER, recent_time_played INTEGER);
             CREATE TABLE instance_content_sets (id TEXT, instance_id TEXT, game_version TEXT, loader TEXT);
             INSERT INTO instances VALUES ('i1', 'New', 'New Pack', 'c1', 1764900000, 7200, 0);
             INSERT INTO instance_content_sets VALUES ('c1', 'i1', '1.21.1', 'neoforge');",
        )
        .unwrap();
        drop(conn);
        let m = modrinth_db(n.path());
        assert_eq!(m["New"]["submitted_time_played"], "7200");
        assert_eq!(m["New"]["game_version"], "1.21.1");
        assert_eq!(m["New"]["mod_loader"], "neoforge");
    }
}
