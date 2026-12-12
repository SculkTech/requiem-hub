//! Commands the hub's UI can call, grouped by screen.

mod art;
mod backups;
mod browser;
mod custom;
mod gallery;
mod hubdata;
mod library;
mod look;
mod market;
mod modorganizer;
mod mods;
mod music;
mod selfupdate;
mod setup;
mod steam;
mod tools;
mod updates;
mod window;

pub(crate) use art::*;
pub(crate) use backups::*;
pub(crate) use browser::*;
pub(crate) use custom::*;
pub(crate) use gallery::*;
pub(crate) use hubdata::*;
pub(crate) use library::*;
pub(crate) use look::*;
pub(crate) use market::*;
pub(crate) use modorganizer::*;
pub(crate) use mods::*;
pub(crate) use music::*;
pub(crate) use selfupdate::*;
pub(crate) use setup::*;
pub(crate) use steam::*;
pub(crate) use tools::*;
pub(crate) use updates::*;
pub(crate) use window::*;

/// Run slow file or network work off the UI thread; its error becomes `code`.
pub(crate) async fn blocking_as<T: Send + 'static>(
    code: &'static str,
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> crate::CmdResult<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| crate::err("IO", e.to_string()))?
        .map_err(|e| crate::err(code, e))
}

pub(crate) async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> crate::CmdResult<T> {
    blocking_as("IO", f).await
}
