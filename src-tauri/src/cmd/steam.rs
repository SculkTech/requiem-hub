//! Steam Web API: news, achievements, friends' activity, and the API key.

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

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> CmdResult<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| err("IO", e.to_string()))?
        .map_err(|e| err("NETWORK", e))
}

fn app_id(id: &str) -> CmdResult<u64> {
    id.parse().map_err(|_| err("NOT_FOUND", "Not a Steam game"))
}

/// Latest news and patch notes for a Steam game.
#[tauri::command]
pub(crate) async fn steam_news(app_id: String) -> CmdResult<Vec<steamweb::NewsItem>> {
    let id = self::app_id(&app_id)?;
    blocking(move || steamweb::news(id)).await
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
    blocking(move || steamweb::achievements(&key, me, id)).await
}

/// Steam friends who are online, players first (needs your API key).
#[tauri::command]
pub(crate) async fn steam_friends(app: AppHandle) -> CmdResult<Vec<steamweb::Friend>> {
    let me = my_steamid(&app.state::<Hub>())?;
    let key = api_key()?;
    blocking(move || steamweb::friends(&key, me)).await
}

/// Whether a Steam Web API key is saved (the key itself never goes to the page).
#[tauri::command]
pub(crate) async fn steam_key_status() -> bool {
    tauri::async_runtime::spawn_blocking(|| steamweb::key().is_some())
        .await
        .unwrap_or(false)
}

/// Save your Steam Web API key in the system password store (empty = forget it).
#[tauri::command]
pub(crate) async fn steam_key_set(key: String) -> CmdResult<bool> {
    blocking(move || steamweb::set_key(&key).map(|_| steamweb::key().is_some())).await
}
