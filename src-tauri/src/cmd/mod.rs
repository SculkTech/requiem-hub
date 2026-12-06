//! Commands the hub's UI can call, grouped by screen.

mod art;
mod browser;
mod custom;
mod library;
mod market;
mod mods;
mod music;
mod setup;
mod tools;
mod window;

pub(crate) use art::*;
pub(crate) use browser::*;
pub(crate) use custom::*;
pub(crate) use library::*;
pub(crate) use market::*;
pub(crate) use mods::*;
pub(crate) use music::*;
pub(crate) use setup::*;
pub(crate) use tools::*;
pub(crate) use window::*;
