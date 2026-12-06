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
    tauri::async_runtime::spawn_blocking(move || market::steam_wishlist(&account, &region))
        .await
        .map_err(|e| err("IO", e.to_string()))?
        .map_err(|e| err("NETWORK", e))
}
