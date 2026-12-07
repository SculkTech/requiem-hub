//! Minecraft mod check through Modrinth's public API, read-only:
//! each mod file is looked up by its SHA-1, which tells us
//! - which mods have a newer version for this pack's Minecraft version and loader,
//! - which required mods are missing, and
//! - which installed mods say they don't work together.
//!
//! Two requests for the whole pack (plus one for missing mods' names). Mods that
//! aren't on Modrinth are simply skipped.

use serde::Serialize;
use serde_json::{json, Value};
use sha1::{Digest, Sha1};
use std::collections::{HashMap, HashSet};
use std::path::Path;

const UA: &str = "RequiemHub/0.1 (personal game library)";
const API: &str = "https://api.modrinth.com/v2";

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct ModCheck {
    /// How many of the pack's mods Modrinth knows.
    pub known: usize,
    pub total: usize,
    pub updates: Vec<crate::modupdates::ModUpdate>,
    /// A required mod that isn't in the pack: (missing mod's name, mod that needs it).
    pub missing: Vec<(String, String)>,
    /// Two installed mods where one says it doesn't work with the other.
    pub clashes: Vec<(String, String)>,
}

/// "1.20.1 · forge-47.2.0" / "1.21.1 · neoforge" -> ("1.20.1", "forge").
pub fn version_and_loader(subtitle: &str) -> Option<(String, String)> {
    let mut it = subtitle.split(" · ");
    let mc = it.next()?.trim();
    let loader = it.next()?.trim().split('-').next()?.to_lowercase();
    (!mc.is_empty() && !loader.is_empty()).then(|| (mc.to_string(), loader))
}

fn sha1_file(p: &Path) -> Option<String> {
    let mut f = std::fs::File::open(p).ok()?;
    let mut h = Sha1::new();
    std::io::copy(&mut f, &mut h).ok()?;
    Some(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

fn post(path: &str, body: Value) -> Result<Value, String> {
    ureq::post(&format!("{API}{path}"))
        .header("User-Agent", UA)
        .send_json(body)
        .map_err(|e| format!("Couldn't reach Modrinth ({e})"))?
        .body_mut()
        .read_json()
        .map_err(|e| e.to_string())
}

/// Turn Modrinth's answers into the check. `files` = (file name, display name, sha1).
/// `current` / `latest` map sha1 -> version objects.
pub fn build(
    files: &[(String, String, String)],
    current: &Value,
    latest: &Value,
    names: &HashMap<String, String>,
) -> ModCheck {
    let mut out = ModCheck {
        total: files.len(),
        ..Default::default()
    };
    // project id -> display name of the installed mod
    let mut installed: HashMap<String, String> = HashMap::new();
    for (_, name, hash) in files {
        if let Some(p) = current
            .pointer(&format!("/{hash}/project_id"))
            .and_then(Value::as_str)
        {
            installed.insert(p.to_string(), name.clone());
        }
    }
    out.known = installed.len();
    let mut seen_clash = HashSet::new();
    for (file, name, hash) in files {
        let Some(cur) = current.get(hash) else {
            continue;
        };
        if let Some(new) = latest.get(hash) {
            let (a, b) = (
                cur.get("id").and_then(Value::as_str),
                new.get("id").and_then(Value::as_str),
            );
            let newer_date = new.get("date_published").and_then(Value::as_str)
                > cur.get("date_published").and_then(Value::as_str);
            if a.is_some() && a != b && newer_date {
                let v = |x: &Value| {
                    x.get("version_number")
                        .and_then(Value::as_str)
                        .unwrap_or("?")
                        .to_string()
                };
                out.updates.push(crate::modupdates::ModUpdate {
                    file: file.clone(),
                    name: name.clone(),
                    installed: v(cur),
                    latest: v(new),
                });
            }
        }
        for d in cur
            .get("dependencies")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let Some(pid) = d.get("project_id").and_then(Value::as_str) else {
                continue;
            };
            match d.get("dependency_type").and_then(Value::as_str) {
                Some("required") if !installed.contains_key(pid) => {
                    let need = names.get(pid).cloned().unwrap_or_else(|| pid.to_string());
                    out.missing.push((need, name.clone()));
                }
                Some("incompatible") => {
                    if let Some(other) = installed.get(pid) {
                        let mut pair = [name.clone(), other.clone()];
                        pair.sort();
                        if seen_clash.insert(pair.clone()) {
                            out.clashes.push((pair[0].clone(), pair[1].clone()));
                        }
                    }
                }
                _ => {}
            }
        }
    }
    out.updates.sort_by_key(|u| u.name.to_lowercase());
    out.missing.sort();
    out.missing.dedup();
    out
}

/// Check every enabled .jar in `mods_dir`. `names` maps file name -> display name.
pub fn check(
    mods: &[(String, String, std::path::PathBuf)],
    mc: &str,
    loader: &str,
) -> Result<ModCheck, String> {
    let files: Vec<(String, String, String)> = mods
        .iter()
        .filter_map(|(f, n, p)| Some((f.clone(), n.clone(), sha1_file(p)?)))
        .collect();
    if files.is_empty() {
        return Ok(ModCheck::default());
    }
    let hashes: Vec<&str> = files.iter().map(|f| f.2.as_str()).collect();
    let current = post(
        "/version_files",
        json!({ "hashes": hashes, "algorithm": "sha1" }),
    )?;
    let latest = post(
        "/version_files/update",
        json!({ "hashes": hashes, "algorithm": "sha1", "loaders": [loader], "game_versions": [mc] }),
    )?;
    // Names for required mods that aren't installed.
    let have: HashSet<&str> = files
        .iter()
        .filter_map(|f| {
            current
                .pointer(&format!("/{}/project_id", f.2))
                .and_then(Value::as_str)
        })
        .collect();
    let want: Vec<String> = files
        .iter()
        .filter_map(|f| current.get(&f.2)?.get("dependencies")?.as_array().cloned())
        .flatten()
        .filter(|d| d.get("dependency_type").and_then(Value::as_str) == Some("required"))
        .filter_map(|d| d.get("project_id")?.as_str().map(str::to_string))
        .filter(|p| !have.contains(p.as_str()) && p.chars().all(|c| c.is_ascii_alphanumeric()))
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    let mut names = HashMap::new();
    if !want.is_empty() {
        let ids = serde_json::to_string(&want).unwrap_or_default();
        let url = format!("{API}/projects?ids={}", urlencode(&ids));
        if let Ok(Value::Array(list)) = ureq::get(&url)
            .header("User-Agent", UA)
            .call()
            .map_err(|e| e.to_string())
            .and_then(|mut r| r.body_mut().read_json::<Value>().map_err(|e| e.to_string()))
        {
            for p in list {
                if let (Some(id), Some(t)) = (
                    p.get("id").and_then(Value::as_str),
                    p.get("title").and_then(Value::as_str),
                ) {
                    names.insert(id.to_string(), t.to_string());
                }
            }
        }
    }
    Ok(build(&files, &current, &latest, &names))
}

fn urlencode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_loader_from_subtitle() {
        assert_eq!(
            version_and_loader("1.20.1 · forge-47.2.0"),
            Some(("1.20.1".into(), "forge".into()))
        );
        assert_eq!(
            version_and_loader("1.21.1 · NeoForge"),
            Some(("1.21.1".into(), "neoforge".into()))
        );
        assert_eq!(version_and_loader("1.21.1"), None);
    }

    #[test]
    fn finds_updates_missing_and_clashes() {
        let files = vec![
            ("a.jar".to_string(), "Create".to_string(), "h1".to_string()),
            ("b.jar".to_string(), "Sodium".to_string(), "h2".to_string()),
            (
                "c.jar".to_string(),
                "OptiFine-ish".to_string(),
                "h3".to_string(),
            ),
            (
                "d.jar".to_string(),
                "Not on Modrinth".to_string(),
                "h4".to_string(),
            ),
        ];
        let current = json!({
            "h1": {"id": "v1", "project_id": "create", "version_number": "0.5.1", "date_published": "2024-01-01",
                   "dependencies": [{"project_id": "flywheel", "dependency_type": "required"}]},
            "h2": {"id": "v2", "project_id": "sodium", "version_number": "0.5.8", "date_published": "2024-01-01",
                   "dependencies": [{"project_id": "opt", "dependency_type": "incompatible"}]},
            "h3": {"id": "v3", "project_id": "opt", "version_number": "1", "date_published": "2024-01-01",
                   "dependencies": [{"project_id": "sodium", "dependency_type": "incompatible"}]}
        });
        let latest = json!({
            "h1": {"id": "v9", "version_number": "0.5.2", "date_published": "2024-06-01"},
            "h2": {"id": "v2", "version_number": "0.5.8", "date_published": "2024-01-01"}
        });
        let names = HashMap::from([("flywheel".to_string(), "Flywheel".to_string())]);
        let c = build(&files, &current, &latest, &names);
        assert_eq!((c.known, c.total), (3, 4));
        assert_eq!(c.updates.len(), 1);
        assert_eq!(
            (
                c.updates[0].installed.as_str(),
                c.updates[0].latest.as_str()
            ),
            ("0.5.1", "0.5.2")
        );
        assert_eq!(c.missing, [("Flywheel".to_string(), "Create".to_string())]);
        assert_eq!(
            c.clashes,
            [("OptiFine-ish".to_string(), "Sodium".to_string())]
        );
    }
}
