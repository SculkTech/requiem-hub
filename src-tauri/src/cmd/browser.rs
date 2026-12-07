//! The hub's browser: the user's own docked browser, and the Firefox profile.

use crate::*;

// ---------- your own browser, docked ----------

/// The browser the Browser tab docks: the one you picked, else Firefox.
pub(crate) fn dock_browser_exe(cfg: &AppConfig) -> Option<String> {
    let picked = cfg.browser.custom_path.trim();
    if !picked.is_empty() && std::path::Path::new(picked).is_file() {
        return Some(picked.to_string());
    }
    firefox::detect(&cfg.browser.firefox_path)
        .path
        .filter(|p| p.to_lowercase().ends_with(".exe"))
}

/// Start your browser (optionally at a link) and dock it into the Browser tab (Windows).
#[tauri::command]
pub(crate) fn browser_dock(
    window: tauri::Window,
    hub: State<'_, Hub>,
    url: Option<String>,
) -> CmdResult<dock::DockState> {
    let url = url.unwrap_or_default();
    if !(url.is_empty() || url.starts_with("https://")) {
        return Err(err("UNSUPPORTED", "Only https:// links can be opened."));
    }
    let exe = dock_browser_exe(&hub.cfg()).ok_or_else(|| {
        err(
            "NOT_FOUND",
            "No browser picked yet. Use Pick browser to choose its program.",
        )
    })?;
    let args = browser_args(&dock::file_name(&exe), url);
    start_dock(&window, &hub, "browser", "browser", &exe, || {
        tools::spawn(&LaunchSpec::Exec {
            exe: exe.clone(),
            args,
        })
        .map_err(|e| err("IO", format!("Could not start your browser: {e}")))
    })
}

/// Ask the browser for a window of its own. Started with a link, a running Firefox or
/// Chrome just adds a tab to a window you already have, so there'd be nothing new to
/// dock; Firefox and Chromium browsers both take `--new-window <link>`. Started with
/// no link, they open a new window anyway.
fn browser_args(exe_name: &str, url: String) -> Vec<String> {
    const KNOWN: [&str; 11] = [
        "firefox.exe",
        "librewolf.exe",
        "waterfox.exe",
        "floorp.exe",
        "zen.exe",
        "chrome.exe",
        "msedge.exe",
        "brave.exe",
        "vivaldi.exe",
        "opera.exe",
        "chromium.exe",
    ];
    match (url.is_empty(), KNOWN.contains(&exe_name)) {
        (true, _) => Vec::new(),
        (false, true) => vec!["--new-window".into(), url],
        (false, false) => vec![url],
    }
}

/// Pick the browser program to dock.
#[tauri::command]
pub(crate) async fn browser_pick(app: AppHandle) -> CmdResult<AppConfig> {
    let hub = app.state::<Hub>();
    if let Some(path) = pick_program(&app, "Pick your browser's program".into())? {
        hub.update(|c| c.browser.custom_path = path.display().to_string())?;
    }
    Ok(hub.cfg())
}

// ---------- browser ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BrowserStatus {
    firefox: firefox::FirefoxInfo,
    running: bool,
    profile_dir: Option<String>,
}

pub(crate) fn profile_for(
    hub: &Hub,
    cfg: &AppConfig,
    ff: &firefox::FirefoxInfo,
) -> Option<PathBuf> {
    ff.flavor
        .as_ref()
        .map(|f| firefox::profile_dir(&hub.app_data, f, &cfg.browser.profile_dir))
}

#[tauri::command]
pub(crate) fn browser_status(hub: State<'_, Hub>) -> BrowserStatus {
    let cfg = hub.cfg();
    let ff = firefox::detect(&cfg.browser.firefox_path);
    let running = hub
        .firefox
        .lock()
        .map(|mut r| r.is_running())
        .unwrap_or(false);
    BrowserStatus {
        profile_dir: profile_for(&hub, &cfg, &ff).map(|p| p.display().to_string()),
        firefox: ff,
        running,
    }
}

/// Open a store page or other link according to the browser mode.
#[tauri::command]
pub(crate) fn browser_open(
    app: AppHandle,
    hub: State<'_, Hub>,
    url: Option<String>,
) -> CmdResult<()> {
    let url = url.unwrap_or_default();
    if !(url.is_empty() || url.starts_with("https://") || url.starts_with("steam://")) {
        return Err(err(
            "UNSUPPORTED",
            "Only https:// and steam:// links can be opened.",
        ));
    }
    let cfg = hub.cfg();
    if url.starts_with("steam://") || cfg.browser.mode == BrowserMode::Disabled {
        return if url.is_empty() {
            Err(err("UNSUPPORTED", "The browser is turned off in Settings."))
        } else {
            open_uri(&app, &url)
        };
    }
    // "docked" isn't built yet (experimental, later step): behaves like external.
    let ff = firefox::detect(&cfg.browser.firefox_path);
    if !ff.found {
        return Err(err("NOT_FOUND", "Firefox isn't installed. Install it, or set Browser to Disabled to use your default browser."));
    }
    let profile =
        profile_for(&hub, &cfg, &ff).ok_or_else(|| err("NOT_FOUND", "Firefox not found"))?;
    firefox::prepare_profile(&profile, cfg.browser.apply_user_chrome).map_err(|e| err("IO", e))?;
    let mut running = hub.firefox.lock().map_err(|e| err("IO", e.to_string()))?;
    firefox::open(&ff, &profile, &url, &mut running).map_err(|e| err("IO", e))
}

#[cfg(test)]
mod tests {
    #[test]
    fn browsers_get_a_new_window_for_links() {
        let link = "https://itch.io/".to_string();
        assert_eq!(
            super::browser_args("firefox.exe", link.clone()),
            ["--new-window", "https://itch.io/"]
        );
        assert_eq!(super::browser_args("other.exe", link), ["https://itch.io/"]);
        assert!(super::browser_args("firefox.exe", String::new()).is_empty());
    }
}

// ---------- ad and tracker blockers for the built-in browser ----------

/// The blockers you can add, and which ones are installed.
#[tauri::command]
pub(crate) fn browser_ext_list(hub: State<'_, Hub>) -> Vec<browserext::ExtStatus> {
    browserext::list(&hub.app_data)
}

/// Switch one blocker on (download + unpack) or off (delete). Windows only.
#[tauri::command]
pub(crate) async fn browser_ext_set(
    app: AppHandle,
    id: String,
    on: bool,
) -> CmdResult<Vec<browserext::ExtStatus>> {
    if !cfg!(windows) {
        return Err(err(
            "UNSUPPORTED",
            "Extensions only work in the built-in browser on Windows.",
        ));
    }
    let data = app.state::<Hub>().app_data.clone();
    let d = data.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if on {
            browserext::install(&d, &id)
        } else {
            browserext::remove(&d, &id)
        }
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?
    .map_err(|e| err("IO", e))?;
    // Reopen the browser panel so it picks up the change.
    panels::rebuild(&app, panels::Kind::Browser);
    Ok(browserext::list(&data))
}
