//! RimWorld's mod list, read the same way RimSort does: the active mods (in load
//! order) from the game's ModsConfig.xml, named from each mod's About/About.xml.
//! Read-only: RimSort and the game's own mod menu do the changing.

use crate::minecraft::ModInfo;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

pub const STEAM_ID: &str = "294100";

/// RimWorld's config folder (where ModsConfig.xml lives).
fn config_dir() -> Option<PathBuf> {
    let home = PathBuf::from(std::env::var_os(if cfg!(windows) {
        "USERPROFILE"
    } else {
        "HOME"
    })?);
    let p = if cfg!(windows) {
        home.join(r"AppData\LocalLow\Ludeon Studios\RimWorld by Ludeon Studios\Config")
    } else {
        home.join(".config/unity3d/Ludeon Studios/RimWorld by Ludeon Studios/Config")
    };
    p.is_dir().then_some(p)
}

/// Text between the first `<tag>` and `</tag>` (case-insensitive tag names).
fn tag<'a>(xml: &'a str, name: &str) -> Option<&'a str> {
    let lower = xml.to_ascii_lowercase();
    let open = format!("<{}>", name.to_ascii_lowercase());
    let close = format!("</{}>", name.to_ascii_lowercase());
    let s = lower.find(&open)? + open.len();
    let e = s + lower[s..].find(&close)?;
    Some(xml[s..e].trim())
}

/// Every `<li>` value inside `<activeMods>`, in load order.
pub fn active_ids(mods_config: &str) -> Vec<String> {
    let Some(block) = tag(mods_config, "activeMods") else {
        return Vec::new();
    };
    block
        .split("<li>")
        .skip(1)
        .filter_map(|s| s.split("</li>").next())
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .collect()
}

/// packageId (lower case) -> display name, from the mod folders' About.xml files.
fn names(dirs: &[PathBuf]) -> HashMap<String, String> {
    let mut out = HashMap::new();
    for d in dirs {
        let Ok(rd) = std::fs::read_dir(d) else {
            continue;
        };
        for e in rd.flatten() {
            let Ok(about) = std::fs::read_to_string(e.path().join("About/About.xml")) else {
                continue;
            };
            if let Some(id) = tag(&about, "packageId") {
                let name = tag(&about, "name").unwrap_or(id).to_string();
                out.insert(id.to_ascii_lowercase(), name);
            }
        }
    }
    out
}

/// Where mods live: the game's Data (Core and DLC) and Mods folders, and Steam Workshop downloads.
fn mod_dirs(install_dir: Option<&Path>) -> Vec<PathBuf> {
    let Some(game) = install_dir else {
        return Vec::new();
    };
    let mut v = vec![game.join("Data"), game.join("Mods")];
    // <library>/steamapps/common/RimWorld -> <library>/steamapps/workshop/content/294100
    if let Some(steamapps) = game.parent().and_then(Path::parent) {
        v.push(steamapps.join("workshop/content").join(STEAM_ID));
    }
    v
}

/// Active mods in load order (enabled), then any other installed mods (off).
pub fn list_mods(install_dir: Option<&Path>) -> Vec<ModInfo> {
    let active = config_dir()
        .and_then(|c| std::fs::read_to_string(c.join("ModsConfig.xml")).ok())
        .map(|t| active_ids(&t))
        .unwrap_or_default();
    let names = names(&mod_dirs(install_dir));
    let mut out: Vec<ModInfo> = active
        .iter()
        .map(|id| ModInfo {
            file: id.clone(),
            name: names.get(id).cloned().unwrap_or_else(|| id.clone()),
            enabled: true,
            size_bytes: 0,
            version: None,
        })
        .collect();
    let mut rest: Vec<ModInfo> = names
        .iter()
        .filter(|(id, _)| !active.contains(id))
        .map(|(id, name)| ModInfo {
            file: id.clone(),
            name: name.clone(),
            enabled: false,
            size_bytes: 0,
            version: None,
        })
        .collect();
    rest.sort_by_key(|m| m.name.to_lowercase());
    out.extend(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_load_order() {
        let cfg = "<ModsConfigData><version>1.5</version><activeMods><li>brrainz.harmony</li><li>Ludeon.RimWorld</li></activeMods><knownExpansions/></ModsConfigData>";
        assert_eq!(active_ids(cfg), ["brrainz.harmony", "ludeon.rimworld"]);
        assert!(active_ids("<x/>").is_empty());
    }

    #[test]
    fn names_mods_from_about_files() {
        let t = tempfile::tempdir().unwrap();
        let game = t.path().join("steamapps/common/RimWorld");
        let about = game.join("Mods/Harmony/About");
        std::fs::create_dir_all(&about).unwrap();
        std::fs::write(
            about.join("About.xml"),
            "<ModMetaData><name>Harmony</name><packageId>brrainz.harmony</packageId></ModMetaData>",
        )
        .unwrap();
        let n = names(&mod_dirs(Some(&game)));
        assert_eq!(
            n.get("brrainz.harmony").map(String::as_str),
            Some("Harmony")
        );
    }
}
