//! Your Steam screenshots: Steam keeps them in
//! userdata/<account>/760/remote/<appid>/screenshots, with small copies in a
//! thumbnails folder next to them. The hub only reads them, except that you can
//! send one to the Recycle Bin from the viewer.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Shot {
    pub path: String,
    pub thumb: Option<String>,
    /// Unix seconds (file time).
    pub taken: i64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ShotGroup {
    pub app_id: String,
    /// Filled in by the caller from the library (empty if unknown).
    pub title: String,
    pub game_id: Option<String>,
    pub dir: String,
    pub shots: Vec<Shot>,
}

const MAX_PER_GAME: usize = 500;

fn is_image(p: &Path) -> bool {
    matches!(
        p.extension()
            .and_then(|e| e.to_str())
            .map(str::to_ascii_lowercase)
            .as_deref(),
        Some("jpg" | "jpeg" | "png")
    )
}

fn mtime(p: &Path) -> i64 {
    fs::metadata(p)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Screenshot folders under one Steam account, newest game first.
pub fn scan(steam_root: &Path, account: &str) -> Vec<ShotGroup> {
    let base = steam_root.join("userdata").join(account).join("760/remote");
    let Ok(rd) = fs::read_dir(&base) else {
        return Vec::new();
    };
    let mut groups: Vec<ShotGroup> = rd
        .flatten()
        .filter_map(|e| {
            let app_id = e.file_name().to_string_lossy().to_string();
            if !app_id.chars().all(|c| c.is_ascii_digit()) {
                return None;
            }
            let dir: PathBuf = e.path().join("screenshots");
            let mut shots: Vec<Shot> = fs::read_dir(&dir)
                .ok()?
                .flatten()
                .map(|f| f.path())
                .filter(|p| p.is_file() && is_image(p))
                .map(|p| {
                    let thumb = p
                        .file_name()
                        .map(|n| dir.join("thumbnails").join(n))
                        .filter(|t| t.is_file());
                    Shot {
                        taken: mtime(&p),
                        path: p.display().to_string(),
                        thumb: thumb.map(|t| t.display().to_string()),
                    }
                })
                .collect();
            if shots.is_empty() {
                return None;
            }
            shots.sort_by_key(|s| std::cmp::Reverse(s.taken));
            shots.truncate(MAX_PER_GAME);
            Some(ShotGroup {
                app_id,
                title: String::new(),
                game_id: None,
                dir: dir.display().to_string(),
                shots,
            })
        })
        .collect();
    groups.sort_by_key(|g| std::cmp::Reverse(g.shots[0].taken));
    groups
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_shots_and_thumbs() {
        let t = tempfile::tempdir().unwrap();
        let d = t.path().join("userdata/42/760/remote/294100/screenshots");
        fs::create_dir_all(d.join("thumbnails")).unwrap();
        fs::write(d.join("a.jpg"), b"x").unwrap();
        fs::write(d.join("thumbnails/a.jpg"), b"x").unwrap();
        fs::write(d.join("notes.txt"), b"x").unwrap();
        fs::create_dir_all(t.path().join("userdata/42/760/remote/7/screenshots")).unwrap();
        let g = scan(t.path(), "42");
        assert_eq!(g.len(), 1);
        assert_eq!(g[0].app_id, "294100");
        assert_eq!(g[0].shots.len(), 1);
        assert!(g[0].shots[0].thumb.is_some());
    }
}

/// A real Steam screenshot file (no tricks like `..`), plus its thumbnail if there is one.
pub fn check(path: &str) -> Option<(PathBuf, Option<PathBuf>)> {
    let p = fs::canonicalize(path).ok()?;
    if !p.is_file() || !is_image(&p) {
        return None;
    }
    let dir = p.parent()?;
    let app = dir.parent()?;
    let remote = app.parent()?;
    let ok = dir.file_name()? == "screenshots"
        && app
            .file_name()?
            .to_str()?
            .bytes()
            .all(|b| b.is_ascii_digit())
        && remote.file_name()? == "remote"
        && remote.parent()?.file_name()? == "760";
    if !ok {
        return None;
    }
    let thumb = dir.join("thumbnails").join(p.file_name()?);
    Some((p.clone(), thumb.is_file().then_some(thumb)))
}

#[cfg(test)]
mod check_tests {
    #[test]
    fn only_steam_screenshots_pass() {
        let t = tempfile::tempdir().unwrap();
        let dir = t.path().join("userdata/1/760/remote/570/screenshots");
        std::fs::create_dir_all(dir.join("thumbnails")).unwrap();
        std::fs::write(dir.join("a.jpg"), "x").unwrap();
        std::fs::write(dir.join("thumbnails/a.jpg"), "x").unwrap();
        std::fs::write(t.path().join("b.jpg"), "x").unwrap();
        let (_, thumb) = super::check(dir.join("a.jpg").to_str().unwrap()).unwrap();
        assert!(thumb.is_some());
        assert!(super::check(t.path().join("b.jpg").to_str().unwrap()).is_none());
        let sneaky = dir.join("../../../../../../b.jpg");
        assert!(super::check(sneaky.to_str().unwrap()).is_none());
    }
}
