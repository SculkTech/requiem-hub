//! The hub's own Firefox (spec §4): a separate profile so it never touches the
//! user's normal Firefox, optionally themed with the Requiem colours.
//!
//! Launch: `firefox --profile <dir> [--new-instance] <url>`. Remoting is
//! per-profile since Firefox 131, so a second call with the same profile just
//! opens a tab in the window we already started.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(windows, allow(dead_code))]
pub enum Flavor {
    Native,
    Flatpak,
    Snap,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FirefoxInfo {
    pub found: bool,
    pub path: Option<String>,
    pub flavor: Option<Flavor>,
}

pub fn detect(override_path: &str) -> FirefoxInfo {
    let none = FirefoxInfo {
        found: false,
        path: None,
        flavor: None,
    };
    let pick = |p: PathBuf, f: Flavor| FirefoxInfo {
        found: true,
        path: Some(p.display().to_string()),
        flavor: Some(f),
    };
    if !override_path.trim().is_empty() {
        let p = PathBuf::from(override_path.trim());
        if p.is_file() {
            let f = if p.starts_with("/snap") {
                Flavor::Snap
            } else {
                Flavor::Native
            };
            return pick(p, f);
        }
    }
    #[cfg(windows)]
    {
        for var in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
            if let Ok(base) = std::env::var(var) {
                let p = PathBuf::from(base).join("Mozilla Firefox\\firefox.exe");
                if p.is_file() {
                    return pick(p, Flavor::Native);
                }
            }
        }
        use winreg::enums::HKEY_LOCAL_MACHINE;
        if let Ok(k) = winreg::RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\firefox.exe")
        {
            if let Ok(p) = k.get_value::<String, _>("") {
                let p = PathBuf::from(p.trim_matches('"'));
                if p.is_file() {
                    return pick(p, Flavor::Native);
                }
            }
        }
        none
    }
    #[cfg(not(windows))]
    {
        // Real binaries first; /usr/bin/firefox on Ubuntu can be a snap wrapper.
        for p in [
            "/usr/lib/firefox/firefox",
            "/usr/lib64/firefox/firefox",
            "/opt/firefox/firefox",
        ] {
            if Path::new(p).is_file() {
                return pick(PathBuf::from(p), Flavor::Native);
            }
        }
        if Path::new("/snap/bin/firefox").exists() {
            return pick(PathBuf::from("/snap/bin/firefox"), Flavor::Snap);
        }
        let home = std::env::var_os("HOME").map(PathBuf::from);
        let fp_dirs = [
            Some(PathBuf::from("/var/lib/flatpak/app")),
            home.map(|h| h.join(".local/share/flatpak/app")),
        ];
        if fp_dirs
            .into_iter()
            .flatten()
            .any(|d| d.join("org.mozilla.firefox/current").exists())
        {
            return FirefoxInfo {
                found: true,
                path: Some("flatpak run org.mozilla.firefox".into()),
                flavor: Some(Flavor::Flatpak),
            };
        }
        if let Some(path) = std::env::var_os("PATH") {
            if let Some(p) = std::env::split_paths(&path)
                .map(|d| d.join("firefox"))
                .find(|p| p.is_file())
            {
                return pick(p, Flavor::Native);
            }
        }
        none
    }
}

/// Profile folder. Snap Firefox can only see its own folder, so it gets one there.
pub fn profile_dir(app_data: &Path, flavor: &Flavor, override_dir: &str) -> PathBuf {
    if !override_dir.trim().is_empty() {
        return PathBuf::from(override_dir.trim());
    }
    if *flavor == Flavor::Snap {
        if let Some(home) = std::env::var_os("HOME") {
            return PathBuf::from(home).join("snap/firefox/common/requiem-hub-profile");
        }
    }
    app_data.join("firefox-profile")
}

const USER_JS_THEMED: &str = r#"// Written by Requiem Hub. Only affects the hub's own Firefox profile.
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("toolkit.telemetry.enabled", false);
user_pref("ui.systemUsesDarkTheme", 1);
"#;

const USER_JS_PLAIN: &str = r#"// Written by Requiem Hub. Only affects the hub's own Firefox profile.
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", false);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("toolkit.telemetry.enabled", false);
"#;

/// Requiem colours on Firefox's toolbars. Uses broad selectors because Firefox
/// renames its internals between versions; if one stops matching, nothing breaks.
const USER_CHROME: &str = r#"/* Requiem Hub: graphite + brass + purple. Delete this file to undo. */
:root {
  --toolbar-bgcolor: #2e2d33 !important;
  --toolbar-color: #d6d0bd !important;
  --lwt-accent-color: #0d0a14 !important;
  --lwt-text-color: #d6d0bd !important;
  --tab-selected-bgcolor: #423e4c !important;
  --tab-selected-textcolor: #f2d67c !important;
  --toolbar-field-background-color: #16131c !important;
  --toolbar-field-color: #d6d0bd !important;
  --toolbar-field-focus-border-color: #8e6ad6 !important;
  --focus-outline-color: #8e6ad6 !important;
  --tab-border-radius: 0 !important;
  --toolbarbutton-border-radius: 0 !important;
}
#navigator-toolbox { background: #0d0a14 !important; border-bottom: 2px solid #0d0a14 !important; }
#nav-bar, #PersonalToolbar { background: #2e2d33 !important; }
.tab-background { border-radius: 0 !important; }
.tab-background:is([selected], [multiselected]) { box-shadow: inset 0 2px 0 #d0a044 !important; }
#urlbar-background { border-radius: 0 !important; }
"#;

pub fn prepare_profile(dir: &Path, themed: bool) -> Result<(), String> {
    fs::create_dir_all(dir.join("chrome"))
        .map_err(|e| format!("Could not create the Firefox profile folder: {e}"))?;
    fs::write(
        dir.join("user.js"),
        if themed {
            USER_JS_THEMED
        } else {
            USER_JS_PLAIN
        },
    )
    .map_err(|e| e.to_string())?;
    let css = dir.join("chrome/userChrome.css");
    if themed {
        fs::write(css, USER_CHROME).map_err(|e| e.to_string())?;
    } else if css.exists() {
        let _ = fs::remove_file(css);
    }
    Ok(())
}

/// The Firefox process the hub started (if any).
#[derive(Default)]
pub struct Running {
    pub child: Option<Child>,
}

impl Running {
    pub fn is_running(&mut self) -> bool {
        match self.child.as_mut().map(|c| c.try_wait()) {
            Some(Ok(None)) => true,
            _ => {
                self.child = None;
                false
            }
        }
    }

    /// Only ever kills the process we spawned, never other Firefox windows.
    pub fn close(&mut self) {
        if let Some(mut c) = self.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}

pub fn open(
    info: &FirefoxInfo,
    profile: &Path,
    url: &str,
    running: &mut Running,
) -> Result<(), String> {
    let flavor = info.flavor.clone().ok_or("Firefox was not found")?;
    let already = running.is_running();
    let profile_s = profile.display().to_string();
    let mut cmd = match flavor {
        Flavor::Flatpak => {
            let mut c = Command::new("flatpak");
            c.args([
                "run",
                &format!("--filesystem={profile_s}"),
                "org.mozilla.firefox",
            ]);
            c
        }
        _ => Command::new(info.path.as_deref().ok_or("Firefox path unknown")?),
    };
    cmd.arg("--profile").arg(&profile_s);
    if !already {
        cmd.arg("--new-instance");
    }
    if !url.is_empty() {
        cmd.arg(url);
    }
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let child = cmd
        .spawn()
        .map_err(|e| format!("Could not start Firefox: {e}"))?;
    if !already {
        running.child = Some(child);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profile_gets_theme_and_can_be_unthemed() {
        let t = tempfile::tempdir().unwrap();
        prepare_profile(t.path(), true).unwrap();
        assert!(fs::read_to_string(t.path().join("user.js"))
            .unwrap()
            .contains("stylesheets\", true"));
        assert!(t.path().join("chrome/userChrome.css").is_file());
        prepare_profile(t.path(), false).unwrap();
        assert!(!t.path().join("chrome/userChrome.css").exists());
    }
}
