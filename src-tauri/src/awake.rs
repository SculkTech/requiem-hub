//! Keep the screen on while a game the hub follows is running (controller-only
//! play doesn't count as activity, so the screen would go dark). Dropping the
//! guard gives your normal sleep settings back.

/// Windows ties the request to the thread that made it: create and drop this on the same thread.
#[cfg(windows)]
pub struct Awake;

#[cfg(windows)]
impl Awake {
    pub fn new() -> Option<Self> {
        use windows::Win32::System::Power::*;
        // SAFETY: only sets flags for this thread.
        let was = unsafe {
            SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED)
        };
        (was.0 != 0).then_some(Self)
    }
}

#[cfg(windows)]
impl Drop for Awake {
    fn drop(&mut self) {
        use windows::Win32::System::Power::*;
        // SAFETY: only clears this thread's flags.
        unsafe { SetThreadExecutionState(ES_CONTINUOUS) };
    }
}

/// Linux: the desktop's own "don't blank the screen" service (KDE, GNOME and others).
/// It lets go by itself when this connection closes.
#[cfg(not(windows))]
pub struct Awake {
    _bus: zbus::blocking::Connection,
}

#[cfg(not(windows))]
impl Awake {
    pub fn new() -> Option<Self> {
        let bus = zbus::blocking::Connection::session().ok()?;
        bus.call_method(
            Some("org.freedesktop.ScreenSaver"),
            "/org/freedesktop/ScreenSaver",
            Some("org.freedesktop.ScreenSaver"),
            "Inhibit",
            &("Requiem Hub", "A game is running"),
        )
        .ok()?;
        Some(Self { _bus: bus })
    }
}
