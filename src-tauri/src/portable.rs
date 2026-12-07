//! Portable mode: with a file named `portable.txt` next to the program, everything the
//! hub keeps (settings, data, web sign-ins) lives in a "Requiem Hub Data" folder beside
//! it, so the hub runs from a USB stick or another drive with nothing installed.
//! (Saved API keys still go to the computer's password store.)

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

static ROOT: OnceLock<Option<PathBuf>> = OnceLock::new();

/// The portable data folder, if this copy is portable.
pub fn root() -> Option<&'static Path> {
    ROOT.get_or_init(|| {
        let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
        dir.join("portable.txt")
            .is_file()
            .then(|| dir.join("Requiem Hub Data"))
    })
    .as_deref()
}

/// Where web pages keep their data (sign-ins, cookies) in portable mode.
pub fn webview_dir() -> Option<PathBuf> {
    root().map(|r| r.join("webview"))
}

/// Point a webview at the portable folder (no change when installed normally).
pub fn with_data_dir<R: tauri::Runtime>(b: tauri::WebviewBuilder<R>) -> tauri::WebviewBuilder<R> {
    match webview_dir() {
        Some(d) => b.data_directory(d),
        None => b,
    }
}
