//! Files two mods both provide, for Vortex and r2modman (Mod Organizer has its own
//! in mo2.rs). Read-only.

use crate::mo2::{overlaps, Overlap};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;

/// Vortex: the deployment manifest it writes into the game folder lists every deployed
/// file and the mod it came from, so it tells both the enabled mods and which one won.
pub fn vortex(game_dir: &Path) -> Option<Vec<Overlap>> {
    let text = [game_dir.join("Data"), game_dir.to_path_buf()]
        .iter()
        .find_map(|d| std::fs::read_to_string(d.join("vortex.deployment.json")).ok())?;
    let v: Value = serde_json::from_str(&text).ok()?;
    let staging = Path::new(v.get("stagingPath")?.as_str()?);
    let (mods, won) = deployed(&v);
    let mut out = overlaps(staging, &mods);
    for o in &mut out {
        if won.get(&o.example) == Some(&o.loser) {
            std::mem::swap(&mut o.winner, &mut o.loser);
        }
    }
    Some(out)
}

/// The deployed mods, and which mod each file came from (paths lower case, `/`).
fn deployed(v: &Value) -> (Vec<String>, HashMap<String, String>) {
    let mut mods: Vec<String> = Vec::new();
    let mut won = HashMap::new();
    for f in v
        .get("files")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        let (Some(rel), Some(src)) = (
            f.get("relPath").and_then(Value::as_str),
            f.get("source").and_then(Value::as_str),
        ) else {
            continue;
        };
        if !mods.iter().any(|m| m == src) {
            mods.push(src.to_string());
        }
        won.insert(rel.replace('\\', "/").to_lowercase(), src.to_string());
    }
    (mods, won)
}

/// r2modman: each mod has its own folder under BepInEx/plugins, so a clash is the same
/// .dll in two mods (BepInEx then loads only one copy). Turned-off mods end in .old.
pub fn r2modman(plugins: &Path) -> Vec<Overlap> {
    let mut seen: HashMap<String, String> = HashMap::new();
    let mut pairs: HashMap<(String, String), (usize, String)> = HashMap::new();
    for m in std::fs::read_dir(plugins)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().is_dir())
    {
        let name = m.file_name().to_string_lossy().into_owned();
        let mut stack = vec![m.path()];
        while let Some(d) = stack.pop() {
            for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
                let p = e.path();
                let file = e.file_name().to_string_lossy().to_lowercase();
                if p.is_dir() {
                    stack.push(p);
                } else if file.ends_with(".dll") {
                    match seen.get(&file) {
                        Some(other) if *other != name => {
                            let e = pairs
                                .entry((name.clone(), other.clone()))
                                .or_insert((0, file.clone()));
                            e.0 += 1;
                        }
                        _ => {
                            seen.insert(file, name.clone());
                        }
                    }
                }
            }
        }
    }
    let mut v: Vec<Overlap> = pairs
        .into_iter()
        .map(|((winner, loser), (files, example))| Overlap {
            winner,
            loser,
            files,
            example,
        })
        .collect();
    v.sort_by(|a, b| b.files.cmp(&a.files).then(a.winner.cmp(&b.winner)));
    v
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn r2modman_same_dll_twice() {
        let d = std::env::temp_dir().join(format!("rh-clash-{}", std::process::id()));
        for (m, f) in [
            ("A-Lib", "Shared.dll"),
            ("B-Mod", "Shared.dll"),
            ("B-Mod", "Own.dll"),
            ("C-Off", "Shared.dll.old"),
        ] {
            std::fs::create_dir_all(d.join(m)).unwrap();
            std::fs::write(d.join(m).join(f), b"x").unwrap();
        }
        let v = r2modman(&d);
        assert_eq!(v.len(), 1);
        assert_eq!(v[0].example, "shared.dll");
        std::fs::remove_dir_all(d).ok();
    }

    #[test]
    fn vortex_manifest() {
        let v = serde_json::json!({"files":[{"relPath":"meshes\\a.nif","source":"ModB"},{"relPath":"b.esp","source":"ModA"}]});
        let (mods, won) = deployed(&v);
        assert_eq!(mods, ["ModB", "ModA"]);
        assert_eq!(won["meshes/a.nif"], "ModB");
    }
}
