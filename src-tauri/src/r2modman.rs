//! r2modman (Thunderstore) mod profiles.
//!
//! r2modman keeps one folder per game under its data folder
//! (`%APPDATA%\r2modmanPlus-local\<Game>\profiles\<Profile>\`), each with a
//! `mods.yml` list. We read that list to show each profile in the Library.
//!
//! "Play" for a BepInEx game on Steam does what r2modman's own "Start modded"
//! does: copy the profile's loader files (winhttp.dll, doorstop_config.ini…)
//! into the game folder, then ask Steam to start the game with the profile's
//! BepInEx. Everything else (installing, updating, switching mods) stays in
//! r2modman, which the hub can dock.

use crate::minecraft::ModInfo;
use crate::models::{Game, LaunchSpec, SourceKind};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// Thunderstore games r2modman knows: folder name -> (display name, Steam app id, mod loader).
/// Generated from r2modman 3.2.21's ecosystem.json (scripts/r2games.py).
fn known_games() -> &'static HashMap<String, (String, String, String)> {
    static GAMES: OnceLock<HashMap<String, (String, String, String)>> = OnceLock::new();
    GAMES.get_or_init(|| {
        serde_json::from_str(include_str!("r2modman_games.json")).unwrap_or_default()
    })
}

/// r2modman's data folders on this computer, user's pick first.
pub fn data_roots(override_dir: &str) -> Vec<PathBuf> {
    let mut c = Vec::new();
    if !override_dir.trim().is_empty() {
        c.push(PathBuf::from(override_dir.trim()));
    }
    if cfg!(windows) {
        if let Some(a) = std::env::var_os("APPDATA").map(PathBuf::from) {
            c.push(a.join("r2modmanPlus-local"));
            c.push(a.join("Thunderstore Mod Manager").join("DataFolder"));
        }
    } else if let Some(h) = std::env::var_os("HOME").map(PathBuf::from) {
        c.push(h.join(".config/r2modmanPlus-local"));
        c.push(h.join(".var/app/com.github.ebkr.r2modman/config/r2modmanPlus-local"));
    }
    c.retain(|p| p.is_dir());
    c.dedup();
    c
}

fn unquote(v: &str) -> String {
    let v = v.trim();
    if v.len() >= 2 && (v.starts_with('\'') && v.ends_with('\'')) {
        return v[1..v.len() - 1].replace("''", "'");
    }
    if v.len() >= 2 && v.starts_with('"') && v.ends_with('"') {
        return v[1..v.len() - 1].replace("\\\"", "\"");
    }
    v.to_string()
}

/// Reads r2modman's `mods.yml` (a js-yaml list of mod objects). Only the top-level
/// keys of each entry matter here, so a small line reader is enough.
pub fn parse_mods_yml(text: &str) -> Vec<ModInfo> {
    let mut out: Vec<ModInfo> = Vec::new();
    let mut cur: Option<HashMap<String, String>> = None;
    // The 2-space key whose nested lines we're reading (versionNumber's major/minor/patch).
    let mut parent = String::new();
    let finish = |m: Option<HashMap<String, String>>, out: &mut Vec<ModInfo>| {
        let Some(m) = m else { return };
        let Some(id) = m.get("name").filter(|n| !n.is_empty()) else {
            return;
        };
        let name = m.get("displayName").filter(|n| !n.is_empty()).unwrap_or(id);
        out.push(ModInfo {
            // Thunderstore id, "Author-Name".
            file: id.clone(),
            name: name.clone(),
            enabled: m.get("enabled").is_none_or(|e| e != "false"),
            size_bytes: 0,
            version: match (m.get("v.major"), m.get("v.minor"), m.get("v.patch")) {
                (Some(a), Some(b), Some(c)) => Some(format!("{a}.{b}.{c}")),
                _ => None,
            },
        });
    };
    for line in text.lines() {
        let entry = if let Some(rest) = line.strip_prefix("- ") {
            finish(cur.take(), &mut out);
            cur = Some(HashMap::new());
            rest
        } else if let Some(rest) = line.strip_prefix("    ") {
            // Nested value: keep versionNumber's parts, skip the rest (dependencies…).
            if parent == "versionNumber" {
                if let (Some(m), Some((k, v))) = (cur.as_mut(), rest.trim().split_once(':')) {
                    m.insert(format!("v.{}", k.trim()), unquote(v));
                }
            }
            continue;
        } else if let Some(rest) = line.strip_prefix("  ") {
            rest
        } else {
            continue;
        };
        if let (Some(m), Some((k, v))) = (cur.as_mut(), entry.split_once(':')) {
            parent = k.trim().to_string();
            m.insert(parent.clone(), unquote(v));
        }
    }
    finish(cur.take(), &mut out);
    out.sort_by_key(|m| m.name.to_lowercase());
    out
}

fn read_mods(profile: &Path) -> Vec<ModInfo> {
    fs::read_to_string(profile.join("mods.yml"))
        .map(|t| parse_mods_yml(&t))
        .unwrap_or_default()
}

/// One Library entry per r2modman profile.
pub fn scan(override_dir: &str) -> Vec<Game> {
    let games = known_games();
    let mut out = Vec::new();
    for root in data_roots(override_dir) {
        let Ok(dirs) = fs::read_dir(&root) else {
            continue;
        };
        for d in dirs.flatten() {
            let folder = d.file_name().to_string_lossy().to_string();
            let Some((name, steam_id, loader)) = games.get(&folder) else {
                continue;
            };
            let Ok(profiles) = fs::read_dir(d.path().join("profiles")) else {
                continue;
            };
            for p in profiles.flatten().filter(|p| p.path().is_dir()) {
                let profile = p.file_name().to_string_lossy().to_string();
                let mods = read_mods(&p.path());
                let on = mods.iter().filter(|m| m.enabled).count();
                out.push(Game {
                    id: format!("r2modman:{folder}/{profile}"),
                    title: name.clone(),
                    source: SourceKind::R2modman,
                    native_id: steam_id.clone(),
                    installed: true,
                    install_dir: Some(p.path().display().to_string()),
                    playtime_minutes: None,
                    last_played: None,
                    cover_path: None,
                    header_path: None,
                    cover_url: None,
                    header_url: None,
                    subtitle: Some(format!("{profile} · {on} mods · {loader}")),
                    launch: LaunchSpec::Tool {
                        tool_id: "r2modman".into(),
                        args: vec![],
                    },
                    bound_tool_ids: vec![],
                });
            }
        }
    }
    out.sort_by_key(|g| (g.title.to_lowercase(), g.id.clone()));
    out
}

/// Mods in a profile (read-only).
pub fn list_mods(g: &Game) -> Vec<ModInfo> {
    g.install_dir
        .as_ref()
        .map(|d| read_mods(Path::new(d)))
        .unwrap_or_default()
}

/// The profile's plugins folder, for "Open folder".
pub fn plugins_dir(g: &Game) -> Option<PathBuf> {
    let base = PathBuf::from(g.install_dir.as_ref()?);
    [base.join("BepInEx/plugins"), base.clone()]
        .into_iter()
        .find(|p| p.is_dir())
}

/// The mod loader r2modman uses for this profile's game ("bepinex", "melonloader"…).
pub fn loader(g: &Game) -> Option<&'static str> {
    let folder = g.id.strip_prefix("r2modman:")?.split('/').next()?;
    known_games().get(folder).map(|(_, _, l)| l.as_str())
}

const PRELOADERS: [&str; 5] = [
    "BepInEx.Unity.Mono.Preloader.dll",
    "BepInEx.Unity.IL2CPP.dll",
    "BepInEx.Preloader.dll",
    "BepInEx.IL2CPP.dll",
    "BepInEx.NET.CoreCLR.dll",
];

/// Copy one file if the game folder's copy differs (size or modified time), like r2modman.
fn sync_file(from: &Path, to: &Path) -> std::io::Result<()> {
    let a = fs::metadata(from)?;
    if let Ok(b) = fs::metadata(to) {
        if a.len() == b.len() && a.modified().ok() == b.modified().ok() {
            return Ok(());
        }
    }
    fs::copy(from, to)?;
    if let Ok(t) = a.modified() {
        let _ = fs::File::options().write(true).open(to)?.set_modified(t);
    }
    Ok(())
}

/// Get a BepInEx profile ready to start through Steam (Windows), the way r2modman's
/// "Start modded" does. Returns the Steam command to run.
pub fn prepare_bepinex(
    profile: &Path,
    game_dir: &Path,
    steam_exe: &Path,
    app_id: &str,
) -> Result<LaunchSpec, String> {
    let core = profile.join("BepInEx").join("core");
    let preloader = PRELOADERS
        .iter()
        .map(|n| core.join(n))
        .find(|p| p.is_file())
        .ok_or("This profile has no BepInEx yet. Open it once in r2modman first.")?;
    if !game_dir.is_dir() {
        return Err("The game's folder wasn't found. Is it installed?".into());
    }
    // Loader files that sit next to the game's .exe (winhttp.dll, doorstop_config.ini…).
    for e in fs::read_dir(profile).map_err(|e| e.to_string())?.flatten() {
        let name = e.file_name();
        let is_file = e.file_type().is_ok_and(|t| t.is_file());
        if !is_file || name.to_string_lossy().eq_ignore_ascii_case("mods.yml") {
            continue;
        }
        sync_file(&e.path(), &game_dir.join(&name)).map_err(|err| {
            format!(
                "Couldn't copy {} into the game folder: {err}",
                name.to_string_lossy()
            )
        })?;
    }
    let v4 = fs::read_to_string(profile.join(".doorstop_version"))
        .ok()
        .and_then(|t| t.trim().split('.').next()?.parse::<u32>().ok())
        .is_some_and(|m| m > 3);
    let (flag, target) = if v4 {
        ("--doorstop-enabled", "--doorstop-target-assembly")
    } else {
        ("--doorstop-enable", "--doorstop-target")
    };
    Ok(LaunchSpec::Exec {
        exe: steam_exe.display().to_string(),
        args: vec![
            "-applaunch".into(),
            app_id.into(),
            flag.into(),
            "true".into(),
            target.into(),
            preloader.display().to_string(),
        ],
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const YML: &str = "- manifestVersion: 1
  name: BepInEx-BepInExPack
  authorName: BepInEx
  displayName: BepInExPack
  versionNumber:
    major: 5
    minor: 4
    patch: 2100
  enabled: true
- manifestVersion: 1
  name: notnotnotswipez-MoreCompany
  displayName: 'More Company: ''Plus'''
  dependencies:
    - BepInEx-BepInExPack-5.4.2100
  enabled: false
";

    #[test]
    fn reads_mods_yml() {
        let m = parse_mods_yml(YML);
        assert_eq!(m.len(), 2);
        assert_eq!(m[0].name, "BepInExPack");
        assert_eq!(m[0].version.as_deref(), Some("5.4.2100"));
        assert_eq!(m[1].version, None);
        assert!(m[0].enabled);
        assert_eq!(m[1].file, "notnotnotswipez-MoreCompany");
        assert_eq!(m[1].name, "More Company: 'Plus'");
        assert!(!m[1].enabled);
    }

    #[test]
    fn known_games_load() {
        let g = known_games();
        assert!(g.len() > 300);
        // The game, not its dedicated server (they share a folder name).
        assert_eq!(g["RiskOfRain2"].1, "632360");
        assert_eq!(g["Valheim"].1, "892970");
        assert!(!g.values().any(|(n, _, _)| n.contains("Dedicated Server")));
        assert_eq!(g["LethalCompany"].1, "1966720");
    }

    #[test]
    fn scans_profiles_and_prepares_launch() {
        let d = tempfile::tempdir().unwrap();
        let prof = d.path().join("LethalCompany/profiles/Friends");
        fs::create_dir_all(prof.join("BepInEx/core")).unwrap();
        fs::write(prof.join("mods.yml"), YML).unwrap();
        fs::write(prof.join("winhttp.dll"), "dll").unwrap();
        fs::write(prof.join("BepInEx/core/BepInEx.Preloader.dll"), "x").unwrap();
        fs::create_dir_all(d.path().join("Unknown/profiles/X")).unwrap();

        let games = scan(&d.path().display().to_string());
        assert_eq!(games.len(), 1);
        let g = &games[0];
        assert_eq!(g.id, "r2modman:LethalCompany/Friends");
        assert_eq!(g.native_id, "1966720");
        assert_eq!(g.subtitle.as_deref(), Some("Friends · 1 mods · bepinex"));
        assert_eq!(loader(g), Some("bepinex"));
        assert_eq!(list_mods(g).len(), 2);

        let game_dir = d.path().join("game");
        fs::create_dir_all(&game_dir).unwrap();
        let spec = prepare_bepinex(&prof, &game_dir, Path::new("steam.exe"), "1966720").unwrap();
        assert!(game_dir.join("winhttp.dll").is_file());
        assert!(!game_dir.join("mods.yml").exists());
        let LaunchSpec::Exec { args, .. } = spec else {
            panic!()
        };
        assert_eq!(
            &args[..5],
            [
                "-applaunch",
                "1966720",
                "--doorstop-enable",
                "true",
                "--doorstop-target"
            ]
        );
        assert!(args[5].ends_with("BepInEx.Preloader.dll"));
    }
}
