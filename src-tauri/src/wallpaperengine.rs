//! Wallpaper Engine (Steam app 431960): list the wallpapers you have, read-only, so a
//! video wallpaper can be the hub's background. Scene and web wallpapers need Wallpaper
//! Engine itself to draw them; for those the hub's see-through window shows your desktop.

use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Wallpaper {
    pub id: String,
    pub title: String,
    /// video | scene | web | application (only video plays in the hub)
    pub kind: String,
    /// The video file, for video wallpapers.
    pub file: Option<String>,
    pub preview: Option<String>,
}

const VIDEO: [&str; 3] = ["mp4", "webm", "m4v"];

/// Folders that hold one wallpaper each: Workshop downloads plus your own and the built-in projects.
pub fn roots(steam_libraries: &[PathBuf]) -> Vec<PathBuf> {
    steam_libraries
        .iter()
        .flat_map(|lib| {
            let apps = lib.join("steamapps");
            [
                apps.join("workshop").join("content").join("431960"),
                apps.join("common")
                    .join("wallpaper_engine")
                    .join("projects")
                    .join("myprojects"),
                apps.join("common")
                    .join("wallpaper_engine")
                    .join("projects")
                    .join("defaultprojects"),
            ]
        })
        .filter(|p| p.is_dir())
        .collect()
}

pub fn list(roots: &[PathBuf]) -> Vec<Wallpaper> {
    let mut out: Vec<Wallpaper> = roots
        .iter()
        .filter_map(|r| std::fs::read_dir(r).ok())
        .flatten()
        .flatten()
        .filter_map(|e| read(&e.path()))
        .take(2000)
        .collect();
    out.sort_by_key(|w| w.title.to_lowercase());
    out
}

fn read(dir: &Path) -> Option<Wallpaper> {
    let path = dir.join("project.json");
    if std::fs::metadata(&path).ok()?.len() > 1024 * 1024 {
        return None;
    }
    let v: Value = serde_json::from_str(&std::fs::read_to_string(&path).ok()?).ok()?;
    parse(dir, &v)
}

fn parse(dir: &Path, v: &Value) -> Option<Wallpaper> {
    let s = |k: &str| {
        v.get(k)
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string()
    };
    // A file name from the project, kept inside its own folder.
    let inside = |name: String| {
        let p = Path::new(&name);
        (!name.is_empty()
            && p.components()
                .all(|c| matches!(c, std::path::Component::Normal(_))))
        .then(|| dir.join(p))
        .filter(|p| p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
    };
    let file = inside(s("file"));
    let mut kind = s("type").to_lowercase();
    let is_video = file.as_deref().is_some_and(|f| {
        Path::new(f)
            .extension()
            .is_some_and(|e| VIDEO.contains(&e.to_string_lossy().to_lowercase().as_str()))
    });
    if kind.is_empty() && is_video {
        kind = "video".into();
    }
    Some(Wallpaper {
        id: dir.file_name()?.to_string_lossy().into_owned(),
        title: Some(s("title"))
            .filter(|t| !t.is_empty())
            .unwrap_or_else(|| "Untitled".into()),
        file: if kind == "video" && is_video {
            file
        } else {
            None
        },
        preview: inside(s("preview")),
        kind,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_video_and_scene_projects() {
        let base = std::env::temp_dir().join(format!("rh-we-{}", std::process::id()));
        let (a, b) = (base.join("111"), base.join("222"));
        std::fs::create_dir_all(&a).unwrap();
        std::fs::create_dir_all(&b).unwrap();
        std::fs::write(
            a.join("project.json"),
            r#"{"title":"Rain city","type":"Video","file":"rain.mp4","preview":"preview.gif"}"#,
        )
        .unwrap();
        std::fs::write(a.join("rain.mp4"), b"x").unwrap();
        std::fs::write(a.join("preview.gif"), b"x").unwrap();
        std::fs::write(
            b.join("project.json"),
            r#"{"title":"Gears","type":"scene","file":"../../evil.mp4"}"#,
        )
        .unwrap();
        let w = list(std::slice::from_ref(&base));
        std::fs::remove_dir_all(&base).ok();
        assert_eq!(w.len(), 2);
        assert_eq!(
            (w[0].title.as_str(), w[0].kind.as_str()),
            ("Gears", "scene")
        );
        assert!(w[0].file.is_none());
        assert_eq!(w[1].kind, "video");
        assert!(w[1].file.as_deref().unwrap().ends_with("rain.mp4"));
        assert!(w[1].preview.is_some());
    }
}
