//! PCGamingWiki: review scores plus links to a game's fixes and save locations,
//! from the wiki's public API. One game at a time, when you open its details, and
//! each answer is kept 30 days (the wiki asks apps to go easy on it).

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;
use std::time::Duration;

const SITE: &str = "https://www.pcgamingwiki.com";
const MONTH: u64 = 30 * 86_400;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Wiki {
    pub url: String,
    /// (site, score out of 100)
    pub scores: Vec<(String, u32)>,
    /// (label, link) for the useful parts this page really has.
    pub links: Vec<(String, String)>,
}

/// Headings worth a button, and what the button says.
const PARTS: [(&str, &str); 3] = [
    ("Essential improvements", "Recommended fixes"),
    ("Issues fixed", "Known problems"),
    ("Save game data location", "Save location"),
];

fn page_url(title: &str) -> String {
    // Page names may hold slashes and colons as they are.
    let t = crate::heroic::url_part(&title.replace(' ', "_"));
    format!("{SITE}/wiki/{}", t.replace("%2F", "/").replace("%3A", ":"))
}

fn parse_page(title: &str, text: &str) -> Wiki {
    let url = page_url(title);
    // {{Infobox game/row/reception|Metacritic|rimworld|87}}
    let scores = text
        .split("{{")
        .filter_map(|t| {
            let mut p = t.split("}}").next()?.split('|').map(str::trim);
            if !p
                .next()?
                .to_ascii_lowercase()
                .ends_with("game/row/reception")
            {
                return None;
            }
            let site = p.next()?.to_string();
            let score = p.nth(1)?.parse().ok().filter(|s| (1..=100).contains(s))?;
            Some((site, score))
        })
        .take(4)
        .collect();
    let has = |h: &str| {
        text.lines().any(|l| {
            let l = l.trim();
            l.starts_with("==") && l.trim_matches('=').trim().eq_ignore_ascii_case(h)
        })
    };
    let links = PARTS
        .iter()
        .filter(|(h, _)| has(h))
        .map(|(h, label)| (label.to_string(), format!("{url}#{}", h.replace(' ', "_"))))
        .collect();
    Wiki { url, scores, links }
}

fn api(query: &[(&str, &str)]) -> Result<Value, String> {
    let mut r = ureq::get(&format!("{SITE}/w/api.php"))
        .header("User-Agent", "RequiemHub")
        .query("format", "json");
    for (k, v) in query {
        r = r.query(k, v);
    }
    r.config()
        .timeout_global(Some(Duration::from_secs(15)))
        .build()
        .call()
        .map_err(|e| format!("Couldn't reach PCGamingWiki ({e})"))?
        .body_mut()
        .read_json()
        .map_err(|e| e.to_string())
}

/// "/wiki/Deep_Rock_Galactic" -> "Deep Rock Galactic".
fn title_from_location(loc: &str) -> Option<String> {
    let t = loc.split("/wiki/").nth(1)?.split(['?', '#']).next()?;
    let mut out = Vec::new();
    let b = t.as_bytes();
    let mut i = 0;
    while i < b.len() {
        let hex = (b[i] == b'%')
            .then(|| t.get(i + 1..i + 3))
            .flatten()
            .and_then(|h| u8::from_str_radix(h, 16).ok());
        out.push(hex.unwrap_or(if b[i] == b'_' { b' ' } else { b[i] }));
        i += if hex.is_some() { 3 } else { 1 };
    }
    String::from_utf8(out).ok().filter(|t| !t.is_empty())
}

/// The wiki's own "which page has this store id" redirect.
fn by_store_id(path: &str) -> Option<String> {
    let r = ureq::get(&format!("{SITE}/api/{path}"))
        .header("User-Agent", "RequiemHub")
        .config()
        .timeout_global(Some(Duration::from_secs(15)))
        .max_redirects(0)
        .max_redirects_will_error(false)
        .build()
        .call()
        .ok()?;
    title_from_location(r.headers().get("location")?.to_str().ok()?)
}

/// Only a page with the same name counts, so a wrong game's scores never show.
fn pick_title(v: &Value, title: &str) -> Option<String> {
    let key = crate::steamweb::plain(title);
    v.pointer("/query/search")?
        .as_array()?
        .iter()
        .filter_map(|r| r.get("title")?.as_str())
        .find(|t| crate::steamweb::plain(t) == key)
        .map(String::from)
}

/// The wiki's facts for a game (None = no page). `store` is the wiki's lookup for a
/// Steam or GOG id, e.g. "appid.php?appid=294100".
pub fn lookup(
    cache_path: &Path,
    title: &str,
    store: Option<&str>,
    now: u64,
) -> Result<Option<Wiki>, String> {
    type Cache = HashMap<String, (Option<Wiki>, u64)>;
    let mut cache: Cache = std::fs::read_to_string(cache_path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    let key = store.map_or_else(|| crate::steamweb::plain(title), String::from);
    if let Some((w, _)) = cache
        .get(&key)
        .filter(|(_, at)| now.saturating_sub(*at) < MONTH)
    {
        return Ok(w.clone());
    }
    let page = match store.and_then(by_store_id) {
        Some(p) => Some(p),
        None => pick_title(
            &api(&[("action", "query"), ("list", "search"), ("srsearch", title)])?,
            title,
        ),
    };
    let found = match page {
        Some(p) => {
            let v = api(&[
                ("action", "parse"),
                ("page", &p),
                ("redirects", "true"),
                ("prop", "wikitext"),
            ])?;
            v.pointer("/parse/wikitext/*")
                .and_then(Value::as_str)
                .map(|text| {
                    let name = v
                        .pointer("/parse/title")
                        .and_then(Value::as_str)
                        .unwrap_or(&p);
                    parse_page(name, text)
                })
        }
        None => None,
    };
    cache.insert(key, (found.clone(), now));
    if let Ok(t) = serde_json::to_string(&cache) {
        let _ = std::fs::write(cache_path, t);
    }
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_scores_and_sections() {
        let text = "{{Infobox game\n|reception    = \n{{Infobox game/row/reception|Metacritic|rimworld|87}}\n{{Infobox game/row/reception|OpenCritic|link|}}\n{{Infobox game/row/reception|IGDB|rimworld|89}}\n}}\n==Essential improvements==\n==Game data==\n===Save game data location===\n";
        let w = parse_page("RimWorld: Test", text);
        assert_eq!(w.url, "https://www.pcgamingwiki.com/wiki/RimWorld:_Test");
        assert_eq!(w.scores, [("Metacritic".into(), 87), ("IGDB".into(), 89)]);
        assert_eq!(w.links.len(), 2);
        assert!(w.links[1].1.ends_with("#Save_game_data_location"));
    }

    #[test]
    fn finds_the_page() {
        assert_eq!(
            title_from_location("https://www.pcgamingwiki.com/wiki/Baldur%27s_Gate_3?x=1")
                .as_deref(),
            Some("Baldur's Gate 3")
        );
        assert_eq!(title_from_location("/w/index.php"), None);
        let v =
            serde_json::json!({"query": {"search": [{"title": "Hades II"}, {"title": "Hades"}]}});
        assert_eq!(pick_title(&v, "HADES").as_deref(), Some("Hades"));
        assert_eq!(pick_title(&v, "Hade"), None);
    }
}
