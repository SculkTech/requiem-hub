# Requiem Hub

One desktop app for your games, mod tools and game deals, dressed in the **Requiem of Gears** look: graphite slabs, purple tabs, one brass button per screen, and a gear core with a watching teal eye.

Runs on **Linux** (Wayland and X11) and **Windows 10/11**. Built with Tauri 2 (Rust) and React.

> Status: **step 2 of 5 (library)**. Real Steam library, mod tools, setup wizard, Firefox button and a Discord window work. Market deals still show sample prices.

## What's planned

| Step | What you get |
|---|---|
| 1. Skeleton ✅ | Window, tabs, side panel, Requiem buttons, settings saved to `config.toml` |
| 2. Library ✅ | Real Steam games with playtime and covers, PLAY, mod-tool detection, first-run setup, Firefox button |
| 3. Market | Steam vs GOG prices via IsThereAnyDeal (your own free key) |
| 4. Extras | GOG (Galaxy on Windows, Heroic/Lutris/minigalaxy on Linux), CurseForge (your own key), Discord "Playing …" |
| 5. Polish | First real release (`v0.1.0`) |

Things it will **not** do, on purpose: show Discord friends or chat (Discord doesn't allow it for unapproved apps), put Firefox *inside* the window (impossible on Wayland), buy things inside the app, ship anyone's API keys, or write to Steam/GOG's own files.

## Discord

"Open Discord here" opens Discord's own web app (discord.com/app) in a window beside the hub. You sign in there yourself, the same as in any browser. That window can only load Discord's site and has no access to the hub's commands or your files. Links posted in chat open in your normal browser.

## Where your settings live

- Linux: `~/.config/app.requiemhub.desktop/config.toml`
- Windows: `%AppData%\app.requiemhub.desktop\config.toml`

You can edit it by hand. Bad values fall back to safe defaults, and keys the app doesn't know are kept. API keys are never written there.

## Build it yourself

You need Node.js 22+ and Rust 1.92+. On Linux also install the WebKitGTK packages:

```sh
# Ubuntu/Debian
sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf
# Fedora / Bazzite (in a toolbox or distrobox container)
sudo dnf install webkit2gtk4.1-devel libappindicator-gtk3-devel librsvg2-devel patchelf
```

Then:

```sh
npm install
npm run tauri dev     # run it with live reload
npm run tauri build   # make installers in src-tauri/target/release/bundle/
```

`npm run dev` on its own opens the screens in a normal browser for quick looks (nothing is saved there).

## Releases

GitHub Actions builds everything. Push a tag like `v0.1.0` and a draft release appears with `.msi` and `-setup.exe` (Windows) plus `.deb`, `.rpm` and `.AppImage` (Linux). The installers are unsigned, so Windows SmartScreen will warn the first time.

## Linux graphics trouble

If the window is blank (mostly NVIDIA), start it with one of these, trying them in order:

```sh
__NV_DISABLE_EXPLICIT_SYNC=1 requiem-hub
WEBKIT_DISABLE_DMABUF_RENDERER=1 requiem-hub
WEBKIT_DISABLE_COMPOSITING_MODE=1 requiem-hub
```

## Credits and notices

- Look: Requiem of Gears UI design system.
- Fonts: [Monocraft](https://github.com/IdreesInc/Monocraft) and [Inter](https://rsms.me/inter/), both SIL Open Font License 1.1.
- Price data (step 3): [IsThereAnyDeal](https://isthereanydeal.com/).
- Not affiliated with Valve, GOG, Overwolf/CurseForge, Discord, Mozilla or IsThereAnyDeal. Store names appear as plain text only.
