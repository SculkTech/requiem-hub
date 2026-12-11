//! RimWorld's mod list, read the same way RimSort does: the active mods (in load
//! order) from the game's ModsConfig.xml, named from each mod's About/About.xml.
//! Saved mod lists (.rml in RimWorld's ModLists folder, written by the game's mod
//! menu and by RimSort) can be switched to: their mod ids replace the active list
//! in ModsConfig.xml (a copy of the old file is kept as ModsConfig.xml.hub-backup).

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
/// Names of saved mod lists (ModLists/*.rml), sorted.
pub fn modlists() -> Vec<String> {
    let Some(dir) = config_dir().and_then(|c| Some(c.parent()?.join("ModLists"))) else {
        return vec![];
    };
    let mut v: Vec<String> = std::fs::read_dir(dir)
        .map(|rd| {
            rd.flatten()
                .filter_map(|e| {
                    e.file_name()
                        .to_string_lossy()
                        .strip_suffix(".rml")
                        .map(String::from)
                })
                .collect()
        })
        .unwrap_or_default();
    v.sort();
    v
}

/// ModsConfig.xml text with its active mods swapped for the ids in a saved list.
pub fn with_modlist(mods_config: &str, rml: &str) -> Option<String> {
    let ids: Vec<String> = tag(rml, "ids")?
        .split("<li>")
        .skip(1)
        .filter_map(|s| s.split("</li>").next())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && !s.contains('<'))
        .collect();
    if ids.is_empty() {
        return None;
    }
    let lower = mods_config.to_ascii_lowercase();
    let start = lower.find("<activemods>")? + "<activemods>".len();
    let end = start + lower[start..].find("</activemods>")?;
    let items: String = ids.iter().map(|i| format!("\n    <li>{i}</li>")).collect();
    Some(format!(
        "{}{items}\n  {}",
        &mods_config[..start],
        &mods_config[end..]
    ))
}

/// Make a saved mod list the active one (close RimWorld first).
pub fn apply_modlist(name: &str) -> Result<(), String> {
    if name.contains(['/', '\\']) {
        return Err("Bad list name.".into());
    }
    let cfg = config_dir().ok_or("RimWorld's config folder wasn't found.")?;
    let file = cfg.join("ModsConfig.xml");
    let now = std::fs::read_to_string(&file).map_err(|e| e.to_string())?;
    let rml = std::fs::read_to_string(
        cfg.parent()
            .ok_or("No ModLists folder.")?
            .join("ModLists")
            .join(format!("{name}.rml")),
    )
    .map_err(|e| e.to_string())?;
    let next = with_modlist(&now, &rml).ok_or("That mod list has no mods in it.")?;
    std::fs::write(cfg.join("ModsConfig.xml.hub-backup"), &now).map_err(|e| e.to_string())?;
    std::fs::write(file, next).map_err(|e| e.to_string())
}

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
    fn swaps_in_a_saved_modlist() {
        let cfg = "<ModsConfigData><version>1.5</version><activeMods><li>ludeon.rimworld</li></activeMods><knownExpansions /></ModsConfigData>";
        let rml = "<savedModList><modList><ids><li>ludeon.rimworld</li><li>brrainz.harmony</li></ids><names><li>Core</li></names></modList></savedModList>";
        let out = with_modlist(cfg, rml).unwrap();
        assert_eq!(active_ids(&out), vec!["ludeon.rimworld", "brrainz.harmony"]);
        assert!(out.contains("<knownExpansions />"));
        assert!(with_modlist(cfg, "<ids></ids>").is_none());
    }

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
