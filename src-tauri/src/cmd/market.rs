//! Market: Steam wishlist deals.

use crate::*;

// ---------- market ----------

/// What happened with the last IsThereAnyDeal price check (shown on the Deals page).
static ITAD_STATUS: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());
fn set_itad_status(s: impl Into<String>) {
    if let Ok(mut g) = ITAD_STATUS.lock() {
        *g = s.into();
    }
}

/// "" = fine (or not checked yet); otherwise why other stores' prices are missing.
#[tauri::command]
pub(crate) fn itad_status() -> String {
    ITAD_STATUS.lock().map(|g| g.clone()).unwrap_or_default()
}

#[tauri::command]
pub(crate) async fn market_wishlist(app: AppHandle) -> CmdResult<Vec<market::Deal>> {
    let hub = app.state::<Hub>();
    let account = hub
        .steam_account
        .lock()
        .map_err(|e| err("IO", e.to_string()))?
        .clone()
        .unwrap_or_default();
    let region = hub.cfg().market.region;
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<market::Deal>, String> {
        let mut deals = market::steam_wishlist(&account, &region)?;
        // With your IsThereAnyDeal key, add GOG / cheapest / all-time-low prices.
        if let Some(key) = secrets::get("itad") {
            let ids: Vec<u64> = deals
                .iter()
                .filter_map(|d| d.id.strip_prefix("steam:")?.parse().ok())
                .collect();
            match itad::compare(&key, &ids, &region) {
                Ok(c) if c.is_empty() && !ids.is_empty() => {
                    set_itad_status("IsThereAnyDeal didn't recognise any of these games, so only Steam prices show.");
                }
                Ok(mut c) => {
                    set_itad_status("");
                    for d in &mut deals {
                        d.compare =
                            d.id.strip_prefix("steam:")
                                .and_then(|a| a.parse().ok())
                                .and_then(|a: u64| c.remove(&a));
                    }
                }
                Err(e) => {
                    eprintln!("[itad] {e}");
                    set_itad_status(format!("{e} Check the key in Settings → Market (it needs the API key, not the OAuth client ID)."));
                }
            }
        } else {
            set_itad_status("No IsThereAnyDeal key, so only Steam prices show. Add one in Settings → Market.");
        }
        Ok(deals)
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?
    .map_err(|e| err("NETWORK", e))
}

/// Cheapest legit price over the last two years for a Steam game (IsThereAnyDeal).
#[tauri::command]
pub(crate) async fn price_history(app: AppHandle, app_id: String) -> CmdResult<itad::PriceHistory> {
    let id: u64 = app_id
        .parse()
        .map_err(|_| err("NOT_FOUND", "Price history works for Steam games."))?;
    let region = app.state::<Hub>().cfg().market.region;
    let key = secrets::get("itad").ok_or_else(|| {
        err(
            "NOT_FOUND",
            "Add your IsThereAnyDeal key in Settings → Market to see price history.",
        )
    })?;
    let since = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or_default()
        - 2 * 365 * 86_400;
    tauri::async_runtime::spawn_blocking(move || itad::history(&key, id, &region, since))
        .await
        .map_err(|e| err("IO", e.to_string()))?
        .map_err(|e| err("NETWORK", e))
}

/// About a Steam game (description, genres, screenshots) for the Library's details panel.
#[tauri::command]
pub(crate) async fn steam_app_info(app: AppHandle, app_id: String) -> CmdResult<market::AppInfo> {
    let id: u64 = app_id
        .parse()
        .map_err(|_| err("NOT_FOUND", "Not a Steam game"))?;
    let region = app.state::<Hub>().cfg().market.region;
    tauri::async_runtime::spawn_blocking(move || market::app_info(id, &region))
        .await
        .map_err(|e| err("IO", e.to_string()))?
        .map_err(|e| err("NETWORK", e))
}
