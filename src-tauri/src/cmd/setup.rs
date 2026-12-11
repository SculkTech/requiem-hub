//! Settings, system info and the first-run wizard.

use crate::*;

// ---------- config ----------

#[tauri::command]
pub(crate) fn config_get(hub: State<'_, Hub>) -> AppConfig {
    hub.cfg()
}

#[tauri::command]
pub(crate) fn config_set(
    app: AppHandle,
    hub: State<'_, Hub>,
    config: AppConfig,
) -> CmdResult<AppConfig> {
    if !config.discord.enabled {
        discord_off(&app);
    } else if !config.discord.rich_presence {
        presence::stop();
    }
    if config.ui.hotkey != hub.cfg().ui.hotkey {
        set_hotkey(&app, &config.ui.hotkey);
    }
    hub.update(|c| *c = config)
}

/// Discord switched off: close its page (a hidden page could still show itself or
/// play sounds), any popped-out Discord window, and the "Playing ..." status.
fn discord_off(app: &AppHandle) {
    panels::rebuild(app, panels::Kind::Discord);
    for (_, v) in app.webviews() {
        if v.url().is_ok_and(|u| u.query() == Some("solo=discord")) {
            let _ = v.window().close();
        }
    }
    presence::stop();
}

// ---------- system ----------

/// Wayland vs X11 matters: "docked" browser mode is impossible on Wayland (spec §4).
pub(crate) fn session_type() -> String {
    if cfg!(windows) {
        return "windows".into();
    }
    match std::env::var("XDG_SESSION_TYPE") {
        Ok(s) if !s.is_empty() => s.to_lowercase(),
        _ if std::env::var_os("WAYLAND_DISPLAY").is_some() => "wayland".into(),
        _ if std::env::var_os("DISPLAY").is_some() => "x11".into(),
        _ => "unknown".into(),
    }
}

/// Country guess from the system language, e.g. en-US -> US. Only a guess: the wizard asks to confirm.
pub(crate) fn region_guess() -> String {
    sys_locale::get_locale()
        .and_then(|l| {
            l.split(['-', '_', '.'])
                .skip(1)
                .find(|p| p.len() == 2 && p.chars().all(|c| c.is_ascii_alphabetic()))
                .map(|p| p.to_ascii_uppercase())
        })
        .unwrap_or_else(|| "US".into())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SystemInfo {
    os: String,
    session_type: String,
    app_version: String,
    config_path: String,
    region_guess: String,
    /// Running from a folder with portable.txt (USB stick / other drive).
    portable: bool,
}

#[tauri::command]
pub(crate) fn system_info(app: AppHandle, hub: State<'_, Hub>) -> SystemInfo {
    SystemInfo {
        os: std::env::consts::OS.into(),
        session_type: session_type(),
        app_version: app.package_info().version.to_string(),
        config_path: hub.config_path.display().to_string(),
        region_guess: region_guess(),
        portable: portable::root().is_some(),
    }
}

// ---------- start with the computer ----------
// Windows: a "Requiem Hub" value under HKCU\...\Run. Linux: ~/.config/autostart/requiem-hub.desktop.
// A portable copy can do this too (it points at wherever the program is now).

#[cfg(windows)]
fn run_key() -> std::io::Result<winreg::RegKey> {
    winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).open_subkey_with_flags(
        r"Software\Microsoft\Windows\CurrentVersion\Run",
        winreg::enums::KEY_READ | winreg::enums::KEY_WRITE,
    )
}

#[cfg(not(windows))]
fn autostart_file(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .config_dir()
        .ok()
        .map(|d| d.join("autostart/requiem-hub.desktop"))
}

#[tauri::command]
pub(crate) fn autostart_get(#[allow(unused)] app: AppHandle) -> bool {
    #[cfg(windows)]
    return run_key()
        .and_then(|k| k.get_value::<String, _>("Requiem Hub"))
        .is_ok();
    #[cfg(not(windows))]
    autostart_file(&app).is_some_and(|f| f.is_file())
}

#[tauri::command]
pub(crate) fn autostart_set(#[allow(unused)] app: AppHandle, on: bool) -> CmdResult<bool> {
    let exe = std::env::current_exe().map_err(|e| err("IO", e.to_string()))?;
    #[cfg(windows)]
    {
        let k = run_key().map_err(|e| err("IO", e.to_string()))?;
        let r = if on {
            k.set_value("Requiem Hub", &format!("\"{}\"", exe.display()))
        } else {
            k.delete_value("Requiem Hub").or(Ok(()))
        };
        r.map_err(|e| err("IO", e.to_string()))?;
    }
    #[cfg(not(windows))]
    {
        let f = autostart_file(&app).ok_or_else(|| err("IO", "No config folder."))?;
        // An AppImage runs from a temporary mount; start the .AppImage file itself.
        let exe = std::env::var_os("APPIMAGE")
            .map(PathBuf::from)
            .unwrap_or(exe);
        let r = if on {
            std::fs::create_dir_all(f.parent().unwrap_or(&f))
                .and_then(|_| std::fs::write(&f, format!("[Desktop Entry]\nType=Application\nName=Requiem Hub\nExec=\"{}\"\nX-GNOME-Autostart-enabled=true\n", exe.display())))
        } else {
            std::fs::remove_file(&f).or_else(|e| {
                if e.kind() == std::io::ErrorKind::NotFound {
                    Ok(())
                } else {
                    Err(e)
                }
            })
        };
        r.map_err(|e| err("IO", e.to_string()))?;
    }
    Ok(autostart_get(app))
}

// ---------- first-run wizard ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Detection {
    steam_found: bool,
    steam_root: Option<String>,
    steam_games: usize,
    steam_account: Option<String>,
    firefox: firefox::FirefoxInfo,
    tools: Vec<ToolInfo>,
    session_type: String,
    region_guess: String,
}

/// Looks around without changing anything.
#[tauri::command]
pub(crate) async fn wizard_detect_all(app: AppHandle) -> Detection {
    let cfg = app.state::<Hub>().cfg();
    tauri::async_runtime::spawn_blocking(move || {
        let s = steam::scan(
            &cfg.library.steam.root_override,
            &cfg.library.steam.userdata_id,
        );
        Detection {
            steam_found: s.root.is_some(),
            steam_root: s.root.map(|p| p.display().to_string()),
            steam_games: s.games.len(),
            steam_account: s.account_id,
            firefox: firefox::detect(&cfg.browser.firefox_path),
            tools: tools::list(&cfg.tools),
            session_type: session_type(),
            region_guess: region_guess(),
        }
    })
    .await
    .expect("detection task")
}

#[tauri::command]
pub(crate) fn wizard_finish(hub: State<'_, Hub>, config: AppConfig) -> CmdResult<AppConfig> {
    hub.update(|c| {
        *c = config;
        c.first_run_completed = true;
    })
}
