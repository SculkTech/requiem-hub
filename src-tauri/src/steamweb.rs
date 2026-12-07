//! Steam Web API: game news (no key), and achievements and friends' activity
//! (your own Steam Web API key, kept in the system's password store, never in
//! config.toml or the repo).

use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;

const UA: &str = "RequiemHub/0.1 (personal game library)";
const KEY_SERVICE: &str = "Requiem Hub";
const KEY_USER: &str = "steam-web-api-key";

// ---------- the API key (password store) ----------

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEY_SERVICE, KEY_USER)
        .map_err(|e| format!("Password store unavailable ({e})"))
}

/// Your Steam Web API key, if you saved one.
pub fn key() -> Option<String> {
    entry().ok()?.get_password().ok().filter(|k| valid_key(k))
}

/// Steam Web API keys are 32 hex characters.
pub fn valid_key(k: &str) -> bool {
    k.len() == 32 && k.chars().all(|c| c.is_ascii_hexdigit())
}

/// Save (or, with an empty string, forget) the key.
pub fn set_key(k: &str) -> Result<(), String> {
    let k = k.trim();
    let e = entry()?;
    if k.is_empty() {
        return match e.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(err) => Err(err.to_string()),
        };
    }
    if !valid_key(k) {
        return Err("That doesn't look like a Steam Web API key (32 letters and numbers).".into());
    }
    e.set_password(k).map_err(|e| e.to_string())
}

fn get(url: &str, query: &[(&str, String)]) -> Result<Value, String> {
    let mut req = ureq::get(url).header("User-Agent", UA);
    for (k, v) in query {
        req = req.query(*k, v);
    }
    let mut resp = req.call().map_err(|e| match e {
        ureq::Error::StatusCode(401 | 403) => {
            "Steam refused: check your API key, and that your profile's game details aren't private.".to_string()
        }
        ureq::Error::StatusCode(400) => "Steam has no data for this.".to_string(),
        e => format!("Couldn't reach Steam ({e})"),
    })?;
    resp.body_mut()
        .read_json::<Value>()
        .map_err(|e| e.to_string())
}

fn https(u: &str) -> Option<String> {
    u.starts_with("https://").then(|| u.to_string())
}

// ---------- news ----------

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NewsItem {
    pub title: String,
    pub url: Option<String>,
    /// Unix seconds.
    pub date: i64,
    pub feed: String,
    pub summary: String,
}

static NEWS: Mutex<Option<HashMap<u64, Vec<NewsItem>>>> = Mutex::new(None);

/// Latest news posts (patch notes, announcements) for a Steam game. Public, no key.
pub fn news(appid: u64) -> Result<Vec<NewsItem>, String> {
    if let Some(n) = NEWS
        .lock()
        .ok()
        .and_then(|c| c.as_ref()?.get(&appid).cloned())
    {
        return Ok(n);
    }
    let v = get(
        "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/",
        &[
            ("appid", appid.to_string()),
            ("count", "8".into()),
            ("maxlength", "300".into()),
            ("format", "json".into()),
        ],
    )?;
    let items = parse_news(&v);
    if let Ok(mut c) = NEWS.lock() {
        c.get_or_insert_with(Default::default)
            .insert(appid, items.clone());
    }
    Ok(items)
}

fn parse_news(v: &Value) -> Vec<NewsItem> {
    v.pointer("/appnews/newsitems")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|n| {
                    let s = |k: &str| n.get(k).and_then(Value::as_str).unwrap_or("").to_string();
                    NewsItem {
                        title: s("title"),
                        url: https(&s("url")),
                        date: n.get("date").and_then(Value::as_i64).unwrap_or(0),
                        feed: s("feedlabel"),
                        summary: clean(&s("contents")),
                    }
                })
                .filter(|n| !n.title.is_empty())
                .collect()
        })
        .unwrap_or_default()
}

/// Plain text from a news post (it mixes HTML, BBCode and Steam image placeholders).
fn clean(s: &str) -> String {
    let mut out = String::new();
    let mut depth = None::<char>;
    for c in s.chars() {
        match (depth, c) {
            (None, '<') => depth = Some('>'),
            (None, '[') => depth = Some(']'),
            (Some(end), c) if c == end => depth = None,
            (None, c) => out.push(c),
            _ => {}
        }
    }
    let out = out
        .split_whitespace()
        .filter(|w| !w.starts_with("{STEAM_CLAN_IMAGE}") && !w.starts_with("http"))
        .collect::<Vec<_>>()
        .join(" ");
    out.replace("&quot;", "\"")
        .replace("&amp;", "&")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

// ---------- achievements ----------

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Achievement {
    pub name: String,
    pub description: String,
    pub icon: Option<String>,
    pub unlocked: bool,
    /// Unix seconds, 0 if locked.
    pub unlocked_at: i64,
}

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Achievements {
    pub total: usize,
    pub unlocked: usize,
    pub items: Vec<Achievement>,
}

/// Your achievements in one game: names and icons from the game's schema, unlocks from your profile.
pub fn achievements(key: &str, steamid: u64, appid: u64) -> Result<Achievements, String> {
    let schema = get(
        "https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/",
        &[
            ("key", key.into()),
            ("appid", appid.to_string()),
            ("l", "english".into()),
        ],
    )?;
    let mine = get(
        "https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/",
        &[
            ("key", key.into()),
            ("appid", appid.to_string()),
            ("steamid", steamid.to_string()),
        ],
    )?;
    Ok(parse_achievements(&schema, &mine))
}

fn parse_achievements(schema: &Value, mine: &Value) -> Achievements {
    let got: HashMap<&str, i64> = mine
        .pointer("/playerstats/achievements")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter(|x| x.get("achieved").and_then(Value::as_i64) == Some(1))
                .filter_map(|x| {
                    Some((
                        x.get("apiname")?.as_str()?,
                        x.get("unlocktime").and_then(Value::as_i64).unwrap_or(0),
                    ))
                })
                .collect()
        })
        .unwrap_or_default();
    let mut items: Vec<Achievement> = schema
        .pointer("/game/availableGameStats/achievements")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|x| {
                    let api = x.get("name")?.as_str()?;
                    let s = |k: &str| x.get(k).and_then(Value::as_str).unwrap_or("").to_string();
                    let when = got.get(api).copied();
                    let hidden = x.get("hidden").and_then(Value::as_i64) == Some(1);
                    Some(Achievement {
                        name: s("displayName"),
                        description: if hidden && when.is_none() {
                            "Hidden achievement".into()
                        } else {
                            s("description")
                        },
                        icon: https(&s(if when.is_some() { "icon" } else { "icongray" })),
                        unlocked: when.is_some(),
                        unlocked_at: when.unwrap_or(0),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    // Newest unlocks first, then the locked ones.
    items.sort_by(|a, b| {
        b.unlocked
            .cmp(&a.unlocked)
            .then(b.unlocked_at.cmp(&a.unlocked_at))
    });
    Achievements {
        total: items.len(),
        unlocked: items.iter().filter(|a| a.unlocked).count(),
        items,
    }
}

// ---------- friends ----------

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Friend {
    pub name: String,
    pub avatar: Option<String>,
    /// What they're playing right now.
    pub game: Option<String>,
    pub game_id: Option<String>,
    /// online, away, busy, snooze, offline...
    pub status: String,
    pub profile: Option<String>,
}

/// Your Steam friends who are online, players first.
pub fn friends(key: &str, steamid: u64) -> Result<Vec<Friend>, String> {
    let list = get(
        "https://api.steampowered.com/ISteamUser/GetFriendList/v1/",
        &[
            ("key", key.into()),
            ("steamid", steamid.to_string()),
            ("relationship", "friend".into()),
        ],
    )?;
    let ids: Vec<String> = list
        .pointer("/friendslist/friends")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|f| f.get("steamid")?.as_str().map(String::from))
                .collect()
        })
        .unwrap_or_default();
    let mut out = Vec::new();
    for chunk in ids.chunks(100) {
        let v = get(
            "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/",
            &[("key", key.into()), ("steamids", chunk.join(","))],
        )?;
        out.extend(parse_summaries(&v));
    }
    out.retain(|f| f.status != "offline");
    out.sort_by(|a, b| {
        b.game
            .is_some()
            .cmp(&a.game.is_some())
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(out)
}

fn parse_summaries(v: &Value) -> Vec<Friend> {
    v.pointer("/response/players")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|p| {
                    let s = |k: &str| p.get(k).and_then(Value::as_str).map(String::from);
                    let status = match p.get("personastate").and_then(Value::as_i64).unwrap_or(0) {
                        1 => "online",
                        2 => "busy",
                        3 => "away",
                        4 => "snooze",
                        5 | 6 => "online",
                        _ => "offline",
                    };
                    Friend {
                        name: s("personaname").unwrap_or_default(),
                        avatar: s("avatarmedium").and_then(|u| https(&u)),
                        game: s("gameextrainfo"),
                        game_id: s("gameid"),
                        status: status.into(),
                        profile: s("profileurl").and_then(|u| https(&u)),
                    }
                })
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn news_is_cleaned() {
        let v = json!({"appnews":{"newsitems":[{"title":"Patch 1.2","url":"https://steamstore-api.example/x","date":5,"feedlabel":"Community Announcements",
            "contents":"[b]Fixes[/b] {STEAM_CLAN_IMAGE}/a.png <br>Crash &amp; lag https://x.y fixed"},{"title":"","url":"http://bad"}]}});
        let n = parse_news(&v);
        assert_eq!(n.len(), 1);
        assert_eq!(n[0].summary, "Fixes Crash & lag fixed");
        assert_eq!(n[0].date, 5);
    }

    #[test]
    fn achievements_merge_schema_and_unlocks() {
        let schema = json!({"game":{"availableGameStats":{"achievements":[
            {"name":"A","displayName":"First","description":"d1","icon":"https://i/a.jpg","icongray":"https://i/ag.jpg"},
            {"name":"B","displayName":"Secret","description":"spoiler","hidden":1,"icon":"https://i/b.jpg","icongray":"https://i/bg.jpg"},
            {"name":"C","displayName":"Third","description":"d3","icon":"https://i/c.jpg","icongray":"https://i/cg.jpg"}]}}});
        let mine = json!({"playerstats":{"achievements":[{"apiname":"A","achieved":1,"unlocktime":10},{"apiname":"C","achieved":1,"unlocktime":20},{"apiname":"B","achieved":0}]}});
        let a = parse_achievements(&schema, &mine);
        assert_eq!((a.total, a.unlocked), (3, 2));
        assert_eq!(a.items[0].name, "Third");
        assert_eq!(a.items[2].description, "Hidden achievement");
        assert_eq!(a.items[2].icon.as_deref(), Some("https://i/bg.jpg"));
    }

    #[test]
    fn friends_parse() {
        let v = json!({"response":{"players":[{"personaname":"Bo","personastate":1,"gameextrainfo":"RimWorld","gameid":"294100","avatarmedium":"https://a/b.jpg"},
            {"personaname":"Al","personastate":0}]}});
        let f = parse_summaries(&v);
        assert_eq!(f[0].game.as_deref(), Some("RimWorld"));
        assert_eq!(f[1].status, "offline");
    }

    #[test]
    fn key_shape() {
        assert!(valid_key("0123456789ABCDEF0123456789abcdef"));
        assert!(!valid_key("short"));
    }
}
