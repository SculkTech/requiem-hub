//! Steam's own collections, read one way (Steam's files are never written).
//! They live in userdata/<account>/config/cloudstorage/cloud-storage-namespace-1.json:
//! a list of [key, {value: "<json>", is_deleted}] pairs, where keys starting with
//! "user-collections." hold {id, name, added: [appid], removed: [appid]}.
//! Dynamic collections (made from filters) only have a filter, so they're counted, not imported.

use serde::Serialize;
use serde_json::Value;
use std::path::Path;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SteamCollection {
    pub id: String,
    pub name: String,
    pub apps: Vec<u64>,
    /// Built from Steam filters; its games can't be read from the file.
    pub dynamic: bool,
}

pub fn parse(text: &str) -> Vec<SteamCollection> {
    let Ok(Value::Array(items)) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    let mut out: Vec<SteamCollection> = items
        .iter()
        .filter_map(|item| {
            let key = item.get(0)?.as_str()?;
            let entry = item.get(1)?;
            if !key.starts_with("user-collections.")
                || entry.get("is_deleted").and_then(Value::as_bool) == Some(true)
            {
                return None;
            }
            let v: Value = serde_json::from_str(entry.get("value")?.as_str()?).ok()?;
            let id = v.get("id")?.as_str()?.to_string();
            if id == "hidden" {
                return None; // the hub has its own Hide
            }
            let name = match (id.as_str(), v.get("name").and_then(Value::as_str)) {
                ("favorite", _) => "Favorites (Steam)".to_string(),
                (_, Some(n)) if !n.trim().is_empty() => n.trim().to_string(),
                _ => return None,
            };
            let ids = |k: &str| -> Vec<u64> {
                v.get(k)
                    .and_then(Value::as_array)
                    .map(|a| a.iter().filter_map(Value::as_u64).collect())
                    .unwrap_or_default()
            };
            let removed = ids("removed");
            let apps = ids("added")
                .into_iter()
                .filter(|a| !removed.contains(a))
                .collect();
            Some(SteamCollection {
                id,
                name,
                apps,
                dynamic: v.get("filterSpec").is_some_and(|f| !f.is_null()),
            })
        })
        .collect();
    out.sort_by_key(|c| c.name.to_lowercase());
    out
}

pub fn read(steam_root: &Path, account: &str) -> Result<Vec<SteamCollection>, String> {
    if account.is_empty() || !account.chars().all(|c| c.is_ascii_digit()) {
        return Err("No Steam account found on this PC yet.".into());
    }
    let f = steam_root
        .join("userdata")
        .join(account)
        .join("config/cloudstorage/cloud-storage-namespace-1.json");
    let text = std::fs::read_to_string(&f).map_err(|_| "Steam hasn't saved any collections on this PC yet. Open your Steam library once, then try again.".to_string())?;
    Ok(parse(&text))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_static_collections_and_skips_deleted() {
        let v = |j: &str| serde_json::to_string(j).unwrap();
        let text = format!(
            "[[\"user-collections.uc-1\",{{\"key\":\"x\",\"value\":{}}}],\
             [\"user-collections.uc-2\",{{\"is_deleted\":true}}],\
             [\"user-collections.favorite\",{{\"value\":{}}}],\
             [\"user-collections.hidden\",{{\"value\":{}}}],\
             [\"user-collections.uc-3\",{{\"value\":{}}}],\
             [\"showcases.1\",{{\"value\":\"{{}}\"}}]]",
            v(r#"{"id":"uc-1","name":"Co-op","added":[10,20,30],"removed":[20]}"#),
            v(r#"{"id":"favorite","added":[5]}"#),
            v(r#"{"id":"hidden","added":[6]}"#),
            v(r#"{"id":"uc-3","name":"Deck","added":[],"filterSpec":{"nFormatVersion":2}}"#),
        );
        let c = parse(&text);
        assert_eq!(c.len(), 3);
        assert_eq!(
            c[0],
            SteamCollection {
                id: "uc-1".into(),
                name: "Co-op".into(),
                apps: vec![10, 30],
                dynamic: false
            }
        );
        assert!(c[1].dynamic && c[1].name == "Deck");
        assert_eq!(c[2].name, "Favorites (Steam)");
        assert!(parse("not json").is_empty());
    }
}
