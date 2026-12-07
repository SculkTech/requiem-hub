//! "How long to beat" times from IGDB (Twitch's game database), which has an
//! official API. HowLongToBeat itself has no API and forbids scraping.
//! Needs your own free Twitch app (client id + secret). Cached 30 days per title.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

const MONTH: u64 = 30 * 86_400;

#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TimeToBeat {
    /// Seconds: story only, story plus extras, everything.
    pub hastily: u64,
    pub normally: u64,
    pub completely: u64,
    /// How many players' times these come from.
    pub count: u64,
}

static TOKEN: Mutex<Option<(String, u64)>> = Mutex::new(None);

fn token(id: &str, secret: &str, now: u64) -> Result<String, String> {
    if let Some((t, until)) = TOKEN.lock().ok().and_then(|t| t.clone()) {
        if until > now + 60 {
            return Ok(t);
        }
    }
    let v: Value = ureq::post("https://id.twitch.tv/oauth2/token")
        .query("client_id", id)
        .query("client_secret", secret)
        .query("grant_type", "client_credentials")
        .send_empty()
        .map_err(|_| "Twitch didn't accept the IGDB client id and secret.".to_string())?
        .body_mut()
        .read_json()
        .map_err(|e| e.to_string())?;
    let t = v
        .get("access_token")
        .and_then(Value::as_str)
        .ok_or("No token from Twitch")?
        .to_string();
    let life = v.get("expires_in").and_then(Value::as_u64).unwrap_or(3600);
    if let Ok(mut g) = TOKEN.lock() {
        *g = Some((t.clone(), now + life));
    }
    Ok(t)
}

fn query(id: &str, tok: &str, endpoint: &str, body: String) -> Result<Value, String> {
    ureq::post(&format!("https://api.igdb.com/v4/{endpoint}"))
        .header("Client-ID", id)
        .header("Authorization", &format!("Bearer {tok}"))
        .send(body)
        .map_err(|e| format!("Couldn't reach IGDB ({e})"))?
        .body_mut()
        .read_json()
        .map_err(|e| e.to_string())
}

/// The IGDB game whose name matches (letters and digits only), else the top hit.
fn pick_game(v: &Value, title: &str) -> Option<u64> {
    let list = v.as_array()?;
    let key = crate::steamweb::plain(title);
    list.iter()
        .find(|g| {
            g.get("name")
                .and_then(Value::as_str)
                .is_some_and(|n| crate::steamweb::plain(n) == key)
        })
        .or(list.first())?
        .get("id")?
        .as_u64()
}

fn parse_times(v: &Value) -> Option<TimeToBeat> {
    let t = v.as_array()?.first()?;
    let n = |k: &str| t.get(k).and_then(Value::as_u64).unwrap_or(0);
    Some(TimeToBeat {
        hastily: n("hastily"),
        normally: n("normally"),
        completely: n("completely"),
        count: n("count"),
    })
}

/// Times for this game ("None" = IGDB has none). `cred` is "client id:secret".
pub fn lookup(
    cred: &str,
    cache_path: &Path,
    title: &str,
    now: u64,
) -> Result<Option<TimeToBeat>, String> {
    type Cache = HashMap<String, (Option<TimeToBeat>, u64)>;
    let mut cache: Cache = std::fs::read_to_string(cache_path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    let key = crate::steamweb::plain(title);
    if let Some((t, _)) = cache
        .get(&key)
        .filter(|(_, at)| now.saturating_sub(*at) < MONTH)
    {
        return Ok(t.clone());
    }
    let (id, secret) = cred.split_once(':').ok_or("No IGDB key")?;
    let tok = token(id, secret, now)?;
    let safe = title.replace(['"', '\\'], "");
    let games = query(
        id,
        &tok,
        "games",
        format!("search \"{safe}\"; fields id,name; limit 10;"),
    )?;
    let found = match pick_game(&games, title) {
        Some(g) => parse_times(&query(
            id,
            &tok,
            "game_time_to_beats",
            format!("fields hastily,normally,completely,count; where game_id = {g};"),
        )?),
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
    fn picks_and_parses() {
        let g = serde_json::json!([{"id":1,"name":"Hades II"},{"id":2,"name":"Hades"}]);
        assert_eq!(pick_game(&g, "HADES"), Some(2));
        assert_eq!(pick_game(&g, "Hadez"), Some(1));
        let t = serde_json::json!([{"game_id":2,"hastily":72000,"normally":108000,"completely":324000,"count":40}]);
        assert_eq!(parse_times(&t).unwrap().normally, 108000);
        assert!(parse_times(&serde_json::json!([])).is_none());
    }
}
