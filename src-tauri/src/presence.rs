//! Discord "Playing …" while a game the hub started is running.
//!
//! Uses Discord's official local Rich Presence connection (the desktop Discord
//! app's IPC pipe/socket, with your own Discord application id). No bot, no
//! token, nothing sent anywhere but the Discord app on this computer.
//!
//! The status clears itself when the game closes. The hub can tell for Steam
//! games (Steam records the running game) and for programs it starts itself;
//! games started through another launcher's link (GOG Galaxy, Heroic, Lutris)
//! can't be followed, so they get no status.

use serde_json::{json, Value};
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// What to watch to know the game is still running.
#[derive(Clone, Debug, PartialEq)]
pub enum Watch {
    /// A Steam game (by app id).
    SteamApp(u64),
    /// A process the hub started.
    Pid(u32),
}

/// Bumped on every launch, so only the newest watcher keeps going.
static GENERATION: AtomicU64 = AtomicU64::new(0);

trait Pipe: Read + Write + Send {}
impl<T: Read + Write + Send> Pipe for T {}

fn connect() -> Option<Box<dyn Pipe>> {
    for i in 0..10 {
        #[cfg(windows)]
        {
            let p = format!(r"\\.\pipe\discord-ipc-{i}");
            if let Ok(f) = std::fs::OpenOptions::new().read(true).write(true).open(&p) {
                return Some(Box::new(f));
            }
        }
        #[cfg(unix)]
        {
            let base = std::env::var_os("XDG_RUNTIME_DIR")
                .map(std::path::PathBuf::from)
                .unwrap_or_else(std::env::temp_dir);
            // Normal Discord, the Flatpak, and the Snap each put the socket somewhere else.
            for dir in [
                base.clone(),
                base.join("app/com.discordapp.Discord"),
                base.join("snap.discord"),
            ] {
                if let Ok(s) =
                    std::os::unix::net::UnixStream::connect(dir.join(format!("discord-ipc-{i}")))
                {
                    let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
                    return Some(Box::new(s));
                }
            }
        }
    }
    None
}

fn frame(op: u32, body: &Value) -> Vec<u8> {
    let data = body.to_string().into_bytes();
    let mut out = Vec::with_capacity(8 + data.len());
    out.extend_from_slice(&op.to_le_bytes());
    out.extend_from_slice(&(data.len() as u32).to_le_bytes());
    out.extend_from_slice(&data);
    out
}

fn send(p: &mut dyn Pipe, op: u32, body: &Value) -> std::io::Result<Value> {
    p.write_all(&frame(op, body))?;
    let mut head = [0u8; 8];
    p.read_exact(&mut head)?;
    let len = u32::from_le_bytes([head[4], head[5], head[6], head[7]]) as usize;
    if len > 1 << 20 {
        return Err(std::io::Error::other("reply too big"));
    }
    let mut buf = vec![0u8; len];
    p.read_exact(&mut buf)?;
    Ok(serde_json::from_slice(&buf).unwrap_or(Value::Null))
}

fn activity_body(activity: Value) -> Value {
    let nonce = format!(
        "{:x}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    );
    json!({ "cmd": "SET_ACTIVITY", "args": { "pid": std::process::id(), "activity": activity }, "nonce": nonce })
}

/// The status shown: game name (or just "Playing a game") with an elapsed timer.
pub fn activity(title: Option<&str>, image: Option<&str>, started: u64) -> Value {
    let mut a = json!({
        "details": title.unwrap_or("Playing a game"),
        "state": "via Requiem Hub",
        "timestamps": { "start": started },
    });
    if let Some(img) = image.filter(|u| u.starts_with("https://")) {
        a["assets"] = json!({ "large_image": img, "large_text": title.unwrap_or("") });
    }
    a
}

pub(crate) fn steam_running_app() -> Option<u64> {
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        let k = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(r"Software\Valve\Steam")
            .ok()?;
        k.get_value::<u32, _>("RunningAppID").ok().map(u64::from)
    }
    #[cfg(not(windows))]
    {
        let home = std::path::PathBuf::from(std::env::var_os("HOME")?);
        let text = [
            home.join(".steam/registry.vdf"),
            home.join(".var/app/com.valvesoftware.Steam/.steam/registry.vdf"),
        ]
        .iter()
        .find_map(|p| std::fs::read_to_string(p).ok())?;
        let doc = crate::vdf::parse(&text);
        doc.path(&["Registry", "HKCU", "Software", "Valve", "Steam"])?
            .get_str("RunningAppID")?
            .parse()
            .ok()
    }
}

pub(crate) fn pid_alive(pid: u32) -> bool {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Threading::{
            GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
        };
        unsafe {
            let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
                return false;
            };
            let mut code = 0u32;
            let ok = GetExitCodeProcess(h, &mut code).is_ok();
            let _ = CloseHandle(h);
            ok && code == 259 // STILL_ACTIVE
        }
    }
    #[cfg(not(windows))]
    {
        std::path::Path::new(&format!("/proc/{pid}")).exists()
    }
}

/// Stop the current watcher; its connection closes, which clears the status.
pub fn stop() {
    GENERATION.fetch_add(1, Ordering::SeqCst);
}

/// Show "Playing <title>" until the game closes (runs on its own thread).
pub fn start(app_id: String, title: Option<String>, image: Option<String>, watch: Watch) {
    let gen = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    if !app_id.chars().all(|c| c.is_ascii_digit()) || app_id.is_empty() {
        return;
    }
    std::thread::spawn(move || {
        let started = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let current = || GENERATION.load(Ordering::SeqCst) == gen;
        // Steam takes a moment to start the game; give it two minutes to show up.
        let mut seen = false;
        let mut pipe: Option<Box<dyn Pipe>> = None;
        let mut shown = false;
        for tick in 0u32.. {
            if !current() {
                return; // a newer game took over the status
            }
            let running = match &watch {
                Watch::SteamApp(id) => steam_running_app() == Some(*id),
                Watch::Pid(pid) => pid_alive(*pid),
            };
            seen |= running;
            if (seen && !running) || (!seen && tick > 24) {
                break;
            }
            if running && !shown {
                if pipe.is_none() {
                    pipe = connect().and_then(|mut p| {
                        send(p.as_mut(), 0, &json!({ "v": 1, "client_id": app_id }))
                            .ok()
                            .map(|_| p)
                    });
                }
                if let Some(p) = pipe.as_mut() {
                    shown = send(
                        p.as_mut(),
                        1,
                        &activity_body(activity(title.as_deref(), image.as_deref(), started)),
                    )
                    .is_ok();
                    if !shown {
                        pipe = None;
                    }
                }
            }
            std::thread::sleep(Duration::from_secs(5));
        }
        if let (true, Some(p)) = (shown && current(), pipe.as_mut()) {
            let _ = send(p.as_mut(), 1, &activity_body(Value::Null));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frames_are_little_endian() {
        let f = frame(1, &json!({"a": 1}));
        assert_eq!(&f[..4], &[1, 0, 0, 0]);
        assert_eq!(
            u32::from_le_bytes([f[4], f[5], f[6], f[7]]) as usize,
            f.len() - 8
        );
    }

    #[test]
    fn activity_hides_name_and_bad_images() {
        let a = activity(None, Some("http://insecure/x.png"), 5);
        assert_eq!(a["details"], "Playing a game");
        assert!(a.get("assets").is_none());
        let a = activity(Some("RimWorld"), Some("https://cdn.example/x.jpg"), 5);
        assert_eq!(a["assets"]["large_text"], "RimWorld");
        assert_eq!(a["timestamps"]["start"], 5);
    }
}
