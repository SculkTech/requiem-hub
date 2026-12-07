//! "Will it run on Linux?" facts for Steam games: Steam's own Linux build and
//! Steam Deck rating, plus anti-cheat status from AreWeAntiCheatYet (its public
//! games list on GitHub). ProtonDB tiers come from protondb.rs. Cached a week.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;

const WEEK: u64 = 7 * 86_400;
const AWACY: &str =
    "https://raw.githubusercontent.com/AreWeAntiCheatYet/AreWeAntiCheatYet/HEAD/games.json";

#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Ready {
    /// Steam has a native Linux build.
    pub native: bool,
    /// Steam Deck: 0 unknown, 1 unsupported, 2 playable, 3 verified.
    pub deck: u8,
    /// AreWeAntiCheatYet: "Supported", "Running", "Planned", "Broken" or "Denied" (empty = no anti-cheat listed).
    pub anticheat: String,
}

#[derive(Serialize, Deserialize, Default)]
struct Cache {
    at: u64,
    games: HashMap<u64, Ready>,
}

/// Steam's platform facts from IStoreBrowseService/GetItems.
pub fn parse_platforms(v: &Value) -> Vec<(u64, bool, u8)> {
    v.pointer("/response/store_items")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|it| {
            let p = it.get("platforms")?;
            Some((
                it.get("appid")?.as_u64()?,
                p.get("steamos_linux")
                    .and_then(Value::as_bool)
                    .unwrap_or(false),
                p.get("steam_deck_compat_category")
                    .and_then(Value::as_u64)
                    .unwrap_or(0) as u8,
            ))
        })
        .collect()
}

/// AreWeAntiCheatYet's list: Steam app id -> status.
pub fn parse_anticheat(v: &Value) -> HashMap<u64, String> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|g| {
            let id = g.pointer("/storeIds/steam")?.as_str()?.parse().ok()?;
            Some((id, g.get("status")?.as_str()?.to_string()))
        })
        .collect()
}

pub fn check(cache_path: &Path, ids: &[u64], now: u64) -> HashMap<String, Ready> {
    let mut cache: Cache = std::fs::read_to_string(cache_path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .filter(|c: &Cache| now.saturating_sub(c.at) < WEEK)
        .unwrap_or_default();
    let missing: Vec<u64> = ids
        .iter()
        .copied()
        .filter(|i| !cache.games.contains_key(i))
        .collect();
    if !missing.is_empty() {
        let ac = ureq::get(AWACY)
            .call()
            .ok()
            .and_then(|mut r| {
                r.body_mut()
                    .with_config()
                    .limit(8 << 20)
                    .read_json::<Value>()
                    .ok()
            })
            .map(|v| parse_anticheat(&v))
            .unwrap_or_default();
        for chunk in missing.chunks(100) {
            let input = json!({
                "ids": chunk.iter().map(|a| json!({ "appid": a })).collect::<Vec<_>>(),
                "context": { "language": "english", "country_code": "US" },
                "data_request": { "include_platforms": true },
            });
            let Ok(v) = crate::market::get_json(
                "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/",
                &[("input_json", input.to_string())],
            ) else {
                continue;
            };
            for (id, native, deck) in parse_platforms(&v) {
                let anticheat = ac.get(&id).cloned().unwrap_or_default();
                cache.games.insert(
                    id,
                    Ready {
                        native,
                        deck,
                        anticheat,
                    },
                );
            }
        }
        if cache.at == 0 {
            cache.at = now;
        }
        if let Ok(t) = serde_json::to_string(&cache) {
            let _ = std::fs::write(cache_path, t);
        }
    }
    ids.iter()
        .filter_map(|i| cache.games.get(i).map(|r| (i.to_string(), r.clone())))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_both_sources() {
        let v = json!({"response":{"store_items":[{"appid":294100,"platforms":{"windows":true,"steamos_linux":true,"steam_deck_compat_category":3}},{"appid":5}]}});
        assert_eq!(parse_platforms(&v), vec![(294100, true, 3)]);
        let a = json!([{"name":"X","status":"Denied","storeIds":{"steam":"1172470"}},{"name":"Y","status":"Running","storeIds":{}}]);
        let m = parse_anticheat(&a);
        assert_eq!(m.len(), 1);
        assert_eq!(m[&1172470], "Denied");
    }
}
