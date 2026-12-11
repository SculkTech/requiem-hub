//! Deadlock's VPK mods: the .vpk files in game/citadel/addons. Off = renamed to
//! ".vpk.disabled" (the game skips it); on = the name put back. The game only
//! loads that folder when gameinfo.gi lists "citadel/addons" (Deadlock Mod
//! Manager adds it).

use crate::minecraft::ModInfo;
use std::path::{Path, PathBuf};

pub const STEAM_ID: &str = "1422450";
const OFF: &str = ".disabled";

pub fn addons_dir(install: &Path) -> PathBuf {
    install.join("game/citadel/addons")
}

pub fn list_mods(install: Option<&Path>) -> Vec<ModInfo> {
    let Some(dir) = install.map(addons_dir) else {
        return vec![];
    };
    let mut out: Vec<ModInfo> = std::fs::read_dir(dir)
        .map(|rd| {
            rd.flatten()
                .filter_map(|e| {
                    let name = e.file_name().to_string_lossy().to_string();
                    let (file, enabled) = match name.strip_suffix(OFF) {
                        Some(f) => (f.to_string(), false),
                        None => (name, true),
                    };
                    file.to_ascii_lowercase()
                        .ends_with(".vpk")
                        .then(|| ModInfo {
                            name: file.clone(),
                            file,
                            enabled,
                            size_bytes: e.metadata().map(|m| m.len()).unwrap_or(0),
                            version: None,
                        })
                })
                .collect()
        })
        .unwrap_or_default();
    out.sort_by(|a, b| a.file.cmp(&b.file));
    out
}

/// Switch one .vpk on or off by renaming it.
pub fn set_mod(install: &Path, file: &str, enabled: bool) -> Result<(), String> {
    if file.contains(['/', '\\']) || !file.to_ascii_lowercase().ends_with(".vpk") {
        return Err("Not a Deadlock mod file.".into());
    }
    let dir = addons_dir(install);
    let (on, off) = (dir.join(file), dir.join(format!("{file}{OFF}")));
    let (from, to) = if enabled { (off, on) } else { (on, off) };
    if !from.is_file() {
        return Ok(());
    }
    std::fs::rename(from, to).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switches_vpks_by_renaming() {
        let t = tempfile::tempdir().unwrap();
        let dir = addons_dir(t.path());
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("pak01_dir.vpk"), b"x").unwrap();
        std::fs::write(dir.join("readme.txt"), b"x").unwrap();
        set_mod(t.path(), "pak01_dir.vpk", false).unwrap();
        let l = list_mods(Some(t.path()));
        assert_eq!((l.len(), l[0].enabled), (1, false));
        set_mod(t.path(), "pak01_dir.vpk", true).unwrap();
        assert!(list_mods(Some(t.path()))[0].enabled);
        assert!(set_mod(t.path(), "../x.vpk", true).is_err());
    }
}
