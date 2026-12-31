<p align="center">
  <img src="docs/banner.svg" alt="Requiem Hub" width="100%">
</p>

<p align="center">
  <a href="https://github.com/SculkTech/requiem-hub/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/SculkTech/requiem-hub?style=for-the-badge&labelColor=1b1726&color=c8933f&label=release"></a>
  <a href="https://github.com/SculkTech/requiem-hub/actions/workflows/check.yml"><img alt="Checks" src="https://img.shields.io/github/actions/workflow/status/SculkTech/requiem-hub/check.yml?branch=main&style=for-the-badge&labelColor=1b1726&color=3fd6c8&label=checks"></a>
  <img alt="Windows and Linux" src="https://img.shields.io/badge/windows%20%7C%20linux-7b5cc4?style=for-the-badge&labelColor=1b1726&label=runs%20on">
  <img alt="Tauri 2" src="https://img.shields.io/badge/tauri%202-rust%20%2B%20react-7b5cc4?style=for-the-badge&labelColor=1b1726&label=built%20with">
</p>

<p align="center">
  <b>One desktop app for every game you own, the mods you run, the tools you use and the deals you're waiting for.</b><br>
  Dressed in the <i>Requiem of Gears</i> look: graphite slabs, purple edge tabs, one brass button per screen, and a gear core with a watching teal eye.
</p>

<p align="center">
  <a href="#-download"><b>Download</b></a> ·
  <a href="#-features"><b>Features</b></a> ·
  <a href="#-screenshots"><b>Screenshots</b></a> ·
  <a href="#-privacy-and-api-keys"><b>Privacy</b></a> ·
  <a href="#-build-it-yourself"><b>Build</b></a>
</p>

<p align="center">
  <img src="docs/screenshots/library.png" alt="Requiem Hub library with game details, achievements and news" width="92%">
</p>

---

## ⬇ Download

Grab the newest build from **[Releases](https://github.com/SculkTech/requiem-hub/releases/latest)**.

| System             | File                                                                     |
| ------------------ | ------------------------------------------------------------------------ |
| Windows 10 / 11    | `Requiem Hub_<version>_x64-setup.exe` (or the `.msi`)                    |
| Linux, any distro  | `.AppImage`: make it executable and run it                               |
| Debian / Ubuntu    | `.deb`                                                                   |
| Fedora / Bazzite   | `.rpm` (on Bazzite, the AppImage is the easiest)                         |
| Any Flatpak distro | `.flatpak`: `flatpak install --user RequiemHub_<version>_x86_64.flatpak` |

> [!NOTE]
> The installers aren't code-signed yet, so Windows SmartScreen will warn you the first time. Choose **More info → Run anyway**.

## ✦ Features

<table>
<tr>
<td width="50%" valign="top">

### 🎮 Library

- Every launcher in one grid: **Steam, GOG Galaxy, Epic Games, EA app, Ubisoft Connect, Battle.net, Heroic (Epic/GOG/Amazon), Lutris, minigalaxy, itch.io**, plus games you add yourself
- **Minecraft packs** from CurseForge, Prism Launcher and the Modrinth App
- Real playtime, covers and banners, with your own art if you prefer
- Steam **achievements**, **news** (for games from other stores too) and **friends now playing**
- **Time to beat** for each game (from IGDB, with your own free Twitch app key)
- A **Steam-style Home**: What's New from your games, Recent Games, and shelves you add, remove and sort
- A **left list** with folding collections, a launcher picker (All, Steam, GOG, Heroic, Minecraft packs…) and drag-to-file
- **Collections** page with your own pictures; Minecraft packs get their own collection automatically
- **Steam store tags** on your games (other stores' games too, matched by name), for filters and smart collections
- Favourites, folders, **tags**, **Play next** and hidden games
- **Notes** and **play-time goals** per game, a **Linux ready** badge from ProtonDB, and **Surprise me** (with filters) when you can't decide
- **Launch options** per game (and Proton or Wine on Linux), stored in the hub only, so Steam's files are never touched
- Epic, GOG and Amazon games you **own but haven't installed** (through Heroic), **covers and banners from SteamGridDB** (with your own free key) and **PCGamingWiki** scores, fixes and save locations
- The **screen stays on** and the hub steps aside while you play; **GameMode, MangoHud and Gamescope** switches on Linux
- **Import Steam collections** one way into the hub

</td>
<td width="50%" valign="top">

### 🏷 Market

- **Steam, GOG and itch.io stores** built right in
- **Wishlist deals**: each game shows its Steam price, its GOG price and the cheapest legit store, with the all-time low (prices from [IsThereAnyDeal](https://isthereanydeal.com/))
- A **Cheaper at …** badge when another store beats Steam
- **Price alerts**: get told when a wishlist game drops under your price
- **Price history**: a graph of the cheapest price over the last 2 years
- **GOG wishlist**, **Lowest ever** badges, filters (Steam Deck, genre, discount, price), **hide games you own**, live **bundles** (Humble, Fanatical…) and a **Steam sale calendar**

### 🧩 Mods

- **r2modman** profiles with _Start modded_, **Vortex** games and **RimSort**
- Update alerts for Thunderstore, Modrinth, CurseForge and Nexus Mods
- **Mod Organizer 2, Wabbajack lists and Nolvus**: start them, follow a Wabbajack install, see overlapping files and Nexus updates
- **Load order checks** for Bethesda games (missing masters, LOOT's notes) and **Sort with LOOT**
- **File clashes** for Vortex and r2modman: which mods give the same files
- **Mod check** for Minecraft packs through Modrinth: updates, missing required mods, clashes
- **Mod profiles** you can switch between
- **Last working mod setup**: save an r2modman profile or CurseForge pack's mods and configs, and restore them if an update breaks something

</td>
</tr>
<tr>
<td valign="top">

### 🛠 Tools and Browser

- **Snap-dock**: your mod tools, Firefox or Spotify sit inside the hub's screen and pop back out when you undock them
- Built-in browser and a Discord panel that loads Discord's own web app
- **Music**: Spotify (now playing, play/pause/skip, search, Liked songs), Apple Music and YouTube Music players, **My music** (your own song folder plus iTunes / Apple Music files, with tags and covers read from the files; Albums, Artists, sortable Songs, Playlists and a Queue, play counts, an equalizer, drag and drop, .m3u import/export) and your Steam soundtracks, with shuffle and repeat

### 📊 Stats and 🖼 Screenshots

- Total playtime, most played games, playtime by store, your backlog, **weekly and monthly playtime charts**, a **Year in review** and goal progress, plus an optional **Linux ready?** check that sorts your games into Native, Works, Needs tweaks and Won't run
- Every Steam screenshot in one gallery, grouped by game, with a full-screen viewer (copy, delete, share to Discord)

</td>
<td valign="top">

### ✨ Comfort

- **Controller navigation** across the whole hub
- **Couch mode** for the TV and a controller (<kbd>Ctrl</kbd>+<kbd>B</kbd> or <kbd>Start</kbd>): games, deals and screenshots
- **Search everything**: <kbd>Ctrl</kbd>+<kbd>K</kbd> finds games, mod profiles, your songs, wishlist deals and screens; Enter plays or opens
- **Notification center** (the bell): price alerts, mod and pack updates, hub updates and friends who start a game
- **Themes** inspired by Discord, Discord Nitro, the original Xbox, Xbox Series X, PlayStation 5 and 3, GameCube and SteamOS, a Donut Shop theme with its own donut logo, besides Requiem, AE2, Steam and your own colours
- **Games in common** with any Steam friend
- **Themes and looks**: Requiem, AE2 terminal, Steam dark, or your own colours; your own background picture or video, Wallpaper Engine wallpapers, a see-through window, fonts, size, corners, glass, compact mode, cover size and shareable theme files
- **Portable version** (runs from a USB stick), **start with the computer**, and a first-run setup that picks your look, screens and tools
- **Backups** of saves (through Ludusavi), any folders, and the hub's own settings, collections and notes to a drive or cloud folder you pick, and restore the settings later
- **Discord status** shows "Playing …" while a game runs
- Pop any screen out to a second monitor, foldable side panel, keyboard shortcuts

</td>
</tr>
</table>

## 🖼 Screenshots

<table>
<tr>
<td width="50%"><img src="docs/screenshots/market.png" alt="Wishlist deals comparing Steam, GOG and the cheapest store"><p align="center"><sub><b>Market:</b> wishlist price comparison</sub></p></td>
<td width="50%"><img src="docs/screenshots/stats.png" alt="Stats screen with total playtime and most played games"><p align="center"><sub><b>Stats:</b> where your hours went</sub></p></td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/mods.png" alt="Mods screen with r2modman profiles"><p align="center"><sub><b>Mods:</b> r2modman, Vortex and RimSort in one place</sub></p></td>
</tr>
</table>

<sub>The screenshots come from the browser preview, so the covers are placeholders and the data is sample data.</sub>

## 🔒 Privacy and API keys

- The hub only **reads** other launchers' data. The exceptions are things you ask for: turning a Minecraft mod on or off, r2modman's _Start modded_, restoring a saved mod setup, and deleting a screenshot (it goes to the Recycle Bin).
- It collects nothing about you and sends nothing anywhere except the stores and services you use through it.
- **API keys never live in this repository.** You can add your own key under **Settings**, where it's stored in your system's keyring.
- Discord runs Discord's own website in a sandboxed panel that has no access to your files. The "Playing …" status goes through the Discord app on your PC. The hub never uses tokens or self-bots.

Settings live in `config.toml`:

- **Linux:** `~/.config/app.requiemhub.desktop/config.toml`
- **Windows:** `%AppData%\app.requiemhub.desktop\config.toml`

You can edit that file by hand. A bad value falls back to a safe default.

## 🔧 Build it yourself

You need **Node.js 22+** and **Rust 1.92+**. On Linux, also install the WebKitGTK packages:

```sh
# Ubuntu / Debian
sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf
# Fedora / Bazzite (inside a toolbox or distrobox)
sudo dnf install webkit2gtk4.1-devel libappindicator-gtk3-devel librsvg2-devel patchelf
```

```sh
npm install
npm run tauri dev     # run with live reload
npm run tauri build   # installers land in src-tauri/target/release/bundle/
```

`npm run dev` on its own opens the screens in a normal browser with sample data, which is handy for quick looks.

Every release is built by GitHub Actions (**Actions → build → Run workflow**). Bump the version first, because each run publishes release `v<version>`.

<details>
<summary><b>Linux: blank window?</b></summary>

This mostly happens on NVIDIA cards. Start the app with one of these, trying them in order:

```sh
__NV_DISABLE_EXPLICIT_SYNC=1 requiem-hub
WEBKIT_DISABLE_DMABUF_RENDERER=1 requiem-hub
WEBKIT_DISABLE_COMPOSITING_MODE=1 requiem-hub
```

</details>

## 🙏 Credits

- **Look:** the Requiem of Gears UI design system, from the Requiem of Gears modpack.
- **Fonts:** [Monocraft](https://github.com/IdreesInc/Monocraft) and [Inter](https://rsms.me/inter/) (SIL OFL 1.1). Steam's Motiva Sans is used when it's installed and is never bundled.
- **Icons:** [Lucide](https://lucide.dev/) (ISC).
- **Prices:** [IsThereAnyDeal](https://isthereanydeal.com/).

<sub>Requiem Hub is a personal project and isn't affiliated with Valve, GOG, Epic, Amazon, Overwolf/CurseForge, Modrinth, Thunderstore, Nexus Mods, Discord, Spotify, Mozilla or IsThereAnyDeal. Store names appear as plain text only.</sub>
