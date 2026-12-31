//! Steam Web API: news, achievements, friends' activity, and the API key.

use super::blocking_as;
use crate::*;

fn my_steamid(hub: &Hub) -> CmdResult<u64> {
    let account = hub
        .steam_account
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .clone()
        .unwrap_or_default();
    market::steamid64(&account)
        .ok_or_else(|| err("NOT_FOUND", "No Steam account found on this PC yet."))
}

fn api_key() -> CmdResult<String> {
    steamweb::key().ok_or_else(|| {
        err(
            "NO_KEY",
            "Add your Steam Web API key in Settings → Library first.",
        )
    })
}

fn app_id(id: &str) -> CmdResult<u64> {
    id.parse().map_err(|_| err("NOT_FOUND", "Not a Steam game"))
}

/// News for any game: Steam games directly, others through the Steam game with the same name.
#[tauri::command]
pub(crate) async fn game_news(
    app: AppHandle,
    game_id: String,
) -> CmdResult<Vec<steamweb::NewsItem>> {
    let g = app
        .state::<Hub>()
        .games
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .iter()
        .find(|g| g.id == game_id)
        .map(|g| (g.source, g.native_id.clone(), g.title.clone()))
        .ok_or_else(|| err("NOT_FOUND", "Game not found"))?;
    blocking_as("NETWORK", move || {
        let id = match g {
            (crate::models::SourceKind::Steam, n, _) => n.parse().ok(),
            (_, _, title) => steamweb::appid_for_title(&title),
        };
        id.map_or(Ok(Vec::new()), steamweb::news)
    })
    .await
}

/// How long the game takes to beat (IGDB, with your own Twitch app key).
#[tauri::command]
pub(crate) async fn time_to_beat(
    app: AppHandle,
    game_id: String,
) -> CmdResult<Option<crate::timetobeat::TimeToBeat>> {
    let title = find_any_game(&app.state::<Hub>(), &game_id)?.title;
    let cred = secrets::get("igdb")
        .ok_or_else(|| err("NO_KEY", "Add your IGDB key in Settings → Library first."))?;
    let cache = app.state::<Hub>().app_data.join("time_to_beat.json");
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    blocking_as("NETWORK", move || {
        crate::timetobeat::lookup(&cred, &cache, &title, now)
    })
    .await
}

/// Review scores and useful links from the game's PCGamingWiki page.
#[tauri::command]
pub(crate) async fn game_wiki(
    app: AppHandle,
    game_id: String,
) -> CmdResult<Option<crate::pcgamingwiki::Wiki>> {
    use crate::models::SourceKind::*;
    let hub = app.state::<Hub>();
    let g = find_any_game(&hub, &game_id)?;
    let cache = hub.app_data.join("pcgamingwiki.json");
    let number = !g.native_id.is_empty() && g.native_id.chars().all(|c| c.is_ascii_digit());
    let store = match g.source {
        Steam | R2modman if number => Some(format!("appid.php?appid={}", g.native_id)),
        Gog if number => Some(format!("gog.php?page={}", g.native_id)),
        Heroic if number && g.id.starts_with("heroic:gog:") => {
            Some(format!("gog.php?page={}", g.native_id))
        }
        _ => None,
    };
    let now = super::hubdata::now();
    blocking_as("NETWORK", move || {
        crate::pcgamingwiki::lookup(&cache, &g.title, store.as_deref(), now)
    })
    .await
}

/// Your achievements in a Steam game (needs your API key).
#[tauri::command]
pub(crate) async fn steam_achievements(
    app: AppHandle,
    app_id: String,
) -> CmdResult<steamweb::Achievements> {
    let id = self::app_id(&app_id)?;
    let me = my_steamid(&app.state::<Hub>())?;
    let key = api_key()?;
    blocking_as("NETWORK", move || steamweb::achievements(&key, me, id)).await
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AchievementTotals {
    pub unlocked: u32,
    pub total: u32,
    /// Games that have achievements.
    pub games: u32,
    /// Games with every achievement unlocked.
    pub perfect: u32,
    /// Steam app id -> [unlocked, total], for games that have achievements.
    pub by_app: std::collections::HashMap<String, [u32; 2]>,
    /// Unlocked since `since` (the Year in review).
    pub since_count: u32,
}

/// Achievements across the Steam games you've played. Each game's count is kept for
/// 12 hours in app data, so the Stats page only asks Steam about what changed.
#[tauri::command]
pub(crate) async fn steam_achievement_totals(
    app: AppHandle,
    app_ids: Vec<String>,
    since: Option<u64>,
) -> CmdResult<AchievementTotals> {
    let since = since.unwrap_or(0);
    let me = my_steamid(&app.state::<Hub>())?;
    let key = api_key()?;
    let ids: Vec<u64> = app_ids
        .iter()
        .filter_map(|a| self::app_id(a).ok())
        .take(2000)
        .collect();
    let cache_path = app.state::<Hub>().app_data.join("achievement_counts.json");
    blocking_as("NETWORK", move || {
        // app id -> (unlocked, total, checked at, unlocked since, since)
        type Cache = std::collections::HashMap<u64, (u32, u32, u64, u32, u64)>;
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let mut cache: Cache = std::fs::read_to_string(&cache_path)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        let mut t = AchievementTotals::default();
        for id in ids {
            let fresh = cache
                .get(&id)
                .filter(|c| now.saturating_sub(c.2) < 12 * 3600 && c.4 == since)
                .copied();
            let (got, all, _, recent, _) = fresh.unwrap_or_else(|| {
                let (g, a, r) =
                    steamweb::achievement_count(&key, me, id, since).unwrap_or((0, 0, 0));
                let c = (g, a, now, r, since);
                cache.insert(id, c);
                c
            });
            t.since_count += recent;
            if all > 0 {
                t.by_app.insert(id.to_string(), [got, all]);
                t.unlocked += got;
                t.total += all;
                t.games += 1;
                if got == all {
                    t.perfect += 1;
                }
            }
        }
        if let Ok(text) = serde_json::to_string(&cache) {
            let _ = std::fs::write(&cache_path, text);
        }
        Ok(t)
    })
    .await
}

/// Steam friends who are online, players first (needs your API key). When the Web API
/// fails or there's no key, the friends list Steam keeps on this PC (names only).
#[tauri::command]
pub(crate) async fn steam_friends(app: AppHandle) -> CmdResult<Vec<steamweb::Friend>> {
    let hub = app.state::<Hub>();
    let me = my_steamid(&hub)?;
    let root = hub.cfg().library.steam.root_override;
    let account = hub
        .steam_account
        .lock()
        .map(|a| a.clone())
        .unwrap_or_default()
        .unwrap_or_default();
    let web = match api_key() {
        Ok(key) => blocking_as("NETWORK", move || steamweb::friends(&key, me)).await,
        Err(e) => Err(e),
    };
    if web.is_ok() {
        return web;
    }
    let local = tauri::async_runtime::spawn_blocking(move || steam::local_friends(&root, &account))
        .await
        .unwrap_or_default();
    if local.is_empty() {
        return web;
    }
    Ok(local
        .into_iter()
        .map(|(id, name)| steamweb::Friend {
            name,
            avatar: None,
            game: None,
            game_id: None,
            status: "unknown".into(),
            profile: Some(format!("https://steamcommunity.com/profiles/{id}")),
            steamid: Some(id.to_string()),
        })
        .collect())
}

/// Where each API key comes from: "mine", "builtin" or "none" (never the keys themselves).
#[tauri::command]
pub(crate) async fn keys_status() -> std::collections::HashMap<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        secrets::KINDS
            .iter()
            .map(|(k, _)| (k.to_string(), secrets::source(k).to_string()))
            .collect()
    })
    .await
    .unwrap_or_default()
}

/// Save one of your API keys in the system password store (empty = forget it).
#[tauri::command]
pub(crate) async fn key_set(kind: String, key: String) -> CmdResult<bool> {
    blocking_as("NETWORK", move || {
        secrets::set(&kind, &key).map(|_| secrets::source(&kind) == "mine")
    })
    .await
}
