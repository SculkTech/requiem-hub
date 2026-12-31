mod awake;
mod backups;
mod bethesda;
mod browserext;
mod clashes;
mod cmd;
mod config;
mod curseforge;
mod dbcopy;
mod deadlock;
mod dock;
mod firefox;
mod gog;
mod heroic;
mod hubdata;
mod itad;
mod itch;
mod launchers;
mod launchopts;
mod linuxready;
mod lutris;
mod market;
mod minecraft;
mod mo2;
mod modcheck;
mod models;
mod modupdates;
mod mymusic;
mod panels;
mod pcgamingwiki;
mod portable;
mod presence;
mod protondb;
mod r2modman;
mod rimworld;
mod screenshots;
mod secrets;
mod soundtracks;
mod spotifyctl;
mod steam;
mod steamcollections;
mod steamgriddb;
mod steamweb;
mod storetags;
mod timetobeat;
mod tools;
mod vdf;
mod vortex;
mod wallpaperengine;

use cmd::*;
use config::{AppConfig, BrowserMode};
use models::{Game, LaunchSpec, SourceKind, ToolInfo};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// Shared app state.
struct Hub {
    config_path: PathBuf,
    app_data: PathBuf,
    config: Mutex<AppConfig>,
    games: Mutex<Vec<Game>>,
    /// Steam account (userdata number) found by the last library scan.
    steam_account: Mutex<Option<String>>,
    /// Box (CSS px, in the main window) the docked tool should cover; None = hidden.
    dock_box: Mutex<std::collections::BTreeMap<String, (f64, f64, f64, f64)>>,
    firefox: Mutex<firefox::Running>,
}

impl Hub {
    fn cfg(&self) -> AppConfig {
        self.config.lock().map(|c| c.clone()).unwrap_or_default()
    }
    fn update(&self, f: impl FnOnce(&mut AppConfig)) -> CmdResult<AppConfig> {
        let mut guard = self.config.lock().map_err(|e| err("IO", e.to_string()))?;
        let mut next = guard.clone();
        f(&mut next);
        next.sanitize();
        config::save(&self.config_path, &next).map_err(|e| err("IO", e))?;
        *guard = next.clone();
        Ok(next)
    }
}

/// Error shape the frontend sees: `{ code, message }` (spec §10.3).
#[derive(Serialize, Debug)]
struct CmdError {
    code: &'static str,
    message: String,
}
type CmdResult<T> = Result<T, CmdError>;
fn err(code: &'static str, message: impl Into<String>) -> CmdError {
    CmdError {
        code,
        message: message.into(),
    }
}

fn app_dirs(app: &tauri::App) -> tauri::Result<(PathBuf, PathBuf)> {
    if let Some(root) = portable::root() {
        return Ok((root.join("config"), root.join("data")));
    }
    Ok((app.path().app_config_dir()?, app.path().app_data_dir()?))
}

/// The global hotkey: bring the hub up and focus it, or minimize it if it's already in front.
fn summon(app: &AppHandle) {
    let Some(w) = app.get_window("main") else {
        return;
    };
    if w.is_focused().unwrap_or(false) && !w.is_minimized().unwrap_or(false) {
        let _ = w.minimize();
    } else {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// (Re)register the hotkey ("Ctrl+Shift+R"); empty turns it off. A combo another
/// program already owns just doesn't register.
pub(crate) fn set_hotkey(app: &AppHandle, combo: &str) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    if !combo.trim().is_empty() {
        if let Err(e) = gs.register(combo.trim()) {
            eprintln!("[hotkey] {combo}: {e}");
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, ev| {
                    if ev.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        summon(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let (config_dir, app_data) = app_dirs(app)?;
            secrets::init(&app_data);
            let config_path = config_dir.join("config.toml");
            let (cfg, warnings) = config::load(&config_path);
            for w in warnings {
                eprintln!("[config] {w}");
            }
            // Main window holds several webviews: the hub UI ("main") plus the
            // Discord and browser panels, added later over spots the UI reserves.
            // "See-through" background. A window can only be made able to show through when
            // it's created, so on Windows it always is; the page's own background and the
            // window colour keep it solid until you turn see-through on (switchable live).
            set_hotkey(app.handle(), &cfg.ui.hotkey);
            let clear = cfg.ui.look.background == "desktop";
            let window = tauri::window::WindowBuilder::new(app, "main")
                .title("Requiem Hub")
                .inner_size(1366.0, 820.0)
                .min_inner_size(1100.0, 680.0)
                .transparent(clear || cfg!(windows))
                .background_color(cmd::window_fill(clear))
                .build()?;
            if clear {
                cmd::apply_glass(&window, &cfg.ui.look.glass);
            }
            let size = window
                .inner_size()?
                .to_logical::<f64>(window.scale_factor()?);
            window.add_child(
                portable::with_data_dir(tauri::WebviewBuilder::new(
                    "main",
                    tauri::WebviewUrl::App(Default::default()),
                ))
                .transparent(clear)
                .background_color(cmd::window_fill(clear))
                .auto_resize()
                // Let the page handle drag and drop (games onto folders).
                .disable_drag_drop_handler(),
                tauri::LogicalPosition::new(0.0, 0.0),
                size,
            )?;
            // Docked windows are owned by the hub, so they stay above it.
            #[cfg(windows)]
            if let Ok(hwnd) = window.hwnd() {
                dock::set_hub(hwnd.0 as isize);
            }
            // Keep a docked tool glued to the hub when the hub moves or resizes.
            window.on_window_event({
                let w = window.clone();
                move |ev| match ev {
                    tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
                        if let Some(hub) = w.app_handle().try_state::<Hub>() {
                            place_dock(&w, &hub);
                        }
                    }
                    // Give the tool its frame back before the hub goes away.
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                        dock::undock(None);
                    }
                    _ => {}
                }
            });
            cmd::allow_background(app.handle(), &cfg.ui.look);
            app.manage(Hub {
                config_path,
                app_data,
                config: Mutex::new(cfg),
                games: Mutex::new(vec![]),
                steam_account: Mutex::new(None),
                dock_box: Mutex::new(std::collections::BTreeMap::new()),
                firefox: Mutex::new(firefox::Running::default()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            config_get,
            config_set,
            system_info,
            library_scan,
            game_launch,
            game_open_folder,
            game_disk,
            snapshots_purge,
            prefix_open,
            prefix_winetricks,
            tools_list,
            tool_launch,
            tool_browse,
            tool_set,
            browser_open,
            wizard_detect_all,
            wizard_finish,
            panel_show,
            panel_hide,
            panel_go,
            panel_nav,
            window_fullscreen,
            window_split,
            mods_list,
            rimworld_modlists,
            rimworld_modlist_apply,
            hellforge_info,
            hellforge_sdk,
            mod_set,
            mods_open_folder,
            market_wishlist,
            market_specials,
            itad_status,
            steam_app_info,
            price_history,
            custom_game_add,
            spotify_dock,
            spotify_now,
            spotify_control,
            spotify_open,
            my_music_scan,
            my_music_add_folder,
            my_music_remove_folder,
            my_music_open_folder,
            playlist_export,
            playlist_import,
            look_pick_video,
            wallpaper_engine_list,
            window_see_through,
            ui_zoom,
            theme_export,
            theme_import,
            backup_target_pick,
            backup_folder_add,
            backup_folder_remove,
            backup_run,
            r2modman_updates,
            pack_update,
            custom_game_rename,
            custom_game_remove,
            dock_launch,
            browser_dock,
            browser_ext_list,
            browser_ext_set,
            browser_pick,
            art_pick,
            steam_fonts,
            art_clear,
            art_search,
            art_download,
            dock_poll,
            dock_log,
            screenshots_list,
            screenshots_open_folder,
            proton_list,
            steam_launch_line,
            update_check,
            update_install,
            game_news,
            time_to_beat,
            game_wiki,
            steam_achievements,
            steam_achievement_totals,
            save_csv,
            steam_friends,
            keys_status,
            key_set,
            dock_place,
            dock_undock,
            userdata_get,
            userdata_set,
            hub_settings_backup,
            hub_settings_backups,
            hub_settings_restore,
            mod_snapshot_list,
            mod_snapshot_take,
            mod_snapshot_restore,
            steam_collections,
            mod_check,
            autostart_get,
            autostart_set,
            hub_settings_restore_pick,
            gog_wishlist,
            deal_bundles,
            mo2_list,
            mo2_add,
            mo2_forget,
            mo2_launch,
            mo2_details,
            bethesda_load_order,
            loot_open,
            file_clashes,
            mo2_nexus_updates,
            wabbajack_pick,
            wabbajack_progress,
            mod_profile_list,
            mod_profile_save,
            mod_profile_switch,
            mod_profile_delete,
            screenshot_copy,
            screenshot_delete,
            steam_owned_of,
            protondb_tiers,
            linux_ready,
            store_tags,
            tile_art_pick,
            tile_art_clear,
            tile_art_get
        ])
        .build(tauri::generate_context!())
        .expect("error while building Requiem Hub")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                let hub = app.state::<Hub>();
                if hub.cfg().browser.close_with_hub {
                    if let Ok(mut r) = hub.firefox.lock() {
                        r.close();
                    }
                }
            }
        });
}

/// The user's home folder (USERPROFILE on Windows, HOME elsewhere).
pub(crate) fn home() -> Option<std::path::PathBuf> {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(Into::into)
}

#[cfg(test)]
mod tests {
    use super::plain_path;
    use std::path::Path;

    #[test]
    fn art_keys_are_file_safe() {
        assert_eq!(super::art_key("steam:294100"), "steam_294100");
        assert_eq!(
            super::art_key("r2modman:Lethal/My Pro..file"),
            "r2modman_Lethal_My_Pro__file"
        );
    }

    #[test]
    fn plain_path_strips_verbatim_prefix_but_keeps_network_marker() {
        let p = plain_path(Path::new(r"\\?\D:\Games\RimSort\RimSort.exe"));
        assert_eq!(p, Path::new(r"D:\Games\RimSort\RimSort.exe"));
        let p = plain_path(Path::new(r"\\?\UNC\nas\share\a.exe"));
        assert!(p.to_string_lossy().starts_with(r"\\nas"));
        assert_eq!(plain_path(Path::new("/opt/a")), Path::new("/opt/a"));
    }
}
