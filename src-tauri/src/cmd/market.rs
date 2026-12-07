//! Market: Steam wishlist deals.

use crate::*;

// ---------- market ----------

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
                Ok(mut c) => {
                    for d in &mut deals {
                        d.compare =
                            d.id.strip_prefix("steam:")
                                .and_then(|a| a.parse().ok())
                                .and_then(|a: u64| c.remove(&a));
                    }
                }
                Err(e) => eprintln!("[itad] {e}"),
            }
        }
        Ok(deals)
    })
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
