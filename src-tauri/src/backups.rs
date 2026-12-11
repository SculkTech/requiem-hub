//! Save backups to a folder you pick (say, on your backup drive):
//! - game saves through Ludusavi (it knows where thousands of games keep their saves),
//! - plus extra folders you add (for example a Nolvus or modlist profile), copied as
//!   dated snapshots, keeping the newest few.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BackupReport {
    /// Games Ludusavi backed up (None = Ludusavi wasn't run).
    pub games: Option<u64>,
    pub game_bytes: u64,
    pub folders: u32,
    pub folder_bytes: u64,
    /// The hub's own settings, collections, notes and pictures (None = failed).
    pub hub_bytes: Option<u64>,
    pub warnings: Vec<String>,
}

/// "2026-12-06_17-05-09" for a Unix time (UTC), for snapshot folder names.
pub fn stamp(secs: u64) -> String {
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    // Civil-from-days (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!(
        "{y:04}-{m:02}-{d:02}_{:02}-{:02}-{:02}",
        rem / 3600,
        rem % 3600 / 60,
        rem % 60
    )
}

/// True when `inner` is `outer` or sits inside it (a backup must never copy into itself).
pub fn inside(inner: &Path, outer: &Path) -> bool {
    match (inner.canonicalize(), outer.canonicalize()) {
        (Ok(i), Ok(o)) => i.starts_with(o),
        _ => inner.starts_with(outer),
    }
}

/// Copy a folder tree; returns bytes copied. Links are skipped, not followed.
pub fn copy_tree(from: &Path, to: &Path) -> std::io::Result<u64> {
    std::fs::create_dir_all(to)?;
    let mut bytes = 0;
    for e in std::fs::read_dir(from)?.flatten() {
        let ft = e.file_type()?;
        let dest = to.join(e.file_name());
        if ft.is_dir() {
            bytes += copy_tree(&e.path(), &dest)?;
        } else if ft.is_file() {
            bytes += std::fs::copy(e.path(), &dest)?;
        }
    }
    Ok(bytes)
}

/// Copy one extra folder into `<target>/Folders/<name>/<stamp>/`, then keep only the newest `keep`.
pub fn snapshot(name: &str, src: &Path, target: &Path, keep: u32, now: u64) -> Result<u64, String> {
    if !src.is_dir() {
        return Err(format!("{name}: the folder {} is missing", src.display()));
    }
    if inside(target, src) {
        return Err(format!(
            "{name}: the backup folder is inside this folder, so it was skipped"
        ));
    }
    let base = target.join("Folders").join(name);
    let bytes = copy_tree(src, &base.join(stamp(now))).map_err(|e| format!("{name}: {e}"))?;
    prune(&base, keep);
    Ok(bytes)
}

/// Bytes in a folder and everything under it (links aren't followed).
pub fn dir_size(p: &Path) -> u64 {
    std::fs::read_dir(p)
        .map(|rd| {
            rd.flatten()
                .map(|e| match e.file_type() {
                    Ok(t) if t.is_dir() => dir_size(&e.path()),
                    Ok(t) if t.is_file() => e.metadata().map(|m| m.len()).unwrap_or(0),
                    _ => 0,
                })
                .sum()
        })
        .unwrap_or(0)
}

/// Keep only the newest `keep` dated folders in `base`.
pub fn prune(base: &Path, keep: u32) {
    let mut old: Vec<PathBuf> = std::fs::read_dir(base)
        .map(|rd| {
            rd.flatten()
                .filter(|e| !e.file_name().to_string_lossy().starts_with('.'))
                .map(|e| e.path())
                .filter(|p| p.is_dir())
                .collect()
        })
        .unwrap_or_default();
    old.sort(); // names are dates, so this is oldest first
    let extra = old.len().saturating_sub(keep as usize);
    for p in old.into_iter().take(extra) {
        let _ = std::fs::remove_dir_all(p);
    }
}

/// Run `ludusavi backup --force --api --path <dir>` with no console window and read its summary.
pub fn ludusavi(mut cmd: Command, dir: &Path) -> Result<(u64, u64), String> {
    cmd.args(["backup", "--force", "--api", "--path"]).arg(dir);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let out = crate::tools::host(cmd)
        .output()
        .map_err(|e| format!("Couldn't start Ludusavi: {e}"))?;
    parse_ludusavi(&String::from_utf8_lossy(&out.stdout)).ok_or_else(|| {
        let err = String::from_utf8_lossy(&out.stderr);
        format!(
            "Ludusavi didn't finish: {}",
            err.lines().last().unwrap_or("no details")
        )
    })
}

/// (games processed, bytes processed) from Ludusavi's `--api` JSON.
pub fn parse_ludusavi(json: &str) -> Option<(u64, u64)> {
    let v: serde_json::Value = serde_json::from_str(json.trim()).ok()?;
    let o = v.get("overall")?;
    Some((
        o.get("processedGames")?.as_u64()?,
        o.get("processedBytes")
            .and_then(|b| b.as_u64())
            .unwrap_or(0),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_for_folder_names() {
        assert_eq!(stamp(0), "1970-01-01_00-00-00");
        assert_eq!(stamp(1_796_605_509), "2026-12-07_01-05-09");
    }

    #[test]
    fn reads_ludusavi_summary() {
        let j = r#"{"overall":{"totalGames":40,"totalBytes":900,"processedGames":38,"processedBytes":850},"games":{}}"#;
        assert_eq!(parse_ludusavi(j), Some((38, 850)));
        assert_eq!(parse_ludusavi("oops"), None);
    }

    #[test]
    fn snapshots_and_keeps_the_newest() {
        let t = tempfile::tempdir().unwrap();
        let src = t.path().join("Saves");
        std::fs::create_dir_all(src.join("sub")).unwrap();
        std::fs::write(src.join("sub/a.sav"), "1234").unwrap();
        let target = t.path().join("Backup");
        for i in 0..4 {
            assert_eq!(
                snapshot("Nolvus", &src, &target, 2, 1_000_000 + i).unwrap(),
                4
            );
        }
        let kept = std::fs::read_dir(target.join("Folders/Nolvus"))
            .unwrap()
            .count();
        assert_eq!(kept, 2);
        // A backup folder inside the source is refused.
        assert!(snapshot("Self", &src, &src.join("b"), 2, 1).is_err());
    }
}
