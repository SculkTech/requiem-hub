//! Ad and tracker blockers for the built-in browser (Windows only: WebView2
//! can load unpacked Chrome extensions; WebKitGTK on Linux can't).
//!
//! Only the extensions in CATALOG can be added. Each one is fetched from the
//! Chrome Web Store's own download address when you switch it on, unpacked into
//! `<app data>/extensions/<id>/`, and loaded only by the browser panel, which
//! runs in its own profile so the hub's own window never gets extensions.

use serde::Serialize;
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};

pub struct Ext {
    /// Short id used by the app and as the folder name.
    pub id: &'static str,
    pub name: &'static str,
    /// Chrome Web Store id.
    pub store_id: &'static str,
    pub about: &'static str,
}

pub const CATALOG: &[Ext] = &[
    Ext {
        id: "ubol",
        name: "uBlock Origin Lite",
        store_id: "ddkjiahejlhfcafbddmgiahcphecmpfh",
        about: "Blocks ads, trackers and annoyances.",
    },
    Ext {
        id: "privacybadger",
        name: "Privacy Badger",
        store_id: "pkehgijcmpdhfbdbbnkijodmdjhbjlgp",
        about: "Learns to block invisible trackers (by the EFF).",
    },
];

/// Biggest download we accept (uBO Lite is a few MB).
const MAX_BYTES: u64 = 40 * 1024 * 1024;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExtStatus {
    pub id: String,
    pub name: String,
    pub about: String,
    pub installed: bool,
    pub version: Option<String>,
}

pub fn root(app_data: &Path) -> PathBuf {
    app_data.join("extensions")
}

/// The browser panel's own profile folder (kept apart from the hub's window).
#[cfg_attr(not(windows), allow(dead_code))]
pub fn profile_dir(app_data: &Path) -> PathBuf {
    app_data.join("browser-profile")
}

fn find(id: &str) -> Result<&'static Ext, String> {
    CATALOG
        .iter()
        .find(|e| e.id == id)
        .ok_or_else(|| "Unknown extension.".to_string())
}

fn manifest_version(dir: &Path) -> Option<String> {
    let text = fs::read_to_string(dir.join("manifest.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    v.get("version")?.as_str().map(str::to_string)
}

pub fn list(app_data: &Path) -> Vec<ExtStatus> {
    let root = root(app_data);
    CATALOG
        .iter()
        .map(|e| {
            let version = manifest_version(&root.join(e.id));
            ExtStatus {
                id: e.id.into(),
                name: e.name.into(),
                about: e.about.into(),
                installed: version.is_some(),
                version,
            }
        })
        .collect()
}

/// A .crx file is a small signed header followed by a normal zip.
/// CRX3: "Cr24", version 3 (u32 LE), header length (u32 LE), header, zip.
pub fn crx_zip(bytes: &[u8]) -> Result<&[u8], String> {
    if bytes.starts_with(b"PK\x03\x04") {
        return Ok(bytes); // already a plain zip
    }
    if bytes.len() < 12 || &bytes[0..4] != b"Cr24" {
        return Err("The download wasn't an extension package.".into());
    }
    let ver = u32::from_le_bytes(bytes[4..8].try_into().unwrap());
    let start = match ver {
        3 => 12 + u32::from_le_bytes(bytes[8..12].try_into().unwrap()) as usize,
        2 if bytes.len() >= 16 => {
            let k = u32::from_le_bytes(bytes[8..12].try_into().unwrap()) as usize;
            let s = u32::from_le_bytes(bytes[12..16].try_into().unwrap()) as usize;
            16 + k + s
        }
        _ => return Err("Unsupported extension package version.".into()),
    };
    bytes
        .get(start..)
        .filter(|z| z.starts_with(b"PK"))
        .ok_or_else(|| "The extension package is damaged.".into())
}

/// Unpack a zip into `dest` (which must not exist yet). Paths that try to
/// escape the folder are refused.
pub fn unzip(zip_bytes: &[u8], dest: &Path) -> Result<(), String> {
    let mut z = zip::ZipArchive::new(Cursor::new(zip_bytes)).map_err(|e| e.to_string())?;
    let mut total: u64 = 0;
    for i in 0..z.len() {
        let mut f = z.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = f.enclosed_name() else {
            return Err("The extension package has an unsafe file path.".into());
        };
        let out = dest.join(rel);
        if f.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(p) = out.parent() {
            fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        let mut buf = Vec::new();
        (&mut f)
            .take(MAX_BYTES + 1)
            .read_to_end(&mut buf)
            .map_err(|e| e.to_string())?;
        total += buf.len() as u64;
        if total > MAX_BYTES * 4 {
            return Err("The extension package is too big.".into());
        }
        fs::write(&out, buf).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn download(store_id: &str) -> Result<Vec<u8>, String> {
    let url = format!(
        "https://clients2.google.com/service/update2/crx?response=redirect&prodversion=140.0&acceptformat=crx3&x=id%3D{store_id}%26uc"
    );
    let mut resp = ureq::get(&url)
        .call()
        .map_err(|e| format!("Couldn't download it from the Chrome Web Store ({e})"))?;
    resp.body_mut()
        .with_config()
        .limit(MAX_BYTES)
        .read_to_vec()
        .map_err(|e| format!("Download failed ({e})"))
}

/// Download and unpack one extension. Replaces an older copy.
pub fn install(app_data: &Path, id: &str) -> Result<(), String> {
    let ext = find(id)?;
    let bytes = download(ext.store_id)?;
    let zip = crx_zip(&bytes)?;
    let root = root(app_data);
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    // Unpack beside the real folder first, so a half-finished copy is never loaded.
    let tmp = root.join(format!(".{}-new", ext.id));
    let _ = fs::remove_dir_all(&tmp);
    if let Err(e) = unzip(zip, &tmp) {
        let _ = fs::remove_dir_all(&tmp);
        return Err(e);
    }
    if manifest_version(&tmp).is_none() {
        let _ = fs::remove_dir_all(&tmp);
        return Err("The download had no manifest.json.".into());
    }
    let dest = root.join(ext.id);
    let _ = fs::remove_dir_all(&dest);
    fs::rename(&tmp, &dest).map_err(|e| e.to_string())
}

pub fn remove(app_data: &Path, id: &str) -> Result<(), String> {
    let ext = find(id)?;
    let dest = root(app_data).join(ext.id);
    if dest.exists() {
        fs::remove_dir_all(dest).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Folder to hand to the browser panel: only finished, known extensions in it.
/// Leftover temp folders are cleaned so WebView2 never tries to load them.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn panel_dir(app_data: &Path) -> Option<PathBuf> {
    let root = root(app_data);
    let rd = fs::read_dir(&root).ok()?;
    let mut any = false;
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        let known = CATALOG.iter().any(|c| c.id == name);
        if known && manifest_version(&e.path()).is_some() {
            any = true;
        } else {
            let _ = fs::remove_dir_all(e.path());
            let _ = fs::remove_file(e.path());
        }
    }
    any.then_some(root)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn make_zip(files: &[(&str, &str)]) -> Vec<u8> {
        let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (n, body) in files {
            w.start_file(*n, zip::write::SimpleFileOptions::default())
                .unwrap();
            w.write_all(body.as_bytes()).unwrap();
        }
        w.finish().unwrap().into_inner()
    }

    #[test]
    fn strips_crx3_header_and_unpacks() {
        let z = make_zip(&[
            ("manifest.json", r#"{"version":"1.2.3"}"#),
            ("js/a.js", "x"),
        ]);
        let mut crx = b"Cr24".to_vec();
        crx.extend(3u32.to_le_bytes());
        crx.extend(5u32.to_le_bytes());
        crx.extend(b"HEADR");
        crx.extend(&z);
        let inner = crx_zip(&crx).unwrap();
        let t = tempfile::tempdir().unwrap();
        let d = t.path().join("extensions/ubol");
        unzip(inner, &d).unwrap();
        assert_eq!(manifest_version(&d).as_deref(), Some("1.2.3"));
        assert!(d.join("js/a.js").is_file());
        assert_eq!(panel_dir(t.path()), Some(t.path().join("extensions")));
        let l = list(t.path());
        assert!(l.iter().any(|e| e.id == "ubol" && e.installed));
        assert!(l.iter().any(|e| e.id == "privacybadger" && !e.installed));
    }

    #[test]
    fn refuses_junk_and_escapes() {
        assert!(crx_zip(b"hello world!!").is_err());
        let z = make_zip(&[("../evil.txt", "x")]);
        let t = tempfile::tempdir().unwrap();
        assert!(unzip(&z, &t.path().join("x")).is_err());
        assert!(!t.path().join("evil.txt").exists());
    }

    #[test]
    fn panel_dir_cleans_leftovers() {
        let t = tempfile::tempdir().unwrap();
        let r = root(t.path());
        fs::create_dir_all(r.join(".ubol-new")).unwrap();
        fs::create_dir_all(r.join("random")).unwrap();
        assert_eq!(panel_dir(t.path()), None);
        assert!(!r.join(".ubol-new").exists() && !r.join("random").exists());
    }
}
