//! Mod update alerts. Only reads public info; updating stays in the mod manager.
//! - r2modman profiles: each mod's newest version from Thunderstore's public API.
//! - Modrinth App packs: the pack's newest version from Modrinth's public API.

use crate::minecraft::ModInfo;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;

const UA: &str = "RequiemHub/0.1 (personal game library)";

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModUpdate {
    pub file: String,
    pub name: String,
    pub installed: String,
    pub latest: String,
}

/// Newest versions already looked up this session ("Author-Mod" -> "1.2.3").
static LATEST: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);

fn get_json(url: &str) -> Result<Value, String> {
    ureq::get(url)
        .header("User-Agent", UA)
        .call()
        .map_err(|e| e.to_string())?
        .body_mut()
        .read_json::<Value>()
        .map_err(|e| e.to_string())
}

/// "1.10.2" -> [1, 10, 2], so 1.10 sorts after 1.9.
fn parts(v: &str) -> Vec<u64> {
    v.split(['.', '-', '+'])
        .map(|p| p.parse().unwrap_or(0))
        .collect()
}

pub fn newer(latest: &str, installed: &str) -> bool {
    parts(latest) > parts(installed)
}

fn thunderstore_latest(id: &str) -> Option<String> {
    if let Some(v) = LATEST
        .lock()
        .ok()
        .and_then(|c| c.as_ref()?.get(id).cloned())
    {
        return Some(v);
    }
    let (ns, name) = id.split_once('-')?;
    let ok = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
    if !ok(ns) || !ok(name) {
        return None;
    }
    let v = get_json(&format!(
        "https://thunderstore.io/api/experimental/package/{ns}/{name}/"
    ))
    .ok()?;
    let latest = v.pointer("/latest/version_number")?.as_str()?.to_string();
    if let Ok(mut c) = LATEST.lock() {
        c.get_or_insert_with(Default::default)
            .insert(id.to_string(), latest.clone());
    }
    Some(latest)
}

/// Mods in an r2modman profile that have a newer version on Thunderstore.
/// Looks up eight mods at a time.
pub fn r2modman_updates(mods: &[ModInfo]) -> Vec<ModUpdate> {
    let with_version: Vec<&ModInfo> = mods.iter().filter(|m| m.version.is_some()).collect();
    let mut out = Vec::new();
    for chunk in with_version.chunks(8) {
        let found: Vec<Option<String>> = std::thread::scope(|s| {
            let hs: Vec<_> = chunk
                .iter()
                .map(|m| s.spawn(|| thunderstore_latest(&m.file)))
                .collect();
            hs.into_iter().map(|h| h.join().ok().flatten()).collect()
        });
        for (m, latest) in chunk.iter().zip(found) {
            let installed = m.version.clone().unwrap_or_default();
            if let Some(latest) = latest.filter(|l| newer(l, &installed)) {
                out.push(ModUpdate {
                    file: m.file.clone(),
                    name: m.name.clone(),
                    installed,
                    latest,
                });
            }
        }
    }
    out.sort_by_key(|u| u.name.to_lowercase());
    out
}

/// A Modrinth App pack's update: (installed version name, newest version name), if newer.
pub fn modrinth_pack_update(
    project_id: &str,
    installed_version_id: &str,
) -> Result<Option<(String, String)>, String> {
    if project_id.is_empty() || !project_id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(None);
    }
    let v = get_json(&format!(
        "https://api.modrinth.com/v2/project/{project_id}/version"
    ))?;
    let list = v.as_array().ok_or("Modrinth sent something unexpected")?;
    Ok(pack_update_from(list, installed_version_id))
}

/// A CurseForge pack's update (your CurseForge API key): (installed file, newest file), if newer.
pub fn curseforge_pack_update(
    key: &str,
    addon_id: u64,
    installed_file: u64,
    installed_name: &str,
) -> Result<Option<(String, String)>, String> {
    let mut resp = ureq::get(&format!("https://api.curseforge.com/v1/mods/{addon_id}"))
        .header("x-api-key", key)
        .header("Accept", "application/json")
        .call()
        .map_err(|e| match e {
            ureq::Error::StatusCode(401 | 403) => {
                "CurseForge didn't accept the API key.".to_string()
            }
            e => format!("Couldn't reach CurseForge ({e})"),
        })?;
    let v: Value = resp.body_mut().read_json().map_err(|e| e.to_string())?;
    Ok(cf_update_from(&v, installed_file, installed_name))
}

fn cf_update_from(
    v: &Value,
    installed_file: u64,
    installed_name: &str,
) -> Option<(String, String)> {
    let d = v.get("data")?;
    let main = d.get("mainFileId")?.as_u64()?;
    if main == installed_file || main == 0 {
        return None;
    }
    let newest = d
        .get("latestFiles")
        .and_then(Value::as_array)
        .and_then(|a| {
            a.iter()
                .find(|f| f.get("id").and_then(Value::as_u64) == Some(main))
        })
        .and_then(|f| f.get("displayName").and_then(Value::as_str))
        .unwrap_or("a newer version")
        .to_string();
    let installed = if installed_name.is_empty() {
        "your version".to_string()
    } else {
        installed_name.to_string()
    };
    Some((installed, newest))
}

fn pack_update_from(list: &[Value], installed_id: &str) -> Option<(String, String)> {
    let name = |x: &Value| {
        x.get("version_number")
            .and_then(Value::as_str)
            .unwrap_or("?")
            .to_string()
    };
    let newest = list.first()?; // Modrinth lists newest first
    if newest.get("id").and_then(Value::as_str) == Some(installed_id) {
        return None;
    }
    let installed = list
        .iter()
        .find(|x| x.get("id").and_then(Value::as_str) == Some(installed_id))
        .map(name)
        .unwrap_or_else(|| "your version".into());
    Some((installed, name(newest)))
}

// ---------- Nexus Mods (Mod Organizer / Wabbajack setups) ----------

fn nexus_get(path: &str, key: &str) -> Result<Value, String> {
    ureq::get(&format!("https://api.nexusmods.com/v1{path}"))
        .header("apikey", key)
        .header("Application-Name", "RequiemHub")
        .header("Application-Version", env!("CARGO_PKG_VERSION"))
        .header("User-Agent", UA)
        .call()
        .map_err(|e| match e {
            ureq::Error::StatusCode(401 | 403) => {
                "Nexus Mods didn't accept the API key.".to_string()
            }
            ureq::Error::StatusCode(429) => {
                "Nexus Mods says to slow down; try again in an hour.".to_string()
            }
            e => format!("Couldn't reach Nexus Mods ({e})"),
        })?
        .body_mut()
        .read_json::<Value>()
        .map_err(|e| e.to_string())
}

/// Updates for Nexus mods. First what Mod Organizer itself noted in meta.ini (free),
/// then with your key: one call per game for mods changed in the last month, and a
/// look-up of only those (at most 60, to stay well inside Nexus' limits).
pub fn nexus_updates(mods: &[crate::mo2::NexusMod], key: Option<&str>) -> Vec<ModUpdate> {
    let mut out: Vec<ModUpdate> = Vec::new();
    let push = |out: &mut Vec<ModUpdate>, m: &crate::mo2::NexusMod, latest: &str| {
        if !latest.is_empty()
            && latest != m.version
            && newer(latest, &m.version)
            && !out.iter().any(|u| u.file == m.name)
        {
            out.push(ModUpdate {
                file: m.name.clone(),
                name: m.name.clone(),
                installed: m.version.clone(),
                latest: latest.to_string(),
            });
        }
    };
    for m in mods {
        push(&mut out, m, &m.newest);
    }
    if let Some(key) = key {
        let mut budget = 60;
        let mut by_game: HashMap<String, Vec<&crate::mo2::NexusMod>> = HashMap::new();
        for m in mods {
            by_game
                .entry(crate::mo2::nexus_domain(&m.game))
                .or_default()
                .push(m);
        }
        for (domain, list) in by_game {
            if domain.is_empty() {
                continue;
            }
            let Ok(Value::Array(changed)) =
                nexus_get(&format!("/games/{domain}/mods/updated.json?period=1m"), key)
            else {
                continue;
            };
            let ids: std::collections::HashSet<u64> = changed
                .iter()
                .filter_map(|c| c.get("mod_id")?.as_u64())
                .collect();
            for m in list.into_iter().filter(|m| ids.contains(&m.mod_id)) {
                if budget == 0 {
                    break;
                }
                budget -= 1;
                if let Ok(v) = nexus_get(&format!("/games/{domain}/mods/{}.json", m.mod_id), key) {
                    if let Some(latest) = v.get("version").and_then(Value::as_str) {
                        push(&mut out, m, latest);
                    }
                }
            }
        }
    }
    out.sort_by_key(|u| u.name.to_lowercase());
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn curseforge_main_file_newer() {
        let v = serde_json::json!({"data": {"mainFileId": 9, "latestFiles": [{"id": 9, "displayName": "Pack 2.0"}]}});
        assert_eq!(
            cf_update_from(&v, 5, "Pack 1.0"),
            Some(("Pack 1.0".into(), "Pack 2.0".into()))
        );
        assert_eq!(cf_update_from(&v, 9, "Pack 2.0"), None);
    }
    use serde_json::json;

    #[test]
    fn nexus_updates_from_meta_ini() {
        let m = |name: &str, v: &str, n: &str| crate::mo2::NexusMod {
            name: name.into(),
            game: "SkyrimSE".into(),
            mod_id: 1,
            version: v.into(),
            newest: n.into(),
        };
        let u = nexus_updates(
            &[
                m("SkyUI", "5.1", "5.2"),
                m("Same", "1.0", "1.0"),
                m("Unknown", "2.0", ""),
            ],
            None,
        );
        assert_eq!(u.len(), 1);
        assert_eq!((u[0].name.as_str(), u[0].latest.as_str()), ("SkyUI", "5.2"));
    }

    #[test]
    fn compares_versions() {
        assert!(newer("1.10.0", "1.9.9"));
        assert!(!newer("1.2.0", "1.2.0"));
        assert!(!newer("1.1", "1.2.0"));
    }

    #[test]
    fn finds_pack_updates() {
        let list = [
            json!({"id": "new", "version_number": "2.0"}),
            json!({"id": "old", "version_number": "1.0"}),
        ];
        assert_eq!(
            pack_update_from(&list, "old"),
            Some(("1.0".into(), "2.0".into()))
        );
        assert_eq!(pack_update_from(&list, "new"), None);
    }
}
