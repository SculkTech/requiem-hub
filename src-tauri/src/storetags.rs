//! Steam's own store tags ("Colony Sim", "Co-op") for the games in your Library.
//! Public store data, no key needed. A game from another store gets the tags of the
//! game with the same name on Steam. Each answer is kept 30 days.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;

const MONTH: u64 = 30 * 86_400;
/// How many tags each game gets.
const MOST: usize = 5;

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Cache {
    /// Steam app id -> (tags, when asked).
    apps: HashMap<u64, (Vec<String>, u64)>,
    /// Name (letters and digits) -> (Steam app id if Steam has it, when asked).
    titles: HashMap<String, (Option<u64>, u64)>,
}

/// A Library game to find tags for: the Steam id when we know it, else the name decides.
pub struct Wanted {
    pub game_id: String,
    pub app: Option<u64>,
    pub title: String,
}

/// "Fallout 4: Game of the Year Edition" -> "Fallout 4": stores name editions differently.
fn base_title(title: &str) -> Option<&str> {
    const EDITIONS: [&str; 12] = [
        "game of the year",
        "goty",
        "complete edition",
        "deluxe edition",
        "digital deluxe",
        "gold edition",
        "standard edition",
        "ultimate edition",
        "premium edition",
        "enhanced edition",
        "definitive edition",
        "special edition",
    ];
    let low = title.to_ascii_lowercase(); // same byte positions as `title`
    let at = EDITIONS.iter().filter_map(|e| low.find(e)).min()?;
    let base = title[..at].trim_end_matches(|c: char| !c.is_alphanumeric());
    (!base.is_empty()).then_some(base)
}

/// The Steam app for a name: exactly the same name first, then without its edition.
fn find_app(title: &str) -> Result<Option<u64>, String> {
    // One search at a time with a breath in between, so Steam doesn't turn us away.
    let ask = |t: &str| {
        std::thread::sleep(std::time::Duration::from_millis(300));
        crate::steamweb::search_title(t)
    };
    match (ask(title)?, base_title(title)) {
        (None, Some(base)) => ask(base),
        (hit, _) => Ok(hit),
    }
}

/// (app id, tags) for every store item in an answer.
fn parse(v: &Value, names: &HashMap<u64, String>) -> HashMap<u64, Vec<String>> {
    v.pointer("/response/store_items")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|it| {
            let id = it.get("appid").and_then(Value::as_u64)?;
            Some((id, crate::market::item_tags(it, names, MOST)))
        })
        .collect()
}

/// Games never asked about, or asked over a month ago.
fn due(cache: &Cache, ids: &[u64], now: u64) -> Vec<u64> {
    ids.iter()
        .copied()
        .filter(|i| {
            cache
                .apps
                .get(i)
                .is_none_or(|(_, at)| now.saturating_sub(*at) >= MONTH)
        })
        .collect()
}

/// Tags per Library game id. Offline, the saved ones still show.
pub fn tags(cache_path: &Path, games: &[Wanted], now: u64) -> HashMap<String, Vec<String>> {
    static ONE_AT_A_TIME: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _turn = ONE_AT_A_TIME.lock();
    let mut cache: Cache = std::fs::read_to_string(cache_path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    let mut changed = false;
    let mut online = true;
    let mut found: Vec<(&str, u64)> = Vec::new();
    for g in games {
        let app = g.app.or_else(|| {
            let key = crate::steamweb::plain(&g.title);
            let saved = cache.titles.get(&key).copied();
            let fresh = saved.is_some_and(|(_, at)| now.saturating_sub(at) < MONTH);
            if !fresh && online && !key.is_empty() {
                match find_app(&g.title) {
                    Ok(hit) => {
                        cache.titles.insert(key, (hit, now));
                        changed = true;
                        return hit;
                    }
                    Err(_) => online = false, // try the rest another time
                }
            }
            saved.and_then(|(hit, _)| hit)
        });
        if let Some(app) = app {
            found.push((&g.game_id, app));
        }
    }
    let mut ids: Vec<u64> = found.iter().map(|(_, a)| *a).collect();
    ids.sort_unstable();
    ids.dedup();
    let due = due(&cache, &ids, now);
    let names = if due.is_empty() {
        HashMap::new()
    } else {
        crate::market::tag_names()
    };
    if !names.is_empty() {
        for chunk in due.chunks(100) {
            let input = json!({
                "ids": chunk.iter().map(|a| json!({ "appid": a })).collect::<Vec<_>>(),
                "context": { "language": "english", "country_code": "US" },
                "data_request": { "include_tag_count": MOST },
            });
            let Ok(v) = crate::market::get_json(
                "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/",
                &[("input_json", input.to_string())],
            ) else {
                break; // offline or busy: try again next time
            };
            let mut got = parse(&v, &names);
            for id in chunk {
                // No answer for a game (taken off the store) keeps what we had.
                let tags = got
                    .remove(id)
                    .or_else(|| cache.apps.get(id).map(|(t, _)| t.clone()))
                    .unwrap_or_default();
                cache.apps.insert(*id, (tags, now));
                changed = true;
            }
        }
    }
    if changed {
        if let Ok(t) = serde_json::to_string(&cache) {
            let _ = std::fs::write(cache_path, t);
        }
    }
    found
        .iter()
        .filter_map(|(id, app)| {
            cache
                .apps
                .get(app)
                .map(|(t, _)| (id.to_string(), t.clone()))
        })
        .filter(|(_, t)| !t.is_empty())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_tags_and_refreshes_monthly() {
        let names: HashMap<u64, String> = (1..=9).map(|i| (i, format!("T{i}"))).collect();
        let v = json!({"response":{"store_items":[
            {"appid":294100,"tagids":[3,1,99,2,4,5,6]},
            {"appid":5,"tags":[{"tagid":7,"weight":9}]},
            {"appid":6}
        ]}});
        let got = parse(&v, &names);
        assert_eq!(got[&294100], ["T3", "T1", "T2", "T4", "T5"]);
        assert_eq!(got[&5], ["T7"]);
        assert!(got[&6].is_empty());

        let now = 10 * MONTH;
        let cache = Cache {
            apps: [(1, (vec!["A".into()], now - 5)), (2, (vec![], now - MONTH))].into(),
            ..Default::default()
        };
        assert_eq!(due(&cache, &[1, 2, 3], now), [2, 3]);
    }

    #[test]
    fn saved_tags_need_no_network() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("t.json");
        std::fs::write(&f, r#"{"apps":{"1":[["Co-op"],100],"2":[[],100]},"titles":{"hades":[1,100],"nothere":[null,100]}}"#).unwrap();
        let g = |id: &str, app, title: &str| Wanted {
            game_id: id.into(),
            app,
            title: title.into(),
        };
        let t = tags(
            &f,
            &[
                g("steam:1", Some(1), "x"),
                g("steam:2", Some(2), "y"),
                g("gog:9", None, "HADES"),
                g("epic:n", None, "Not Here"),
            ],
            200,
        );
        assert_eq!(t.len(), 2);
        assert_eq!(t["steam:1"], ["Co-op"]);
        assert_eq!(t["gog:9"], ["Co-op"]);
    }

    #[test]
    fn drops_editions() {
        assert_eq!(
            base_title("Fallout 4: Game of the Year Edition"),
            Some("Fallout 4")
        );
        assert_eq!(base_title("Control Ultimate Edition"), Some("Control"));
        assert_eq!(base_title("GOTY"), None);
        assert_eq!(base_title("Hades"), None);
    }
}
