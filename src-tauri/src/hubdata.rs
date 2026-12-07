//! The hub's own small data (collections, notes, goals, price alerts, friend
//! favourites, profile names...) in one JSON file, a backup of the hub's
//! settings, and "last working mod setup" snapshots of mod profiles.

use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};

/// Biggest the whole store may get (it's notes and lists, not files).
const MAX_BYTES: usize = 4 * 1024 * 1024;
/// Keys the page may use: letters, digits, '.', '_' and '-'.
fn key_ok(k: &str) -> bool {
    !k.is_empty()
        && k.len() <= 64
        && k.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

pub fn path(app_data: &Path) -> PathBuf {
    app_data.join("userdata.json")
}

pub fn load(app_data: &Path) -> Map<String, Value> {
    fs::read_to_string(path(app_data))
        .ok()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default()
}

/// Set one key (null removes it). Written to a temp file first so a crash never leaves half a file.
pub fn set(app_data: &Path, key: &str, value: Value) -> Result<(), String> {
    if !key_ok(key) {
        return Err("Bad key.".into());
    }
    let mut all = load(app_data);
    if value.is_null() {
        all.remove(key);
    } else {
        all.insert(key.to_string(), value);
    }
    let text = serde_json::to_string(&Value::Object(all)).map_err(|e| e.to_string())?;
    if text.len() > MAX_BYTES {
        return Err("That's more than the hub keeps (4 MB of notes and lists).".into());
    }
    fs::create_dir_all(app_data).map_err(|e| e.to_string())?;
    let tmp = app_data.join("userdata.json.tmp");
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path(app_data)).map_err(|e| e.to_string())
}

/// Copy the hub's settings (config.toml, userdata.json, your custom art) into
/// `<target>/Requiem Hub/<stamp>/`, keeping the newest `keep`. Returns bytes copied.
pub fn backup_settings(
    config_path: &Path,
    app_data: &Path,
    target: &Path,
    keep: u32,
    now: u64,
) -> Result<u64, String> {
    let base = target.join("Requiem Hub");
    let dest = base.join(crate::backups::stamp(now));
    fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
    let mut bytes = 0;
    for f in [config_path.to_path_buf(), path(app_data)] {
        if f.is_file() {
            bytes += fs::copy(&f, dest.join(f.file_name().unwrap_or_default()))
                .map_err(|e| e.to_string())?;
        }
    }
    let art = app_data.join("art");
    if art.is_dir() {
        bytes += crate::backups::copy_tree(&art, &dest.join("art")).map_err(|e| e.to_string())?;
    }
    crate::backups::prune(&base, keep.max(1));
    Ok(bytes)
}

/// Hub settings backups in `<target>/Requiem Hub/`, newest first.
pub fn list_settings_backups(target: &Path) -> Vec<String> {
    let mut out: Vec<String> = fs::read_dir(target.join("Requiem Hub"))
        .map(|rd| {
            rd.flatten()
                .filter(|e| {
                    e.path().join("userdata.json").is_file()
                        || e.path().join("config.toml").is_file()
                })
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default();
    out.sort();
    out.reverse();
    out
}

/// Put a settings backup back: config.toml, userdata.json and your pictures. What's there
/// now is first copied to `<app_data>/before-restore` so a wrong pick can be undone by hand.
pub fn restore_settings(
    target: &Path,
    name: &str,
    config_path: &Path,
    app_data: &Path,
) -> Result<(), String> {
    if name.is_empty()
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
    {
        return Err("That backup name isn't valid.".into());
    }
    restore_from(
        &target.join("Requiem Hub").join(name),
        config_path,
        app_data,
    )
}

/// The newest hub backup in a folder you picked: the backup itself, its "Requiem Hub"
/// folder, or the drive/folder that holds that.
pub fn find_backup(picked: &Path) -> Option<PathBuf> {
    let is_backup = |d: &Path| d.join("userdata.json").is_file() || d.join("config.toml").is_file();
    if is_backup(picked) {
        return Some(picked.to_path_buf());
    }
    [picked.join("Requiem Hub"), picked.to_path_buf()]
        .into_iter()
        .find_map(|base| {
            let mut v: Vec<PathBuf> = fs::read_dir(&base)
                .ok()?
                .flatten()
                .map(|e| e.path())
                .filter(|p| is_backup(p))
                .collect();
            v.sort();
            v.pop()
        })
}

/// Put back the backup in `from` (see `restore_settings`).
pub fn restore_from(from: &Path, config_path: &Path, app_data: &Path) -> Result<(), String> {
    if !from.is_dir() {
        return Err("That backup isn't there any more (is the drive plugged in?).".into());
    }
    let safe = app_data.join("before-restore");
    let _ = fs::remove_dir_all(&safe);
    fs::create_dir_all(&safe).map_err(|e| e.to_string())?;
    for f in [config_path.to_path_buf(), path(app_data)] {
        if f.is_file() {
            fs::copy(&f, safe.join(f.file_name().unwrap_or_default()))
                .map_err(|e| e.to_string())?;
        }
    }
    let art = app_data.join("art");
    if art.is_dir() {
        crate::backups::copy_tree(&art, &safe.join("art")).map_err(|e| e.to_string())?;
    }
    if let Some(dir) = config_path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::create_dir_all(app_data).map_err(|e| e.to_string())?;
    if from.join("config.toml").is_file() {
        fs::copy(from.join("config.toml"), config_path).map_err(|e| e.to_string())?;
    }
    if from.join("userdata.json").is_file() {
        fs::copy(from.join("userdata.json"), path(app_data)).map_err(|e| e.to_string())?;
    }
    if from.join("art").is_dir() {
        let _ = fs::remove_dir_all(&art);
        crate::backups::copy_tree(&from.join("art"), &art).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// ---------- mod setup snapshots ----------

/// What a snapshot holds for each kind of profile (folders/files relative to the profile).
/// r2modman: the whole profile (mods, configs, mods.yml). CurseForge: the pack's mods,
/// configs and instance file, never worlds, screenshots or logs.
pub fn snapshot_parts(kind: &str) -> Option<&'static [&'static str]> {
    match kind {
        "r2modman" => Some(&["*"]),
        "curseforge" => Some(&[
            "minecraftinstance.json",
            "mods",
            "config",
            "defaultconfigs",
            "kubejs",
            "scripts",
            "options.txt",
        ]),
        _ => None,
    }
}

fn safe_name(id: &str) -> String {
    id.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

pub fn snapshots_dir(app_data: &Path, game_id: &str) -> PathBuf {
    app_data.join("mod-snapshots").join(safe_name(game_id))
}

/// Dated snapshot names, newest first.
pub fn snapshot_list(app_data: &Path, game_id: &str) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(snapshots_dir(app_data, game_id))
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().is_dir())
                .map(|e| e.file_name().to_string_lossy().to_string())
                .filter(|n| !n.starts_with('.'))
                .collect()
        })
        .unwrap_or_default();
    v.sort();
    v.reverse();
    v
}

fn copy_parts(parts: &[&str], from: &Path, to: &Path) -> Result<u64, String> {
    fs::create_dir_all(to).map_err(|e| e.to_string())?;
    if parts == ["*"] {
        return crate::backups::copy_tree(from, to).map_err(|e| e.to_string());
    }
    let mut bytes = 0;
    for p in parts {
        let src = from.join(p);
        if src.is_dir() {
            bytes += crate::backups::copy_tree(&src, &to.join(p)).map_err(|e| e.to_string())?;
        } else if src.is_file() {
            bytes += fs::copy(&src, to.join(p)).map_err(|e| e.to_string())?;
        }
    }
    Ok(bytes)
}

/// Save the profile as it is now; keeps the newest 5. Returns the snapshot name.
pub fn snapshot_take(
    app_data: &Path,
    game_id: &str,
    kind: &str,
    profile: &Path,
    now: u64,
) -> Result<String, String> {
    let name = take(app_data, game_id, kind, profile, now)?;
    crate::backups::prune(&snapshots_dir(app_data, game_id), KEEP_SNAPSHOTS);
    Ok(name)
}

const KEEP_SNAPSHOTS: u32 = 5;

fn take(
    app_data: &Path,
    game_id: &str,
    kind: &str,
    profile: &Path,
    now: u64,
) -> Result<String, String> {
    let parts =
        snapshot_parts(kind).ok_or("Snapshots work for r2modman profiles and CurseForge packs.")?;
    if !profile.is_dir() {
        return Err("The profile folder is missing.".into());
    }
    let base = snapshots_dir(app_data, game_id);
    let mut name = crate::backups::stamp(now);
    let mut n = 2;
    while base.join(&name).exists() {
        name = format!("{}-{n}", crate::backups::stamp(now));
        n += 1;
    }
    let tmp = base.join(format!(".{name}"));
    let _ = fs::remove_dir_all(&tmp);
    if let Err(e) = copy_parts(parts, profile, &tmp) {
        let _ = fs::remove_dir_all(&tmp);
        return Err(e);
    }
    fs::rename(&tmp, base.join(&name)).map_err(|e| e.to_string())?;
    Ok(name)
}

/// Put a snapshot back. What's there now is saved first (as its own snapshot), so a
/// restore can itself be undone. Only the snapshot's parts are replaced.
pub fn snapshot_restore(
    app_data: &Path,
    game_id: &str,
    kind: &str,
    profile: &Path,
    name: &str,
    now: u64,
) -> Result<(), String> {
    let parts =
        snapshot_parts(kind).ok_or("Snapshots work for r2modman profiles and CurseForge packs.")?;
    if name.contains(['/', '\\']) || name.starts_with('.') || name.contains("..") {
        return Err("Bad snapshot name.".into());
    }
    let snap = snapshots_dir(app_data, game_id).join(name);
    if !snap.is_dir() {
        return Err("That snapshot is gone.".into());
    }
    // Save what's there now; prune only after the restore so the chosen snapshot survives.
    take(app_data, game_id, kind, profile, now)?;
    put_back(parts, profile, &snap)?;
    crate::backups::prune(&snapshots_dir(app_data, game_id), KEEP_SNAPSHOTS + 1);
    Ok(())
}

/// Replace the snapshot's parts of `profile` with the copy in `from`.
fn put_back(parts: &[&str], profile: &Path, from: &Path) -> Result<(), String> {
    if parts == ["*"] {
        // Whole profile: clear it, then copy the saved one in.
        for e in fs::read_dir(profile).map_err(|e| e.to_string())?.flatten() {
            let p = e.path();
            let r = if p.is_dir() {
                fs::remove_dir_all(&p)
            } else {
                fs::remove_file(&p)
            };
            r.map_err(|e| {
                format!(
                    "Couldn't clear {}: {e} (is the game or mod manager running?)",
                    p.display()
                )
            })?;
        }
    } else {
        for p in parts {
            let cur = profile.join(p);
            if cur.is_dir() {
                fs::remove_dir_all(&cur)
                    .map_err(|e| format!("Couldn't replace {p}: {e} (is the game running?)"))?;
            } else if cur.is_file() {
                fs::remove_file(&cur).map_err(|e| format!("Couldn't replace {p}: {e}"))?;
            }
        }
    }
    crate::backups::copy_tree(from, profile).map_err(|e| e.to_string())?;
    Ok(())
}

// ---------- named mod profiles ----------
// A profile is a named copy of a setup ("Co-op", "Vanilla+") that is never pruned.
// Switching saves the current setup as a dated snapshot first, so it can be undone.

pub fn profiles_dir(app_data: &Path, game_id: &str) -> PathBuf {
    app_data.join("mod-profiles").join(safe_name(game_id))
}

/// A profile name has to work as a folder name on every system.
pub fn profile_name_ok(name: &str) -> bool {
    let n = name.trim();
    !n.is_empty()
        && n == name
        && n.chars().count() <= 60
        && !n.starts_with('.')
        && !n.contains("..")
        && !n
            .chars()
            .any(|c| c.is_control() || r#"/\:*?"<>|"#.contains(c))
}

/// Profile names, A to Z.
pub fn profile_list(app_data: &Path, game_id: &str) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(profiles_dir(app_data, game_id))
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().is_dir())
                .map(|e| e.file_name().to_string_lossy().to_string())
                .filter(|n| !n.starts_with('.'))
                .collect()
        })
        .unwrap_or_default();
    v.sort_by_key(|n| n.to_lowercase());
    v
}

/// Save the current setup under `name` (replaces a profile with the same name).
pub fn profile_save(
    app_data: &Path,
    game_id: &str,
    kind: &str,
    profile: &Path,
    name: &str,
) -> Result<(), String> {
    let parts =
        snapshot_parts(kind).ok_or("Profiles work for r2modman profiles and CurseForge packs.")?;
    if !profile_name_ok(name) {
        return Err("Pick a shorter name without / \\ : * ? \" < > |".into());
    }
    if !profile.is_dir() {
        return Err("The profile folder is missing.".into());
    }
    let base = profiles_dir(app_data, game_id);
    let tmp = base.join(format!(".{name}.new"));
    let _ = fs::remove_dir_all(&tmp);
    if let Err(e) = copy_parts(parts, profile, &tmp) {
        let _ = fs::remove_dir_all(&tmp);
        return Err(e);
    }
    let dst = base.join(name);
    let _ = fs::remove_dir_all(&dst);
    fs::rename(&tmp, &dst).map_err(|e| e.to_string())
}

/// Switch to a saved profile. The current setup is saved as a dated snapshot first.
pub fn profile_switch(
    app_data: &Path,
    game_id: &str,
    kind: &str,
    profile: &Path,
    name: &str,
    now: u64,
) -> Result<(), String> {
    let parts =
        snapshot_parts(kind).ok_or("Profiles work for r2modman profiles and CurseForge packs.")?;
    if !profile_name_ok(name) {
        return Err("Bad profile name.".into());
    }
    let src = profiles_dir(app_data, game_id).join(name);
    if !src.is_dir() {
        return Err("That profile is gone.".into());
    }
    snapshot_take(app_data, game_id, kind, profile, now)?;
    put_back(parts, profile, &src)
}

pub fn profile_delete(app_data: &Path, game_id: &str, name: &str) -> Result<(), String> {
    if !profile_name_ok(name) {
        return Err("Bad profile name.".into());
    }
    let p = profiles_dir(app_data, game_id).join(name);
    if p.is_dir() {
        fs::remove_dir_all(p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_newest_backup_from_any_level() {
        let t = tempfile::tempdir().unwrap();
        for n in ["2026-01-01_10-00-00", "2026-12-01_10-00-00"] {
            let d = t.path().join("Requiem Hub").join(n);
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("userdata.json"), "{}").unwrap();
        }
        let newest = t.path().join("Requiem Hub/2026-12-01_10-00-00");
        assert_eq!(find_backup(t.path()), Some(newest.clone()));
        assert_eq!(
            find_backup(&t.path().join("Requiem Hub")),
            Some(newest.clone())
        );
        assert_eq!(find_backup(&newest), Some(newest));
        assert_eq!(find_backup(&t.path().join("nope")), None);
    }

    #[test]
    fn restores_a_settings_backup_and_keeps_the_old_one() {
        let base = std::env::temp_dir().join(format!("rh-restore-{}", std::process::id()));
        let (data, target) = (base.join("data"), base.join("drive"));
        fs::create_dir_all(data.join("art")).unwrap();
        let cfg = base.join("config.toml");
        fs::write(&cfg, "old = 1").unwrap();
        fs::write(path(&data), r#"{"tags":{}}"#).unwrap();
        fs::write(data.join("art").join("old.png"), b"o").unwrap();
        let b = target.join("Requiem Hub").join("2026-12-07_10-00-00");
        fs::create_dir_all(b.join("art")).unwrap();
        fs::write(b.join("config.toml"), "new = 1").unwrap();
        fs::write(b.join("userdata.json"), r#"{"tags":{"a":["co-op"]}}"#).unwrap();
        fs::write(b.join("art").join("new.png"), b"n").unwrap();
        assert_eq!(
            list_settings_backups(&target),
            vec!["2026-12-07_10-00-00".to_string()]
        );
        assert!(restore_settings(&target, "../x", &cfg, &data).is_err());
        restore_settings(&target, "2026-12-07_10-00-00", &cfg, &data).unwrap();
        assert_eq!(fs::read_to_string(&cfg).unwrap(), "new = 1");
        assert!(load(&data).contains_key("tags"));
        assert!(data.join("art/new.png").is_file() && !data.join("art/old.png").exists());
        assert_eq!(
            fs::read_to_string(data.join("before-restore/config.toml")).unwrap(),
            "old = 1"
        );
        assert!(data.join("before-restore/art/old.png").is_file());
        fs::remove_dir_all(&base).ok();
    }

    #[test]
    fn store_set_and_remove() {
        let t = tempfile::tempdir().unwrap();
        set(t.path(), "notes", serde_json::json!({"steam:1":"hi"})).unwrap();
        assert_eq!(load(t.path())["notes"]["steam:1"], "hi");
        set(t.path(), "notes", Value::Null).unwrap();
        assert!(load(t.path()).get("notes").is_none());
        assert!(set(t.path(), "../x", Value::Bool(true)).is_err());
    }

    #[test]
    fn snapshot_and_restore_curseforge() {
        let t = tempfile::tempdir().unwrap();
        let data = t.path().join("data");
        let pack = t.path().join("pack");
        fs::create_dir_all(pack.join("mods")).unwrap();
        fs::create_dir_all(pack.join("saves/world")).unwrap();
        fs::write(pack.join("mods/a.jar"), "v1").unwrap();
        fs::write(pack.join("saves/world/level.dat"), "keep").unwrap();
        let n = snapshot_take(&data, "curseforge:Pack", "curseforge", &pack, 1_000).unwrap();
        // Break the pack, then restore.
        fs::write(pack.join("mods/a.jar"), "v2-broken").unwrap();
        fs::write(pack.join("mods/b.jar"), "new").unwrap();
        snapshot_restore(&data, "curseforge:Pack", "curseforge", &pack, &n, 2_000).unwrap();
        assert_eq!(fs::read_to_string(pack.join("mods/a.jar")).unwrap(), "v1");
        assert!(!pack.join("mods/b.jar").exists());
        assert_eq!(
            fs::read_to_string(pack.join("saves/world/level.dat")).unwrap(),
            "keep"
        );
        // The broken state was saved before restoring.
        assert_eq!(snapshot_list(&data, "curseforge:Pack").len(), 2);
        assert!(
            snapshot_restore(&data, "curseforge:Pack", "curseforge", &pack, "../x", 3_000).is_err()
        );
    }

    #[test]
    fn named_profiles_save_switch_and_delete() {
        let root = std::env::temp_dir().join(format!("rh-prof-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let data = root.join("data");
        let prof = root.join("profile");
        fs::create_dir_all(prof.join("BepInEx/plugins")).unwrap();
        fs::write(prof.join("BepInEx/plugins/a.dll"), "a").unwrap();
        profile_save(&data, "r2:x", "r2modman", &prof, "Co-op").unwrap();
        fs::remove_file(prof.join("BepInEx/plugins/a.dll")).unwrap();
        fs::write(prof.join("BepInEx/plugins/b.dll"), "b").unwrap();
        assert_eq!(profile_list(&data, "r2:x"), vec!["Co-op"]);
        profile_switch(&data, "r2:x", "r2modman", &prof, "Co-op", 1_700_000_000).unwrap();
        assert!(prof.join("BepInEx/plugins/a.dll").exists());
        assert!(!prof.join("BepInEx/plugins/b.dll").exists());
        assert_eq!(
            snapshot_list(&data, "r2:x").len(),
            1,
            "old setup kept as a snapshot"
        );
        assert!(profile_save(&data, "r2:x", "r2modman", &prof, "../evil").is_err());
        profile_delete(&data, "r2:x", "Co-op").unwrap();
        assert!(profile_list(&data, "r2:x").is_empty());
        let _ = fs::remove_dir_all(&root);
    }
}
