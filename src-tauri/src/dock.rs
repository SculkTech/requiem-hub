//! Snap-dock (Windows): keep a tool's own window glued over the box the
//! Mods & Tools screen reserves, so it looks built into the hub.
//!
//! The tool stays its own program in its own top-level window. We only:
//! - find its window (by the program's file name),
//! - hide its frame while docked (restored on undock),
//! - move/resize it with SetWindowPos and keep it just above the hub.
//!
//! No parent or owner link: Windows joins the input queues of linked windows
//! from different threads, which is what causes click lag and shared freezes
//! (Raymond Chen, The Old New Thing, 2013-04-12 and 2013-06-07). Every call on
//! the tool's window is asynchronous (SWP_ASYNCWINDOWPOS, ShowWindowAsync), so
//! a busy or frozen tool can't stall the hub. A tool that stops responding
//! (IsHungAppWindow) is undocked.
//!
//! Undocking gives the window back exactly as a normal window.

use serde::Serialize;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct DockState {
    pub tool_id: Option<String>,
    pub docked: bool,
    pub waiting: bool,
    /// The tool stopped responding and was undocked (reported once).
    pub frozen: bool,
}

#[cfg(windows)]
mod imp {
    use super::DockState;
    use std::sync::Mutex;
    use windows::core::{BOOL, PWSTR};
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, RECT};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindow, GetWindowLongPtrW, GetWindowRect, GetWindowThreadProcessId,
        IsHungAppWindow, IsWindow, IsWindowVisible, SetWindowLongPtrW, SetWindowPos,
        ShowWindowAsync, GWL_STYLE, GW_OWNER, HWND_TOP, SWP_ASYNCWINDOWPOS, SWP_FRAMECHANGED,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, SW_HIDE, SW_SHOWNA,
        WS_CAPTION, WS_THICKFRAME,
    };

    #[derive(Default)]
    pub struct Dock {
        pub tool_id: Option<String>,
        /// Program file name we look for, lower case ("curseforge.exe").
        pub exe_name: String,
        pub hwnd: isize,
        /// The tool window's own style before docking, put back on undock.
        pub style: isize,
        /// Last box in screen pixels; None = hidden.
        pub rect: Option<(i32, i32, i32, i32)>,
        pub waiting: bool,
    }

    pub static DOCK: Mutex<Option<Dock>> = Mutex::new(None);

    fn h(v: isize) -> HWND {
        HWND(v as *mut _)
    }

    fn exe_of_window(hwnd: HWND) -> Option<String> {
        unsafe {
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 {
                return None;
            }
            let proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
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
            ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))
        }
    }

    struct Search {
        exe: String,
        best: isize,
        area: i64,
    }

    unsafe extern "system" fn each(hwnd: HWND, lp: LPARAM) -> BOOL {
        let s = &mut *(lp.0 as *mut Search);
        if !IsWindowVisible(hwnd).as_bool()
            || GetWindow(hwnd, GW_OWNER).is_ok_and(|o| !o.is_invalid())
        {
            return BOOL(1);
        }
        let Some(path) = exe_of_window(hwnd) else {
            return BOOL(1);
        };
        let name = path.rsplit('\\').next().unwrap_or("").to_lowercase();
        if name == s.exe {
            let mut r = RECT::default();
            if GetWindowRect(hwnd, &mut r).is_ok() {
                let area = i64::from(r.right - r.left) * i64::from(r.bottom - r.top);
                // The main window is the biggest one (not a splash or tray popup).
                if area > s.area && area > 200 * 150 {
                    s.area = area;
                    s.best = hwnd.0 as isize;
                }
            }
        }
        BOOL(1)
    }

    pub fn find_window(exe: &str) -> Option<isize> {
        let mut s = Search {
            exe: exe.to_lowercase(),
            best: 0,
            area: 0,
        };
        unsafe {
            let _ = EnumWindows(Some(each), LPARAM(&mut s as *mut Search as isize));
        }
        (s.best != 0).then_some(s.best)
    }

    pub fn alive(hwnd: isize) -> bool {
        hwnd != 0 && unsafe { IsWindow(Some(h(hwnd))).as_bool() }
    }

    pub fn hung(hwnd: isize) -> bool {
        alive(hwnd) && unsafe { IsHungAppWindow(h(hwnd)).as_bool() }
    }

    const FRAME: isize = (WS_CAPTION.0 | WS_THICKFRAME.0) as isize;

    pub fn attach(d: &mut Dock, hwnd: isize) {
        d.hwnd = hwnd;
        d.waiting = false;
        if !hung(hwnd) {
            unsafe {
                // Hide the title bar and resize border while docked.
                d.style = GetWindowLongPtrW(h(hwnd), GWL_STYLE);
                SetWindowLongPtrW(h(hwnd), GWL_STYLE, d.style & !FRAME);
            }
        }
        apply(d);
        raise(d);
    }

    /// Put the tool just above the hub (call when the hub comes to the front).
    pub fn raise(d: &Dock) {
        if d.rect.is_none() || !alive(d.hwnd) {
            return;
        }
        unsafe {
            let _ = SetWindowPos(
                h(d.hwnd),
                Some(HWND_TOP),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS,
            );
        }
    }

    pub fn apply(d: &Dock) {
        if !alive(d.hwnd) {
            return;
        }
        unsafe {
            match d.rect {
                Some((x, y, w, hh)) => {
                    let _ = SetWindowPos(
                        h(d.hwnd),
                        None,
                        x,
                        y,
                        w,
                        hh,
                        SWP_NOACTIVATE
                            | SWP_NOZORDER
                            | SWP_SHOWWINDOW
                            | SWP_FRAMECHANGED
                            | SWP_ASYNCWINDOWPOS,
                    );
                }
                None => {
                    let _ = ShowWindowAsync(h(d.hwnd), SW_HIDE);
                }
            }
        }
    }

    pub fn release(d: &Dock) {
        if !alive(d.hwnd) {
            return;
        }
        unsafe {
            // Style changes wait for the tool to answer, so skip them if it's frozen.
            if d.style != 0 && !hung(d.hwnd) {
                SetWindowLongPtrW(h(d.hwnd), GWL_STYLE, d.style);
                let _ = SetWindowPos(
                    h(d.hwnd),
                    None,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE
                        | SWP_NOSIZE
                        | SWP_NOZORDER
                        | SWP_NOACTIVATE
                        | SWP_FRAMECHANGED
                        | SWP_ASYNCWINDOWPOS,
                );
            }
            let _ = ShowWindowAsync(h(d.hwnd), SW_SHOWNA);
        }
    }

    pub fn state() -> DockState {
        let g = DOCK.lock().ok();
        match g.as_ref().and_then(|g| g.as_ref()) {
            Some(d) => DockState {
                tool_id: d.tool_id.clone(),
                docked: alive(d.hwnd),
                waiting: d.waiting,
                frozen: false,
            },
            None => DockState::default(),
        }
    }
}

#[cfg(windows)]
pub use imp::*;

/// Start docking `tool_id`: remember which program to look for. Returns the new state.
#[cfg(windows)]
pub fn begin(tool_id: &str, exe_path: &str) -> DockState {
    let exe = std::path::Path::new(exe_path)
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if let Ok(mut g) = DOCK.lock() {
        if let Some(old) = g.take() {
            release(&old);
        }
        let mut d = Dock {
            tool_id: Some(tool_id.to_string()),
            exe_name: exe,
            waiting: true,
            ..Default::default()
        };
        if let Some(w) = find_window(&d.exe_name) {
            attach(&mut d, w);
        }
        *g = Some(d);
    }
    state()
}

/// Look for the tool's window if it hasn't shown up yet. Returns the state.
#[cfg(windows)]
pub fn poll() -> DockState {
    if let Ok(mut g) = DOCK.lock() {
        if g.as_ref().is_some_and(|d| hung(d.hwnd)) {
            // Frozen: hand it back as its own window so it can't get stuck over the hub.
            if let Some(d) = g.take() {
                release(&d);
            }
            return DockState {
                frozen: true,
                ..Default::default()
            };
        }
        if let Some(d) = g.as_mut() {
            if !alive(d.hwnd) {
                d.hwnd = 0;
                if d.waiting {
                    if let Some(w) = find_window(&d.exe_name) {
                        attach(d, w);
                    }
                } else {
                    // The tool was closed.
                    *g = None;
                }
            }
        }
    }
    state()
}

/// Box in screen pixels, or None to hide the tool (another tab is showing).
#[cfg(windows)]
pub fn place(rect: Option<(i32, i32, i32, i32)>) {
    if let Ok(mut g) = DOCK.lock() {
        if let Some(d) = g.as_mut() {
            d.rect = rect;
            apply(d);
        }
    }
}

/// The hub came to the front: lift the docked tool back above it.
#[cfg(windows)]
pub fn bring_to_front() {
    if let Ok(g) = DOCK.lock() {
        if let Some(d) = g.as_ref() {
            raise(d);
        }
    }
}

#[cfg(windows)]
pub fn undock() -> DockState {
    if let Ok(mut g) = DOCK.lock() {
        if let Some(d) = g.take() {
            release(&d);
        }
    }
    DockState::default()
}

// ---- other systems: docking needs Windows (X11 could follow later; Wayland can't) ----
#[cfg(not(windows))]
pub fn state() -> DockState {
    DockState::default()
}
#[cfg(not(windows))]
pub fn poll() -> DockState {
    DockState::default()
}
#[cfg(not(windows))]
pub fn place(_rect: Option<(i32, i32, i32, i32)>) {}
#[cfg(not(windows))]
pub fn bring_to_front() {}
#[cfg(not(windows))]
pub fn undock() -> DockState {
    DockState::default()
}
