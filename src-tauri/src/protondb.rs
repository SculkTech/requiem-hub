//! ProtonDB ratings ("how well does this run on Linux"), from ProtonDB's public
//! summary files. Each answer is kept for 7 days so the hub asks rarely.

use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;

const WEEK: u64 = 7 * 86_400;

/// Tier from a summary: platinum, gold, silver, bronze, borked or native.
pub fn parse_tier(v: &Value) -> Option<String> {
    let t = v.get("tier").and_then(Value::as_str)?;
    matches!(
        t,
        "platinum" | "gold" | "silver" | "bronze" | "borked" | "native"
    )
    .then(|| t.to_string())
}

fn fetch(appid: u64) -> Option<String> {
    let url = format!("https://www.protondb.com/api/v1/reports/summaries/{appid}.json");
    let v: Value = ureq::get(&url)
        .header("User-Agent", "RequiemHub")
        .config()
        .timeout_global(Some(std::time::Duration::from_secs(10)))
        .build()
        .call()
        .ok()?
        .body_mut()
        .read_json()
        .ok()?;
    parse_tier(&v)
}

/// Tiers for these Steam app ids (an empty string = no rating yet).
pub fn tiers(cache_path: &Path, ids: &[u64], now: u64) -> HashMap<String, String> {
    type Cache = HashMap<u64, (String, u64)>;
    let mut cache: Cache = std::fs::read_to_string(cache_path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    let mut changed = false;
    let mut out = HashMap::new();
    for &id in ids {
        let tier = match cache
            .get(&id)
            .filter(|(_, at)| now.saturating_sub(*at) < WEEK)
        {
            Some((t, _)) => t.clone(),
            None => {
                let t = fetch(id).unwrap_or_default();
                cache.insert(id, (t.clone(), now));
                changed = true;
                t
            }
        };
        out.insert(id.to_string(), tier);
    }
    if changed {
        if let Ok(text) = serde_json::to_string(&cache) {
            let _ = std::fs::write(cache_path, text);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_tier() {
        let v = serde_json::json!({"tier":"gold","trendingTier":"platinum","total":12});
        assert_eq!(super::parse_tier(&v).as_deref(), Some("gold"));
        assert_eq!(super::parse_tier(&serde_json::json!({"tier":"<b>"})), None);
    }
}
