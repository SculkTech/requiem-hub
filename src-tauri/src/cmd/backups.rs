//! Settings → Backups: pick the backup folder and extra folders, and back up now.

use crate::*;

fn pick_folder(app: &AppHandle, title: &str) -> CmdResult<Option<PathBuf>> {
    let Some(picked) = app.dialog().file().set_title(title).blocking_pick_folder() else {
        return Ok(None);
    };
    let p = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    let p = std::fs::canonicalize(&p).map_or(p, |c| plain_path(&c));
    if !p.is_dir() {
        return Err(err("IO", "Please pick a folder."));
    }
    Ok(Some(p))
}

/// Choose where backups go (for example a folder on your backup drive).
#[tauri::command]
pub(crate) async fn backup_target_pick(app: AppHandle) -> CmdResult<AppConfig> {
    let hub = app.state::<Hub>();
    if let Some(p) = pick_folder(&app, "Pick the folder backups go to")? {
        hub.update(|c| c.backups.target = p.display().to_string())?;
    }
    Ok(hub.cfg())
}

/// Add an extra folder to back up (copied as dated snapshots).
#[tauri::command]
pub(crate) async fn backup_folder_add(app: AppHandle) -> CmdResult<AppConfig> {
    let hub = app.state::<Hub>();
    if let Some(p) = pick_folder(&app, "Pick a folder to back up")? {
        let name = p
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "Folder".into());
        hub.update(|c| {
            let mut n = name.clone();
            let mut i = 2;
            while c
                .backups
                .folders
                .iter()
                .any(|f| f.name.eq_ignore_ascii_case(&n))
            {
                n = format!("{name} {i}");
                i += 1;
            }
            c.backups.folders.push(config::BackupFolderCfg {
                name: n,
                path: p.display().to_string(),
            });
        })?;
    }
    Ok(hub.cfg())
}

#[tauri::command]
pub(crate) fn backup_folder_remove(hub: State<'_, Hub>, name: String) -> CmdResult<AppConfig> {
    hub.update(|c| c.backups.folders.retain(|f| f.name != name))
}

/// Back up now: game saves through Ludusavi (if it's installed), then the extra folders.
#[tauri::command]
pub(crate) async fn backup_run(app: AppHandle) -> CmdResult<backups::BackupReport> {
    let hub = app.state::<Hub>();
    let cfg = hub.cfg();
    let target = PathBuf::from(&cfg.backups.target);
    if cfg.backups.target.is_empty() || !target.is_dir() {
        return Err(err(
            "NOT_FOUND",
            "Pick a backup folder first (is the backup drive plugged in?).",
        ));
    }
    let ludusavi = tools::find_def("ludusavi")
        .and_then(|d| tools::resolve(&d, cfg.tools.get("ludusavi")))
        .and_then(|f| match f.launch {
            LaunchSpec::Exec { exe, .. } => Some(std::process::Command::new(exe)),
            LaunchSpec::Flatpak { app_id, .. } => {
                let mut c = std::process::Command::new("flatpak");
                c.args(["run", &app_id]);
                Some(c)
            }
            _ => None,
        });
    let (config_path, app_data) = (hub.config_path.clone(), hub.app_data.clone());
    let report = tauri::async_runtime::spawn_blocking(move || {
        let mut r = backups::BackupReport::default();
        match ludusavi {
            Some(cmd) => match backups::ludusavi(cmd, &target.join("Game saves")) {
                Ok((games, bytes)) => {
                    r.games = Some(games);
                    r.game_bytes = bytes;
                }
                Err(e) => r.warnings.push(e),
            },
            None => r.warnings.push(
                "Ludusavi isn't installed, so game saves were skipped. Get it from github.com/mtkennerly/ludusavi, then find it in Tools.".into(),
            ),
        }
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or_default();
        for f in &cfg.backups.folders {
            match backups::snapshot(&f.name, std::path::Path::new(&f.path), &target, cfg.backups.keep, now) {
                Ok(b) => {
                    r.folders += 1;
                    r.folder_bytes += b;
                }
                Err(e) => r.warnings.push(e),
            }
        }
        match hubdata::backup_settings(&config_path, &app_data, &target, cfg.backups.keep, now) {
            Ok(b) => r.hub_bytes = Some(b),
            Err(e) => r.warnings.push(format!("Hub settings: {e}")),
        }
        (r, now)
    })
    .await
    .map_err(|e| err("IO", e.to_string()))?;
    let (report, now) = report;
    hub.update(|c| c.backups.last_run = now)?;
    Ok(report)
}

/// Save a CSV the page made (Stats → Export CSV) where you pick. Returns false if you cancel.
#[tauri::command]
pub(crate) async fn save_csv(app: AppHandle, name: String, text: String) -> CmdResult<bool> {
    if text.len() > 10 * 1024 * 1024 {
        return Err(err("IO", "That table is too big to save."));
    }
    let safe: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        .collect();
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Save the table")
        .set_file_name(if safe.ends_with(".csv") {
            safe
        } else {
            "table.csv".into()
        })
        .add_filter("CSV spreadsheet", &["csv"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let mut path = picked.into_path().map_err(|e| err("IO", e.to_string()))?;
    if path
        .extension()
        .is_none_or(|e| !e.eq_ignore_ascii_case("csv"))
    {
        path.set_extension("csv");
    }
    std::fs::write(&path, text).map_err(|e| err("IO", e.to_string()))?;
    Ok(true)
}
