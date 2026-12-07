//! Spotify controls (Windows): what's playing (from the Spotify window's title, which
//! reads "Artist - Song" while a song plays) and play/pause/next/previous, sent to the
//! Spotify window only as media commands (WM_APPCOMMAND). Nothing is read from
//! Spotify's files and no account access is needed.

use serde::Serialize;

#[derive(Serialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NowPlaying {
    /// Controls work on this computer (Windows).
    pub supported: bool,
    /// The Spotify app is open.
    pub running: bool,
    pub playing: bool,
    pub artist: Option<String>,
    pub song: Option<String>,
}

/// Turn the Spotify window title into a now-playing line. Paused or idle shows the app name.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn parse_title(title: &str) -> NowPlaying {
    let t = title.trim();
    let idle = t.is_empty() || t.starts_with("Spotify") || t == "Advertisement";
    let (artist, song) = match (idle, t.split_once(" - ")) {
        (false, Some((a, s))) => (Some(a.trim().to_string()), Some(s.trim().to_string())),
        (false, None) => (None, Some(t.to_string())),
        _ => (None, None),
    };
    NowPlaying {
        supported: true,
        running: true,
        playing: !idle,
        artist,
        song,
    }
}

#[cfg(windows)]
mod imp {
    use windows::core::{BOOL, PWSTR};
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, WPARAM};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
        IsWindowVisible, PostMessageW, WM_APPCOMMAND,
    };

    fn is_spotify(hwnd: HWND) -> bool {
        unsafe {
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 {
                return false;
            }
            let Ok(proc) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
                return false;
            };
            let mut buf = [0u16; 1024];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                proc,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut len,
            )
            .is_ok();
            let _ = CloseHandle(proc);
            ok && String::from_utf16_lossy(&buf[..len as usize])
                .to_lowercase()
                .ends_with("\\spotify.exe")
        }
    }

    /// Spotify's main window (the visible one with a title) and its title.
    pub fn window() -> Option<(isize, String)> {
        struct Found(Option<(isize, String)>);
        unsafe extern "system" fn each(hwnd: HWND, lp: LPARAM) -> BOOL {
            let f = &mut *(lp.0 as *mut Found);
            let n = GetWindowTextLengthW(hwnd);
            if n > 0 && IsWindowVisible(hwnd).as_bool() && is_spotify(hwnd) {
                let mut buf = vec![0u16; n as usize + 1];
                let got = GetWindowTextW(hwnd, &mut buf);
                f.0 = Some((
                    hwnd.0 as isize,
                    String::from_utf16_lossy(&buf[..got.max(0) as usize]),
                ));
                return BOOL(0);
            }
            BOOL(1)
        }
        let mut f = Found(None);
        unsafe {
            let _ = EnumWindows(Some(each), LPARAM(&mut f as *mut Found as isize));
        }
        f.0
    }

    pub fn command(hwnd: isize, cmd: u32) -> bool {
        unsafe {
            PostMessageW(
                Some(HWND(hwnd as *mut _)),
                WM_APPCOMMAND,
                WPARAM(hwnd as usize),
                LPARAM((cmd as isize) << 16),
            )
            .is_ok()
        }
    }
}

pub fn now_playing() -> NowPlaying {
    #[cfg(windows)]
    {
        match imp::window() {
            Some((_, title)) => parse_title(&title),
            None => NowPlaying {
                supported: true,
                ..Default::default()
            },
        }
    }
    #[cfg(not(windows))]
    {
        NowPlaying::default()
    }
}

/// "playpause", "next" or "previous". Returns false if Spotify isn't open.
pub fn control(action: &str) -> Result<bool, String> {
    // APPCOMMAND_MEDIA_NEXTTRACK = 11, _PREVIOUSTRACK = 12, _PLAY_PAUSE = 14
    let cmd = match action {
        "playpause" => 14,
        "next" => 11,
        "previous" => 12,
        _ => return Err("Unknown control".into()),
    };
    #[cfg(windows)]
    {
        Ok(imp::window().is_some_and(|(h, _)| imp::command(h, cmd)))
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
        Err("Spotify controls work on Windows for now.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::parse_title;

    #[test]
    fn reads_window_titles() {
        let p = parse_title("Sabaton - The Red Baron");
        assert!(p.playing);
        assert_eq!(p.artist.as_deref(), Some("Sabaton"));
        assert_eq!(p.song.as_deref(), Some("The Red Baron"));
        assert!(!parse_title("Spotify Premium").playing);
        assert!(!parse_title("Spotify Free").playing);
        let p = parse_title("Daft Punk - Harder, Better - Live");
        assert_eq!(p.song.as_deref(), Some("Harder, Better - Live"));
    }
}
