//! The hub updating itself from its GitHub releases. Each release is signed with
//! the project's update key; the app only installs updates whose signature
//! matches the public key in tauri.conf.json.

use crate::*;
use tauri_plugin_updater::UpdaterExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UpdateInfo {
    current: String,
    /// Newer version, if there is one.
    available: Option<String>,
    notes: Option<String>,
}

#[tauri::command]
pub(crate) async fn update_check(app: AppHandle) -> CmdResult<UpdateInfo> {
    let current = app.package_info().version.to_string();
    let found = app
        .updater()
        .map_err(|e| err("IO", e.to_string()))?
        .check()
        .await
        .map_err(|e| err("NETWORK", format!("Couldn't check for updates ({e})")))?;
    Ok(UpdateInfo {
        current,
        available: found.as_ref().map(|u| u.version.clone()),
        notes: found.and_then(|u| u.body),
    })
}

/// Download, check the signature, install, and restart the hub.
#[tauri::command]
pub(crate) async fn update_install(app: AppHandle) -> CmdResult<()> {
    let update = app
        .updater()
        .map_err(|e| err("IO", e.to_string()))?
        .check()
        .await
        .map_err(|e| err("NETWORK", format!("Couldn't check for updates ({e})")))?
        .ok_or_else(|| err("NOT_FOUND", "You're already on the newest version."))?;
    // Give docked windows their frames back before the hub closes.
    dock::undock(None);
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| err("IO", format!("The update didn't install ({e})")))?;
    app.restart()
}
