//! Snap-dock (Windows): keep a tool's own window glued over the box the
//! Mods & Tools screen reserves, so it looks built into the hub.
//!
//! The tool stays its own program in its own top-level window. We only:
//! - find its window (by the program's file name),
//! - make the hub its *owner* (GWLP_HWNDPARENT), so it stays above the hub
//!   and minimizes with it (an owned window, not a child window),
//! - move/resize it with SetWindowPos, and hide/show it with the tab.
//!
//! Undocking gives the window back exactly as a normal window.

use serde::Serialize;

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct DockState {
    pub tool_id: Option<String>,
    pub docked: bool,
    pub waiting: bool,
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
        EnumWindows, GetWindow, GetWindowRect, GetWindowThreadProcessId, IsWindow, IsWindowVisible,
        SetWindowLongPtrW, SetWindowPos, ShowWindow, GWLP_HWNDPARENT, GW_OWNER, SWP_NOACTIVATE,
        SWP_NOZORDER, SWP_SHOWWINDOW, SW_HIDE, SW_SHOWNA,
    };

    #[derive(Default)]
    pub struct Dock {
        pub tool_id: Option<String>,
        /// Program file name we look for, lower case ("curseforge.exe").
        pub exe_name: String,
        pub hwnd: isize,
        pub hub: isize,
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

    pub fn attach(d: &mut Dock, hwnd: isize) {
        d.hwnd = hwnd;
        d.waiting = false;
        unsafe {
            // Owner, not parent: it stays a normal top-level window of its own program.
            SetWindowLongPtrW(h(hwnd), GWLP_HWNDPARENT, d.hub);
        }
        apply(d);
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
                        SWP_NOACTIVATE | SWP_NOZORDER | SWP_SHOWWINDOW,
                    );
                    let _ = ShowWindow(h(d.hwnd), SW_SHOWNA);
                }
                None => {
                    let _ = ShowWindow(h(d.hwnd), SW_HIDE);
                }
            }
        }
    }

    pub fn release(d: &Dock) {
        if !alive(d.hwnd) {
            return;
        }
        unsafe {
            SetWindowLongPtrW(h(d.hwnd), GWLP_HWNDPARENT, 0);
            let _ = ShowWindow(h(d.hwnd), SW_SHOWNA);
        }
    }

    pub fn state() -> DockState {
        let g = DOCK.lock().ok();
        match g.as_ref().and_then(|g| g.as_ref()) {
            Some(d) => DockState {
                tool_id: d.tool_id.clone(),
                docked: alive(d.hwnd),
                waiting: d.waiting,
            },
            None => DockState::default(),
        }
    }
}

#[cfg(windows)]
pub use imp::*;

/// Start docking `tool_id`: remember which program to look for. Returns the new state.
#[cfg(windows)]
pub fn begin(hub_hwnd: isize, tool_id: &str, exe_path: &str) -> DockState {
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
            hub: hub_hwnd,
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
pub fn undock() -> DockState {
    DockState::default()
}
