//! Mod Organizer 2 / Wabbajack / Nolvus, and Bethesda load orders (read-only).

use crate::*;
use std::path::Path;
use tauri_plugin_dialog::DialogExt;

fn local_appdata(app: &AppHandle) -> Option<PathBuf> {
    app.path().local_data_dir().ok()
}

fn instances(app: &AppHandle) -> Vec<mo2::Instance> {
    let added: Vec<PathBuf> = app
        .state::<Hub>()
        .cfg()
        .modorganizer
        .added
        .iter()
        .map(PathBuf::from)
        .collect();
    mo2::find(local_appdata(app).as_deref(), &added)
}

fn instance(app: &AppHandle, dir: &str) -> CmdResult<mo2::Instance> {
    instances(app)
        .into_iter()
        .find(|i| i.dir == dir)
        .ok_or_else(|| {
            err(
                "NOT_FOUND",
                "That Mod Organizer setup wasn't found. Try refreshing.",
            )
        })
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> CmdResult<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| err("IO", e.to_string()))?
        .map_err(|e| err("IO", e))
}

#[tauri::command]
pub(crate) async fn mo2_list(app: AppHandle) -> CmdResult<Vec<mo2::Instance>> {
    blocking(move || Ok(instances(&app))).await
}

/// Add a portable Mod Organizer (a Wabbajack list's folder): pick its ModOrganizer.exe.
#[tauri::command]
pub(crate) async fn mo2_add(app: AppHandle) -> CmdResult<Vec<mo2::Instance>> {
    if let Some(exe) = pick_program(
        &app,
        "Find ModOrganizer.exe in your Wabbajack or Mod Organizer folder".into(),
    )? {
        let dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
        if !dir.join("ModOrganizer.ini").is_file() {
            return Err(err("NOT_FOUND", "There's no ModOrganizer.ini next to that program. Pick ModOrganizer.exe inside the list's folder."));
        }
        let d = dir.display().to_string();
        app.state::<Hub>().update(|c| {
            if !c.modorganizer.added.contains(&d) {
                c.modorganizer.added.push(d)
            }
        })?;
    }
    mo2_list(app).await
}

#[tauri::command]
pub(crate) async fn mo2_forget(app: AppHandle, dir: String) -> CmdResult<Vec<mo2::Instance>> {
    app.state::<Hub>().update(|c| {
        c.modorganizer.added.retain(|d| *d != dir);
        c.modorganizer.wabbajack.remove(&dir);
    })?;
    mo2_list(app).await
}

/// Open Mod Organizer on this setup, or start one of its programs (e.g. SKSE) straight away.
#[tauri::command]
pub(crate) fn mo2_launch(app: AppHandle, dir: String, run: Option<String>) -> CmdResult<()> {
    let inst = instance(&app, &dir)?;
    let mut args = Vec::new();
    if let Some(r) = run.filter(|r| !r.is_empty()) {
        if !inst.executables.contains(&r) {
            return Err(err("NOT_FOUND", "Mod Organizer doesn't list that program."));
        }
        args.push(format!("moshortcut://:{r}"));
    }
    match &inst.exe {
        Some(exe) => tools::spawn(&LaunchSpec::Exec {
            exe: exe.clone(),
            args,
        })
        .map(|_| ())
        .map_err(|e| err("IO", e)),
        None => {
            // A global instance runs through the installed Mod Organizer.
            let mut a = vec!["-i".to_string(), inst.name.clone()];
            a.extend(args);
            launch_tool(&app.state::<Hub>(), "mod_organizer", &a).map(|_| ())
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LoadOrder {
    plugins: Vec<bethesda::Plugin>,
    overlaps: Vec<mo2::Overlap>,
    /// LOOT's masterlist was found and used.
    loot: bool,
    /// Where the list came from, in plain words.
    source: String,
}

fn loot_roots(app: &AppHandle) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = local_appdata(app)
        .map(|l| vec![l.join("LOOT")])
        .unwrap_or_default();
    if let Ok(h) = app.path().home_dir() {
        v.push(h.join(".var/app/io.github.loot.loot/data/LOOT"));
        v.push(h.join(".local/share/LOOT"));
    }
    v
}

/// A Mod Organizer profile: its plugins in load order with warnings, and overlapping files.
#[tauri::command]
pub(crate) async fn mo2_details(
    app: AppHandle,
    dir: String,
    profile: String,
) -> CmdResult<LoadOrder> {
    let inst = instance(&app, &dir)?;
    let roots = loot_roots(&app);
    blocking(move || {
        let pdir = mo2::profile_dir(&inst, &profile).ok_or("Bad profile name.")?;
        let mods = mo2::modlist(&inst, &profile);
        let on: Vec<String> = mods.into_iter().filter(|m| m.1).map(|m| m.0).collect();
        let mods_dir = PathBuf::from(&inst.mods_dir);
        let overlaps = mo2::overlaps(&mods_dir, &on).into_iter().take(60).collect();
        let Some(game) = bethesda::by_mo2(&inst.game) else {
            return Ok(LoadOrder {
                plugins: Vec::new(),
                overlaps,
                loot: false,
                source: format!("{} has no plugin load order.", inst.game),
            });
        };
        // Plugin files: the game's Data folder, then each enabled mod (higher priority wins).
        let mut files = std::collections::HashMap::new();
        bethesda::plugins_in(&Path::new(&inst.game_dir).join("Data"), &mut files);
        for m in &on {
            bethesda::plugins_in(&mods_dir.join(m), &mut files);
        }
        let read = |f: &str| std::fs::read_to_string(pdir.join(f)).ok();
        let ccc = game
            .ccc
            .and_then(|c| std::fs::read_to_string(Path::new(&inst.game_dir).join(c)).ok());
        let present = |n: &str| files.contains_key(&n.to_ascii_lowercase());
        let order = bethesda::load_order(
            game,
            &read("plugins.txt").unwrap_or_default(),
            read("loadorder.txt").as_deref(),
            ccc.as_deref(),
            &present,
        );
        let ml = bethesda::masterlist(game, &roots);
        let find = |n: &str| files.get(&n.to_ascii_lowercase()).cloned();
        Ok(LoadOrder {
            plugins: bethesda::check(&order, &find, ml.as_ref()),
            overlaps,
            loot: ml.is_some(),
            source: format!("Mod Organizer profile \"{profile}\""),
        })
    })
    .await
}

/// A Bethesda game run without Mod Organizer (plain or Vortex): its plugins.txt load order.
#[tauri::command]
pub(crate) async fn bethesda_load_order(app: AppHandle, game_id: String) -> CmdResult<LoadOrder> {
    let g = find_any_game(&app.state::<Hub>(), &game_id)?;
    let game = bethesda::by_steam(&g.native_id)
        .filter(|_| g.source == SourceKind::Steam)
        .ok_or_else(|| err("NOT_FOUND", "Not a Bethesda game the hub knows."))?;
    let install = PathBuf::from(
        g.install_dir
            .clone()
            .ok_or_else(|| err("NOT_FOUND", "The game isn't installed."))?,
    );
    let root_override = app.state::<Hub>().cfg().library.steam.root_override;
    let mut appdata: Vec<PathBuf> = local_appdata(&app).into_iter().collect();
    // Linux: the game's Proton prefix has its own AppData.
    for lib in steam::library_dirs(&root_override) {
        appdata.push(
            lib.join("steamapps/compatdata")
                .join(&g.native_id)
                .join("pfx/drive_c/users/steamuser/AppData/Local"),
        );
    }
    let roots = loot_roots(&app);
    blocking(move || {
        let folder = appdata.iter().map(|a| a.join(game.appdata)).find(|d| d.join("plugins.txt").is_file()).ok_or("The game hasn't made a plugins.txt yet. Start it once, or open it in your mod manager.")?;
        let mut files = std::collections::HashMap::new();
        bethesda::plugins_in(&install.join("Data"), &mut files);
        let read = |f: &str| std::fs::read_to_string(folder.join(f)).ok();
        let ccc = game.ccc.and_then(|c| std::fs::read_to_string(install.join(c)).ok());
        let present = |n: &str| files.contains_key(&n.to_ascii_lowercase());
        let order = bethesda::load_order(game, &read("plugins.txt").unwrap_or_default(), read("loadorder.txt").as_deref(), ccc.as_deref(), &present);
        let ml = bethesda::masterlist(game, &roots);
        let find = |n: &str| files.get(&n.to_ascii_lowercase()).cloned();
        Ok(LoadOrder { plugins: bethesda::check(&order, &find, ml.as_ref()), overlaps: Vec::new(), loot: ml.is_some(), source: "The game's plugins.txt (also what Vortex uses)".into() })
    })
    .await
}

/// Files two mods both give: Vortex (from its deployment list) or an r2modman profile.
#[tauri::command]
pub(crate) async fn file_clashes(app: AppHandle, game_id: String) -> CmdResult<Vec<mo2::Overlap>> {
    let g = find_any_game(&app.state::<Hub>(), &game_id)?;
    blocking(move || {
        if g.source == crate::models::SourceKind::R2modman {
            return Ok(r2modman::plugins_dir(&g)
                .map(|p| crate::clashes::r2modman(&p))
                .unwrap_or_default());
        }
        let dir = g.install_dir.ok_or("The game isn't installed.")?;
        crate::clashes::vortex(Path::new(&dir))
            .ok_or_else(|| "Vortex hasn't deployed mods for this game yet.".to_string())
    })
    .await
}

/// Open LOOT on this game (LOOT does the sorting; it asks before saving).
#[tauri::command]
pub(crate) fn loot_open(app: AppHandle, game_id: String) -> CmdResult<()> {
    let g = find_any_game(&app.state::<Hub>(), &game_id)?;
    let game = bethesda::by_steam(&g.native_id)
        .ok_or_else(|| err("NOT_FOUND", "LOOT doesn't support this game."))?;
    launch_tool(
        &app.state::<Hub>(),
        "loot",
        &[format!("--game={}", game.loot[0])],
    )
    .map(|_| ())
}

/// Nexus updates for a Mod Organizer profile: what Mod Organizer already noted, plus a
/// fresh look on Nexus for mods changed in the last month (needs your Nexus key).
#[tauri::command]
pub(crate) async fn mo2_nexus_updates(
    app: AppHandle,
    dir: String,
    profile: String,
) -> CmdResult<Vec<modupdates::ModUpdate>> {
    let inst = instance(&app, &dir)?;
    blocking(move || {
        let on: Vec<String> = mo2::modlist(&inst, &profile)
            .into_iter()
            .filter(|m| m.1)
            .map(|m| m.0)
            .collect();
        let mods = mo2::nexus_mods(Path::new(&inst.mods_dir), &on);
        let key = secrets::get("nexus");
        Ok(modupdates::nexus_updates(&mods, key.as_deref()))
    })
    .await
}

/// Pick the .wabbajack file a setup came from, to follow its install.
#[tauri::command]
pub(crate) async fn wabbajack_pick(
    app: AppHandle,
    dir: String,
) -> CmdResult<Option<mo2::WabbajackProgress>> {
    let _ = instance(&app, &dir)?;
    let picked = app
        .dialog()
        .file()
        .set_title("Pick the list's .wabbajack file")
        .add_filter("Wabbajack list", &["wabbajack"])
        .blocking_pick_file();
    let Some(p) = picked.and_then(|p| p.into_path().ok()) else {
        return Ok(None);
    };
    let file = p.display().to_string();
    app.state::<Hub>().update(|c| {
        c.modorganizer.wabbajack.insert(dir.clone(), file);
    })?;
    wabbajack_progress(app, dir).await
}

/// How far a Wabbajack install has got: archives downloaded and files in place.
#[tauri::command]
pub(crate) async fn wabbajack_progress(
    app: AppHandle,
    dir: String,
) -> CmdResult<Option<mo2::WabbajackProgress>> {
    let Some(file) = app
        .state::<Hub>()
        .cfg()
        .modorganizer
        .wabbajack
        .get(&dir)
        .cloned()
    else {
        return Ok(None);
    };
    let inst = instance(&app, &dir)?;
    blocking(move || {
        mo2::wabbajack_progress(
            Path::new(&file),
            Path::new(&inst.dir),
            Path::new(&inst.downloads_dir),
        )
        .map(Some)
    })
    .await
}
