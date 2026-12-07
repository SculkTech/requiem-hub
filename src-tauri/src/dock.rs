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
use std::collections::VecDeque;
use std::sync::Mutex;

/// Last few docking events, so a dock that fails can be explained ("Copy docking log"
/// in Settings). Holds program names, process ids and window classes only, never
/// window titles (those can show page names).
static LOG: Mutex<VecDeque<String>> = Mutex::new(VecDeque::new());
static LOG_START: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();

#[cfg_attr(not(windows), allow(dead_code))]
pub fn log(line: impl Into<String>) {
    let t = LOG_START.get_or_init(std::time::Instant::now).elapsed();
    if let Ok(mut l) = LOG.lock() {
        if l.len() >= 80 {
            l.pop_front();
        }
        l.push_back(format!("[{:>7.1}s] {}", t.as_secs_f64(), line.into()));
    }
}

pub fn log_lines() -> Vec<String> {
    LOG.lock()
        .map(|l| l.iter().cloned().collect())
        .unwrap_or_default()
}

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
    use super::{log, DockState};
    use std::collections::BTreeMap;
    use std::sync::Mutex;
    use windows::core::{BOOL, PWSTR};
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, RECT};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetWindow, GetWindowLongPtrW, GetWindowRect,
        GetWindowThreadProcessId, IsHungAppWindow, IsIconic, IsWindow, IsWindowVisible, IsZoomed,
        SetWindowLongPtrW, SetWindowPos, ShowWindowAsync, GWL_STYLE, GW_OWNER, HWND_TOP,
        SWP_ASYNCWINDOWPOS, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
        SWP_SHOWWINDOW, SW_HIDE, SW_RESTORE, SW_SHOWNA, WS_CAPTION, WS_THICKFRAME,
    };

    #[derive(Default)]
    pub struct Dock {
        pub tool_id: Option<String>,
        /// Program file name we look for, lower case ("curseforge.exe").
        pub exe_name: String,
        /// Process the hub started (0 = unknown).
        pub pid: u32,
        pub hwnd: isize,
        /// The tool window's own style before docking, put back on undock.
        pub style: isize,
        /// Last box in screen pixels; None = hidden.
        pub rect: Option<(i32, i32, i32, i32)>,
        pub waiting: bool,
        /// Windows of this program that were open before we started it. Browsers like
        /// Firefox hand a launch to the copy already running (or to a launcher process),
        /// so the new window is found by being new, not by its process id.
        pub before: Vec<isize>,
        /// When we started waiting; after a few seconds an older window is accepted
        /// (single-window tools just bring their existing window forward).
        pub started: Option<std::time::Instant>,
        /// Times its window vanished soon after docking and we looked again.
        pub retries: u8,
    }

    /// How long to hold out for a brand-new window before taking an existing one.
    const NEW_WINDOW_WAIT: std::time::Duration = std::time::Duration::from_secs(6);

    impl Dock {
        pub fn find(&self) -> Option<isize> {
            let old_ok = self.started.is_none_or(|s| s.elapsed() > NEW_WINDOW_WAIT);
            find_window(&self.exe_name, self.pid, &self.before, old_ok)
        }
    }

    /// One docked window per slot ("tools" in Mods & Tools, "browser" in the Browser tab).
    pub static DOCKS: Mutex<BTreeMap<String, Dock>> = Mutex::new(BTreeMap::new());

    fn h(v: isize) -> HWND {
        HWND(v as *mut _)
    }

    /// A window's class name, for the docking log ("MozillaWindowClass").
    pub fn class_of(hwnd: isize) -> String {
        let mut buf = [0u16; 128];
        let n = unsafe { GetClassNameW(h(hwnd), &mut buf) };
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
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
        /// Process we started, if known: its windows win over other windows of the same program.
        pid: u32,
        before: Vec<isize>,
        old_ok: bool,
        best: isize,
        area: i64,
        /// Rank of the best window so far: 2 = from our process, 1 = new, 0 = was already open.
        rank: u8,
    }

    /// A visible, unowned top-level window whose program file is `exe` (lower case).
    unsafe fn is_main_window_of(hwnd: HWND, exe: &str) -> bool {
        if !IsWindowVisible(hwnd).as_bool()
            || GetWindow(hwnd, GW_OWNER).is_ok_and(|o| !o.is_invalid())
        {
            return false;
        }
        exe_of_window(hwnd)
            .is_some_and(|path| path.rsplit('\\').next().unwrap_or("").to_lowercase() == exe)
    }

    unsafe extern "system" fn each(hwnd: HWND, lp: LPARAM) -> BOOL {
        let s = &mut *(lp.0 as *mut Search);
        if is_main_window_of(hwnd, &s.exe) {
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let rank = if s.pid != 0 && pid == s.pid {
                2
            } else if !s.before.contains(&(hwnd.0 as isize)) {
                1
            } else {
                0
            };
            let mut r = RECT::default();
            if (rank > 0 || s.old_ok) && GetWindowRect(hwnd, &mut r).is_ok() {
                let area = i64::from(r.right - r.left) * i64::from(r.bottom - r.top);
                // The main window is the biggest one (not a splash or tray popup).
                let better = rank > s.rank || (rank == s.rank && area > s.area);
                if (better || s.best == 0) && area > 200 * 150 {
                    s.area = area;
                    s.best = hwnd.0 as isize;
                    s.rank = rank;
                }
            }
        }
        BOOL(1)
    }

    /// Every visible main window of a program right now (to tell new windows from old ones).
    pub fn windows_of(exe_path: &str) -> Vec<isize> {
        struct Collect(String, Vec<isize>);
        unsafe extern "system" fn add(hwnd: HWND, lp: LPARAM) -> BOOL {
            let c = &mut *(lp.0 as *mut Collect);
            if is_main_window_of(hwnd, &c.0) {
                c.1.push(hwnd.0 as isize);
            }
            BOOL(1)
        }
        let mut c = Collect(super::file_name(exe_path), Vec::new());
        unsafe {
            let _ = EnumWindows(Some(add), LPARAM(&mut c as *mut Collect as isize));
        }
        c.1
    }

    pub fn find_window(exe: &str, pid: u32, before: &[isize], old_ok: bool) -> Option<isize> {
        let mut s = Search {
            exe: exe.to_lowercase(),
            pid,
            before: before.to_vec(),
            old_ok,
            best: 0,
            area: 0,
            rank: 0,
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
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(h(hwnd), Some(&mut pid)) };
        log(format!(
            "docking {} window {hwnd:#x} (class {}, process {pid}, started process {}, {} windows were open before)",
            d.exe_name,
            class_of(hwnd),
            d.pid,
            d.before.len()
        ));
        d.hwnd = hwnd;
        d.waiting = false;
        if !hung(hwnd) {
            unsafe {
                // A maximized (or minimized) window ignores moves, so make it a normal window first.
                if IsZoomed(h(hwnd)).as_bool() || IsIconic(h(hwnd)).as_bool() {
                    let _ = ShowWindowAsync(h(hwnd), SW_RESTORE);
                }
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
                    // Programs like Firefox restore their saved size (often maximized) a
                    // moment after their window appears, and a maximized window ignores
                    // moves; some also put their frame back. Undo both each time.
                    if !hung(d.hwnd) {
                        if IsZoomed(h(d.hwnd)).as_bool() || IsIconic(h(d.hwnd)).as_bool() {
                            log(format!(
                                "{} maximized/minimized itself; restoring it",
                                d.exe_name
                            ));
                            let _ = ShowWindowAsync(h(d.hwnd), SW_RESTORE);
                        }
                        let now = GetWindowLongPtrW(h(d.hwnd), GWL_STYLE);
                        if now & FRAME != 0 {
                            SetWindowLongPtrW(h(d.hwnd), GWL_STYLE, now & !FRAME);
                        }
                    }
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

    pub fn state_of(d: Option<&Dock>) -> DockState {
        match d {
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

/// Start docking `tool_id` in `slot`: remember which program (and process) to look for.
/// Lower-case program file name of a path ("C:\\...\\Firefox.exe" -> "firefox.exe").
pub fn file_name(exe_path: &str) -> String {
    exe_path
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or_default()
        .to_lowercase()
}

/// Start docking `tool_id` in `slot`: remember which program (and process) to look for.
/// `before` = that program's windows from just before it was started (see `windows_of`).
#[cfg(windows)]
pub fn begin(slot: &str, tool_id: &str, exe_path: &str, pid: u32, before: Vec<isize>) -> DockState {
    let exe = file_name(exe_path);
    let Ok(mut g) = DOCKS.lock() else {
        return DockState::default();
    };
    // A window can only be docked in one place.
    let same: Vec<String> = g
        .iter()
        .filter(|(k, d)| k.as_str() == slot || d.exe_name == exe)
        .map(|(k, _)| k.clone())
        .collect();
    for k in same {
        if let Some(old) = g.remove(&k) {
            release(&old);
        }
    }
    log(format!(
        "start {exe} in slot {slot}: process {pid}, {} of its windows already open",
        before.len()
    ));
    let mut d = Dock {
        tool_id: Some(tool_id.to_string()),
        exe_name: exe,
        pid,
        waiting: true,
        before,
        started: Some(std::time::Instant::now()),
        ..Default::default()
    };
    if let Some(w) = d.find() {
        attach(&mut d, w);
    }
    let st = state_of(Some(&d));
    g.insert(slot.to_string(), d);
    st
}

/// Look for the window if it hasn't shown up yet, and notice when it closes or freezes.
#[cfg(windows)]
pub fn poll(slot: &str) -> DockState {
    let Ok(mut g) = DOCKS.lock() else {
        return DockState::default();
    };
    if g.get(slot).is_some_and(|d| hung(d.hwnd)) {
        // Frozen: hand it back as its own window so it can't get stuck over the hub.
        if let Some(d) = g.remove(slot) {
            log(format!("{} stopped responding; undocked", d.exe_name));
            release(&d);
        }
        return DockState {
            frozen: true,
            ..Default::default()
        };
    }
    if let Some(d) = g.get_mut(slot) {
        if !alive(d.hwnd) {
            // A window that vanishes right after docking was a stand-in (a splash or a
            // browser's early start-up window): look for the real one again.
            let early = d.started.is_some_and(|s| s.elapsed().as_secs() < 30);
            if !d.waiting && early && d.retries < 3 {
                log(format!(
                    "{} window closed right after docking; looking again",
                    d.exe_name
                ));
                d.retries += 1;
                d.waiting = true;
                d.before.push(d.hwnd);
            }
            d.hwnd = 0;
            if d.waiting {
                if let Some(w) = d.find() {
                    attach(d, w);
                }
            } else {
                log(format!("{} window closed; dock ended", d.exe_name));
                g.remove(slot); // it was closed
            }
        }
    }
    state_of(g.get(slot))
}

/// Box in screen pixels for a slot, or None to hide it (another tab is showing).
#[cfg(windows)]
pub fn place(slot: &str, rect: Option<(i32, i32, i32, i32)>) {
    if let Ok(mut g) = DOCKS.lock() {
        if let Some(d) = g.get_mut(slot) {
            d.rect = rect;
            apply(d);
        }
    }
}

/// The hub came to the front: lift docked windows back above it. Done twice (now and
/// a moment later) because Windows may still be finishing the hub's own activation.
#[cfg(windows)]
pub fn bring_to_front() {
    fn lift() {
        if let Ok(g) = DOCKS.lock() {
            g.values().for_each(raise);
        }
    }
    lift();
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_millis(120));
        lift();
    });
}

/// Hub's own window, for the foreground watcher.
#[cfg(windows)]
static HUB: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

/// Watch which window is in front (a WinEvent hook, which only listens and changes
/// nothing): whenever the hub becomes the front window, lift docked windows above
/// it, so a click on the hub doesn't bury them. Must be called on the UI thread.
#[cfg(windows)]
pub fn watch_foreground(hub_hwnd: isize) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Accessibility::{SetWinEventHook, HWINEVENTHOOK};
    use windows::Win32::UI::WindowsAndMessaging::{EVENT_SYSTEM_FOREGROUND, WINEVENT_OUTOFCONTEXT};
    unsafe extern "system" fn on_front(
        _: HWINEVENTHOOK,
        _: u32,
        hwnd: HWND,
        _: i32,
        _: i32,
        _: u32,
        _: u32,
    ) {
        let hub = HUB.load(std::sync::atomic::Ordering::Relaxed);
        if hub != 0 && hwnd.0 as isize == hub {
            bring_to_front();
        }
    }
    HUB.store(hub_hwnd, std::sync::atomic::Ordering::Relaxed);
    let hook = unsafe {
        SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            None,
            Some(on_front),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        )
    };
    log(format!(
        "foreground watcher {}",
        if hook.is_invalid() { "failed" } else { "on" }
    ));
}

/// Give a slot's window back (or every slot's, with None).
#[cfg(windows)]
pub fn undock(slot: Option<&str>) -> DockState {
    if let Ok(mut g) = DOCKS.lock() {
        let keys: Vec<String> = g
            .keys()
            .filter(|k| slot.is_none_or(|s| s == k.as_str()))
            .cloned()
            .collect();
        for k in keys {
            if let Some(d) = g.remove(&k) {
                log(format!("undock {} from slot {k}", d.exe_name));
                if d.waiting {
                    // Never found its window: list what that program had open, to see why.
                    let seen: Vec<String> = windows_of(&d.exe_name)
                        .into_iter()
                        .map(|w| {
                            let new = if d.before.contains(&w) { "old" } else { "new" };
                            format!("{w:#x} {} ({new})", class_of(w))
                        })
                        .collect();
                    log(format!(
                        "  no window docked; {} windows open now: {}",
                        d.exe_name,
                        seen.join(", ")
                    ));
                }
                release(&d);
            }
        }
    }
    DockState::default()
}

// ---- other systems: docking needs Windows (X11 could follow later; Wayland can't) ----
#[cfg(not(windows))]
pub fn poll(_slot: &str) -> DockState {
    DockState::default()
}
#[cfg(not(windows))]
pub fn place(_slot: &str, _rect: Option<(i32, i32, i32, i32)>) {}
#[cfg(not(windows))]
pub fn bring_to_front() {}
#[cfg(not(windows))]
pub fn undock(_slot: Option<&str>) -> DockState {
    DockState::default()
}
