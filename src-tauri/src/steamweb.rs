//! Steam Web API: game news (no key), and achievements and friends' activity
//! (your own Steam Web API key, see secrets.rs).

use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;

const UA: &str = "RequiemHub/0.1 (personal game library)";
/// Your Steam Web API key, if you saved one.
pub fn key() -> Option<String> {
    crate::secrets::get("steam")
}

fn get(url: &str, query: &[(&str, String)]) -> Result<Value, String> {
    let mut req = ureq::get(url)
        .header("User-Agent", UA)
        .config()
        .timeout_global(Some(std::time::Duration::from_secs(15)))
        .build();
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
            ("count", "15".into()),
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

static TITLES: Mutex<Option<HashMap<String, Option<u64>>>> = Mutex::new(None);

/// Letters and digits only, lower case: "S.T.A.L.K.E.R. 2" and "stalker 2" match.
pub(crate) fn plain(t: &str) -> String {
    t.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// The Steam app with exactly this name, if Steam sells it (so games from other
/// stores can show the same news). Asked once per title per session.
pub fn appid_for_title(title: &str) -> Option<u64> {
    let key = plain(title);
    if let Some(hit) = TITLES
        .lock()
        .ok()
        .and_then(|c| c.as_ref()?.get(&key).copied())
    {
        return hit;
    }
    let hit = search_title(title).ok().flatten();
    if let Ok(mut c) = TITLES.lock() {
        c.get_or_insert_with(Default::default).insert(key, hit);
    }
    hit
}

/// Ask Steam's store search for a game with exactly this name (Err = no answer).
pub fn search_title(title: &str) -> Result<Option<u64>, String> {
    let v = get(
        "https://store.steampowered.com/api/storesearch/",
        &[
            ("term", title.to_string()),
            ("l", "english".into()),
            ("cc", "US".into()),
        ],
    )?;
    Ok(match_title(&v, &plain(title)))
}

fn match_title(v: &Value, key: &str) -> Option<u64> {
    v.get("items")?
        .as_array()?
        .iter()
        // Only games: bundles ("sub") have their own ids, which aren't app ids.
        .filter(|i| {
            i.get("type")
                .and_then(Value::as_str)
                .is_none_or(|t| t == "app")
        })
        .find(|i| {
            i.get("name")
                .and_then(Value::as_str)
                .is_some_and(|n| plain(n) == key)
        })?
        .get("id")?
        .as_u64()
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
                .filter(|n| {
                    !n.title.is_empty() && latin_script(&n.title) && latin_script(&n.summary)
                })
                .take(8)
                .collect()
        })
        .unwrap_or_default()
}

/// Steam's news feed has every language a developer posts in (the Steam client hides the
/// ones not in your language). Keep posts written mostly in Latin letters, so a Russian or
/// Chinese announcement doesn't show up in English What's New.
fn latin_script(s: &str) -> bool {
    let (mut latin, mut other) = (0, 0);
    for c in s.chars().filter(|c| c.is_alphabetic()) {
        if c.is_ascii_alphabetic() || ('\u{C0}'..='\u{24F}').contains(&c) {
            latin += 1;
        } else {
            other += 1;
        }
    }
    other * 4 <= latin + other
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

/// (unlocked, total) achievements in one game from your profile alone (no names).
/// None when the game has no achievements.
/// (unlocked, total, unlocked at or after `since` unix seconds).
pub fn achievement_count(
    key: &str,
    steamid: u64,
    appid: u64,
    since: u64,
) -> Option<(u32, u32, u32)> {
    let mine = get(
        "https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/",
        &[
            ("key", key.into()),
            ("appid", appid.to_string()),
            ("steamid", steamid.to_string()),
        ],
    )
    .ok()?;
    count_achieved(&mine, since)
}

fn count_achieved(mine: &Value, since: u64) -> Option<(u32, u32, u32)> {
    let a = mine.pointer("/playerstats/achievements")?.as_array()?;
    let got: Vec<&Value> = a
        .iter()
        .filter(|x| x.get("achieved").and_then(Value::as_i64) == Some(1))
        .collect();
    let recent = got
        .iter()
        .filter(|x| x.get("unlocktime").and_then(Value::as_u64).unwrap_or(0) >= since)
        .count();
    (!a.is_empty()).then_some((got.len() as u32, a.len() as u32, recent as u32))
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
    /// SteamID64, to look up the games you both own.
    pub steamid: Option<String>,
}

/// One game you own on Steam, with its play time across all your PCs.
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct Owned {
    pub appid: u64,
    pub name: String,
    pub minutes: u64,
    pub last_played: u64,
}

pub fn parse_owned(v: &Value) -> Vec<Owned> {
    v.pointer("/response/games")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|g| {
                    Some(Owned {
                        appid: g.get("appid")?.as_u64()?,
                        name: g.get("name")?.as_str()?.to_string(),
                        minutes: g
                            .get("playtime_forever")
                            .and_then(Value::as_u64)
                            .unwrap_or(0),
                        last_played: g
                            .get("rtime_last_played")
                            .and_then(Value::as_u64)
                            .unwrap_or(0),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Every game on your Steam account (installed or not). Needs your game details to be public
/// or your own key.
pub fn owned_games(key: &str, steamid: u64) -> Result<Vec<Owned>, String> {
    let v = get(
        "https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/",
        &[
            ("key", key.into()),
            ("steamid", steamid.to_string()),
            ("include_appinfo", "1".into()),
            ("include_played_free_games", "1".into()),
        ],
    )?;
    Ok(parse_owned(&v))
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
                        steamid: s("steamid").filter(|id| id.bytes().all(|b| b.is_ascii_digit())),
                    }
                })
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_steam_twin_by_title() {
        let v = serde_json::json!({"items":[{"id":1,"name":"S.T.A.L.K.E.R. 2: Heart of Chornobyl Soundtrack"},{"id":1643320,"name":"S.T.A.L.K.E.R. 2: Heart of Chornobyl"}]});
        assert_eq!(
            match_title(&v, &plain("STALKER 2 Heart of Chornobyl")),
            Some(1643320)
        );
        assert_eq!(match_title(&v, &plain("Stalker")), None);
        let v = serde_json::json!({"items":[{"type":"sub","id":9,"name":"Fallout 4"},{"type":"app","id":377160,"name":"Fallout 4"}]});
        assert_eq!(match_title(&v, "fallout4"), Some(377160));
    }

    #[test]
    fn counts_achievements() {
        let v = serde_json::json!({"playerstats":{"achievements":[
            {"apiname":"a","achieved":1,"unlocktime":100},{"apiname":"b","achieved":0},{"apiname":"c","achieved":1,"unlocktime":900}]}});
        assert_eq!(count_achieved(&v, 500), Some((2, 3, 1)));
        assert_eq!(
            count_achieved(&serde_json::json!({"playerstats":{"error":"no stats"}}), 0),
            None
        );
    }

    #[test]
    fn reads_owned_games() {
        let v: Value = serde_json::from_str(
            r#"{"response":{"game_count":2,"games":[
                {"appid":294100,"name":"RimWorld","playtime_forever":61200,"rtime_last_played":1796428800},
                {"appid":10,"name":"Counter-Strike","playtime_forever":0}]}}"#,
        )
        .unwrap();
        let o = parse_owned(&v);
        assert_eq!(o.len(), 2);
        assert_eq!(o[0].minutes, 61200);
        assert_eq!(o[1].last_played, 0);
        assert!(parse_owned(&serde_json::json!({"response":{}})).is_empty());
    }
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
    fn news_skips_other_scripts() {
        let v = json!({"appnews":{"newsitems":[
            {"title":"Для Ready or Not вышло дополнение The Fifth Gate","contents":"Новое дополнение уже доступно"},
            {"title":"The Fifth Gate is out","contents":"Café update, new maps"},
            {"title":"《Ready or Not》新DLC","contents":"现已推出"}]}});
        let n = parse_news(&v);
        assert_eq!(n.len(), 1);
        assert_eq!(n[0].title, "The Fifth Gate is out");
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
}
