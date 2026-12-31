# Changelog

Each GitHub release shows its own section from this file.

## v0.0.41

- **Games you own in Heroic**: your Epic, GOG and Amazon games from Heroic Games Launcher now show even when they aren't installed, greyed out like Steam's, and Install opens Heroic. Games that GOG Galaxy or the Epic launcher already list aren't shown twice.
- **Find art online**: pick a cover or banner from SteamGridDB in the game details. Add your own free key in Settings → Library.
- **Steam store tags** in the Library: each game shows its top 5 tags from the Steam store ("Colony Sim", "Co-op"), next to your own. Games from GOG, Epic, Amazon and other stores get the tags of the same game on Steam. Use them in Surprise me, smart collections and the new "Steam tags" part of the left list. The × on a tag hides it on every game; bring it back, or switch store tags off, in Settings → Library.
- **PCGamingWiki** in the game details: review scores, and buttons to the game's wiki page, recommended fixes, known problems and save location.
- **While you play**: the screen stays on and the hub minimizes, then comes back when the game closes. For Steam games and programs the hub starts; switch either off in Settings → Library.
- **GameMode, MangoHud and Gamescope** (Linux) in Launch options, with scaling and a frame limit for Gamescope. For Steam games, the hub gives you the line to paste into Steam.
- **Launch options fix**: a before or after command is now kept when it's the only option you set.
- **Dialogs over Discord**: the Discord and browser panels step aside while a dialog is open, instead of covering it.

## v0.0.40

- **Notification center in the side panel**: price alerts, mod and pack updates, hub updates and friends who start a game now show at the bottom of the left panel, above Edit buttons. Read marks them read, Clear empties the list, and clicking one opens its screen. The menu scrolls if the window is too short. Settings → Notifications is still there; the "N new" text left the status bar.
- **Docked Firefox white box, second try**: the hub no longer switches off Windows' own frame drawing (that left a white area); whatever edge Firefox keeps is now cut off just outside the dock box.
- **Nolvus Dashboard shows your instance when docked**: tools that draw their own title bar (like the Nolvus Dashboard) are now docked without touching their window style at all; changing it blanked their content. The docking log says which kind each window is.
- **Steam game invites in the notification center**: when a friend invites you to a game in Steam's chat (Community tab), the invite also shows in the side panel. The Community tab has to have been opened once since the hub started.
- **Code cleanup**: removed unused code (an unused browser status command, old folder and soundtrack tiles, unused sample deals and types, dead CSS), and merged copies of the same helpers (home folder lookup, background-work wrapper). No features removed.

## v0.0.39

- **Docked Firefox has no white border**: the hub now removes every edge and the thin border Windows draws, not just the title bar.
- **Docked windows stay on top of the hub**: Firefox and docked tools now belong to the hub window, so Windows always keeps them above it (no more falling behind when you click the hub).
- **Nolvus Dashboard menus work while docked**: the hub only moves a docked window when its spot really changes. It used to move it every few seconds, which closed open menus and dropdowns.
- **Discord stays gone when it's off**: switching Discord off in Settings now closes the Discord page, any popped-out Discord window and the "Playing …" status, instead of only hiding the panel.
- **Steam friends without the Web API**: when Steam's Web API fails (or there's no key), the friends list comes from the copy Steam keeps on your PC. It shows names only, without online status.
- **Smaller download**: the app is built for size.
- **Deadlock themes (new default)**: six of them, inspired by the game's key art. Deadlock has a night-green city glow with brass and bone. Mina is midnight navy and umbrella red with sharp serifs. Rem is dreamy indigo with ghost-cyan and handwritten headings. Bebop is slate, rust and robot-eye green with art deco lettering. Venator is black and violet smoke with a flame-orange PLAY and a blackletter title. Silver is blood-moon orange with gold. Each one recolours the side panel (faint occult geometry behind it), swaps the gear logo for an occult seal, and tints the gear background. All use 2px corners, brass hairlines and corner ticks on PLAY. No logos or artwork from the game are used. If you already use another theme, pick one in Settings → Appearance.
- **Clock**: your computer's day, date and time sit at the right end of the status bar.
- **Notifications moved into Settings**: the bell is gone from the status bar. Settings → Notifications lists price alerts, mod and pack updates, hub updates and friends playing, and the status bar shows "N new" while there's something unread.
- **Hotkey**: Ctrl+Shift+R brings the hub up from anywhere (even over a game), or minimizes it if it's already in front. Change it or clear it in Settings → General.
- **Steam + GOG sales** in Market → Deals: both stores' current discounts side by side, biggest first, with Steam and "GOG DRM-Free" badges. A click opens the game in that store's tab. Price alerts work here too.
- **Setup can pick docked Firefox** (Windows): your real Firefox held inside the Browser tab, next to the built-in browser, external Firefox and off.
- **HellForge** (offline Helldivers 2 with a modding SDK) is a known tool: found in Documents\HellForge, ticked in setup, and offered on Helldivers 2.
- **Before and after commands**: in a game's Launch options, a program to run before it starts (the hub waits for it, up to 2 minutes) and one to run after it closes. Never run through a shell.
- **Play sessions and crash notice**: the hub follows games it starts (Steam games and programs) until they close, counts the sessions and time in the game's details, and puts a notification up when a game closes within 20 seconds of starting.
- **Mod snapshot before each launch** (Settings → Library, off by default): r2modman profiles and CurseForge packs get a snapshot every time you press PLAY, newest 5 kept.
- **Disk use** in the game details: the game's folder and its mod snapshots in one bar, with "Purge old snapshots" (keeps the newest).
- **Linux prefixes**: games run with Proton or Wine get "Open drive_c" and "Run Winetricks" in Launch options.
- **Deadlock mods** in Mods: the .vpk mods in Deadlock's addons folder, each with an On/Off switch (off renames it to .vpk.disabled). Download mods with Deadlock Mod Manager, which also sets the game up to load them.
- **RimWorld saved mod lists**: on RimWorld's page in Mods, pick a list saved from the game's mod menu or RimSort and press "Use this list" (close RimWorld first). The old list is kept as ModsConfig.xml.hub-backup.
- **HellForge** in Mods: its installed mods and profiles, an Open button, and "Open the SDK in VSCodium".

## v0.0.38

- **Mods launchers in one dropdown**: r2modman, Vortex, Mod Organizer 2, Wabbajack, Nolvus, OpenMW, GenLauncher and RimSort, with installed ones listed first and the rest under "Not installed". OpenMW, GenLauncher, Nolvus and Wabbajack each get a pane that opens (and docks) the launcher.
- **Bandcamp and SoundCloud** in Music, next to Spotify and Apple Music.
- **Smart collections**: a collection that fills itself from a rule (store, play time, tag, installed only) and stays up to date. Steam's dynamic collections now import as smart collections of your Steam games (Steam only saves their filters, so set the rule after).
- **Turn off Discord or the built-in browser completely**: Settings → Discord → "Discord in the hub" and Settings → Browser → Off. Switched off, they leave the side menu and never open over the hub.
- **Matrix theme**: black and terminal green with a monospace font and a new "Code rain" background (works with any theme, in its accent colour).
- **Tidier Appearance**: themes are one dropdown, and every five-colour theme (Matrix, Discord, consoles, Donut Shop, Custom) can have its colours changed, with Reset to go back.

## v0.0.37

- **Albums never merge on their own**: songs only form one album when both the album name and the artist match, so two bands' "Arcadia" stay apart. Join albums yourself with Edit album → merge.
- **Donut Shop theme**: orange, hot pink and lilac with cream stripes and sprinkles, and the side menu logo turns into a frosted donut with a rounded title font. Inspired by a holiday donut box (no real logos or artwork).

## v0.0.36

- **API keys save on every PC**: when Windows Credential Manager refuses a key (seen as "Platform failure: Windows error code 8"), the hub keeps it in an encrypted file only your Windows account can read, instead of failing. On Linux without a password store, it goes in a file only you can read.
- **Flatpak** builds again (fixed a controller permission that GitHub's builder didn't know).

## v0.0.35

- **Safer store links**: Deals decides which store a link opens in from its real web address, not from text anywhere in it. The check workflow now only gets read access.
- **File clashes** in Mods: for Vortex games, which mod's files replace another's (from Vortex's own deployment list); for r2modman profiles, mods that carry the same .dll.
- **Time to beat** in the game details: story, story plus extras, and everything, from IGDB. Add your own free Twitch app key in Settings → Library (HowLongToBeat has no API).
- **Search everything** with Ctrl+K: games, mod profiles, your songs, wishlist deals and screens in one box.
- **Notification center**: the bell in the status bar collects price alerts, mod and pack updates, hub updates and friends who start a game.
- **New themes**: Discord, Discord Nitro, Original Xbox, Xbox Series X, PlayStation 5, PlayStation 3, GameCube and SteamOS (colours and corner style inspired by each; no logos or artwork).
- **Flatpak**: each release also gets a .flatpak for Linux. Inside it, games and tools start on your system through Flatpak's host bridge.
- **Epic, EA, Ubisoft and Battle.net games** (Windows) show in the Library, each with its own entry in the launcher list. Epic and Ubisoft games start straight away; EA and Battle.net games open their launcher. Settings → Library can turn this off.
- **Linux ready?** on Stats (optional: turn it on in Settings → Library) checks your Steam games and Minecraft packs against Steam's Linux and Deck info, ProtonDB and AreWeAntiCheatYet, and sorts them into Native, Works, Needs tweaks, Won't run and Unknown. Click a group to see the games and why.
- **News for games from other stores**: GOG, Epic, Heroic and other games show the patch notes of the same game on Steam, in the game details and in What's New.
- **Shuffle, Next and Back work like Spotify**: shuffle mixes the songs in your queue (the song playing stays put), Next and Back walk that mixed order, and turning shuffle off puts the queue back in order from the current song. Back restarts a song once it is past 3 seconds. "Play next" and "Add to queue" songs play before the rest. "Shuffle all" now puts every song in the queue, shuffled, so Back and Next work there too. The old shuffle picked a random song each time, which made Back and Next look random. Opening the update check before any update is published now says so plainly.
- **See-through window fixed on Windows**: Mica, Acrylic and Clear now show behind the whole hub, not only the title bar, and switch on and off right away without restarting. The side menu follows "How solid panels are" too.
- **Tags**: give games your own tags in the game details (like "co-op" or "short"). Each tag shows up as a group in the Library list.
- **Surprise me filters**: the arrow next to Surprise me lets you pick installed only, never played, barely played or not played in 6 months, and a tag.
- **Price history**: on a Deals wishlist tile, "price history" shows the cheapest price over the last 2 years (from IsThereAnyDeal) with the lowest point marked.
- **Playtime charts**: Stats now has weekly and monthly playtime charts, and Wrapped adds days played, longest streak and busiest month. The hub counts this from now on, because stores don't keep a day-by-day history.
- **Screenshots by game**: sort games by most pictures or by name, and the All view groups pictures under each game. "Share to Discord" copies the picture and opens the Discord panel so you can paste it into a chat.
- **Controller navigation**: move around the whole hub with the D-pad or left stick, A to press, B to go back, LB/RB to switch screens, right stick to scroll, Start for couch mode.
- **Restore a settings backup** (Settings → Backups): put back your hub settings and collections from a backup. Your current settings are kept in a "before-restore" folder first.
- **Mod profiles**: save an r2modman profile's or CurseForge pack's mods under a name ("Co-op", "Vanilla+") and switch between them. Switching saves the current setup first.
- **Mod Organizer, Wabbajack and Nolvus** (Mods → Mod Organizer): Nolvus and Mod Organizer setups are found by themselves, and you can add a Wabbajack list. Play starts SKSE (or any program set up in Mod Organizer) through Mod Organizer. Pick the list's .wabbajack file to see how much is downloaded and installed.
- **Load order and warnings** for Skyrim, Fallout, Oblivion and Starfield: each plugin with warnings for missing masters, masters loading too late, and what LOOT's masterlist says (dirty plugins, mods that don't work together, missing patches). "Sort with LOOT" opens LOOT on the game. Mod Organizer setups also list which mods replace each other's files.
- **Mod update checks**: Minecraft packs get a "Check mods" button that asks Modrinth for newer versions, missing required mods and clashing mods. Mod Organizer setups check Nexus Mods (add your own Nexus key in Settings → Library).
- **Proton or Wine per game** (Linux): Windows games you added can run with any Proton or Wine build (system, Lutris or Bottles), each in its own prefix.
- **Import Steam collections**: copy your Steam collections into the hub (Library → Collections → Import from Steam). Steam's own files are only read.
- **Setup and installer**:
  - First-run setup now lets you pick the theme, accent colour and background, choose which screens to show, and bring your settings back from a backup (also from another computer, Windows or Linux; folders and programs that don't exist there are found again).
  - **Start with the computer** (setup, or Settings → General).
  - **Portable version**: a zip that runs from a USB stick or any folder. Everything stays in a "Requiem Hub Data" folder next to it.
  - The Windows installer has the Requiem look, offers a desktop shortcut, adds a Start menu entry, and its uninstaller asks whether to delete your hub data (unticked = kept).
  - Settings → Backups → "Restore from another folder…" for backups on another drive.
- **Deals, much more**:
  - **GOG wishlist**: "Add GOG wishlist" reads it through the GOG Store tab's sign-in (sign in there first). Games on both wishlists show once.
  - **Lowest ever** badge when today's best price matches the all-time low.
  - **Filters**: Steam Deck rating, genre, minimum discount and a max price. They're remembered.
  - **Hide games I own** on any store in your Library (on by default).
  - **Bundles**: live Humble, Fanatical and other bundles with games from your wishlists, with the tier price and days left.
  - **Sale calendar**: Steam's announced sales and fests with how many days are left.
  - Cheapest store stays legit only: IsThereAnyDeal lists official stores, so key resellers never show up.

## v0.0.33

- **Make the hub yours** (Settings → Appearance):
  - **Background**: the animated gear core, a plain colour, your own picture or video, a Wallpaper Engine video wallpaper, or a see-through window that shows your desktop (with Mica, Acrylic or clear glass on Windows). Wallpaper Engine scenes show live through the see-through window. Pictures and videos can be darkened.
  - **Text**: pick a font and the size of everything.
  - **Panels**: rounded or square corners, how solid panels are, and how much they blur.
  - **Layout**: compact mode and a Library cover size slider.
  - **Accent from the cover**: tabs and highlights take the colour of the game you select.
  - **Animations**: full, quick or off.
  - **Side menu**: your own title, subtitle and logo. In Edit buttons you can now drag buttons to move them.
  - **Theme files**: save your look to a file, share it, and load it back.
- **What's New is in your language**: Steam's news feed includes posts in every language a developer writes in, so a Russian Ready or Not post showed up. Posts written mostly in other alphabets (Cyrillic, Chinese and so on) are now skipped.

## v0.0.32

- **My music is now a full music app**: Albums, Artists, Songs, Playlists and Queue views.
- **Songs**: one table of every song with cover, title, artist, album, year, date added and length. Click a column to sort, search, and pick My music, Steam soundtracks or both. Play all, shuffle, queue them or add them to a playlist.
- **Playlists**: make, rename, reorder and delete playlists. Add songs from the ⋯ menu on any song, or a whole album or search result at once. Playlists can mix your own songs and Steam soundtracks.
- **Queue**: Play next and Add to queue on any song; see what's up next, move songs up or down, take them out, or clear the rest.
- **Artists**: every artist in a list, with their albums beside it. Albums can also be sorted by Recently added.
- Back (⏮) now restarts the song if it's past the first few seconds, like other players. The player bar shows each song's own cover and artist.
- **Settings → Music**: hide the Spotify, Apple Music or YouTube Music tab if you don't use it.
- **Albums no longer split in two** when some songs have an album artist tag and others don't (or spell the album name a little differently). Songs in the same folder always stay one album.
- **Edit album**: change an album's name, album artist, year, genre or cover picture, or merge one album into another (and split it back). Changes stay in the hub; your song files aren't touched.
- Keyboard media keys (play/pause, next, previous) control the hub's player, and the Windows media pop-up shows the song and cover.
- **Play counts**: a song counts once you've heard half of it (or 4 minutes). A Plays column in Songs, plus **Most played** and **Recently played** lists in Playlists that fill themselves.
- **Equalizer**: the new Sound button on the player bar has presets (Bass boost, Rock, Vocal, Late night…) and five sliders. **Even out volume** makes quiet and loud songs play at about the same level, using the song's ReplayGain tag when it has one.
- **Drag and drop**: drag songs or whole albums onto a playlist (a drop bar pops up with your playlists, the queue and New playlist), and drag songs inside a playlist to reorder them.
- **Import and export playlists** as .m3u / .m3u8 files, to move them to and from other music apps.

## v0.0.31

- **New Library, like Steam's**: Grid and Shelves are now one **Home** page with What's New (news from games you played lately), Recent Games (the last one big, with a Play button), and your shelves. Add a shelf at the top; each shelf has its own Sort by.
- **Left list**: Home and Collections buttons, a dropdown to pick the launcher (All games, Steam, GOG, Heroic, Lutris, itch.io, Minecraft packs, your own games), an installed-only switch, search, and collections and folders you fold open. Drag a game onto a collection to file it.
- **Minecraft is a collection** now (your CurseForge, Prism and Modrinth packs), not its own tab.
- The game panel only opens when you pick a game, and has a close button.
- **Soundtracks moved to Music**, with search, sort, shuffle (one album or everything) and repeat (all or one song).
- **Spotify in Music**: see what's playing, play/pause, skip, search, and open Liked songs or your Library (Windows; uses the Spotify app's own media keys).
- **My music**: drop your own songs in `Music\Requiem Hub` (Open my music folder makes it) or add any folder. Album, artist, year, genre, track number, length, cover and the description/comment are read from the song files. Your iTunes and Apple Music song folders are found by themselves.
- **Apple Music and YouTube Music** players inside the Music screen (sign in with your own account).
- **New side menu look**: the gear-and-eye mark, Menu and App sections, icon tiles that turn brass on the open screen, and little bars on Music while a song plays.
- Market → Deals: if other stores' prices (IsThereAnyDeal) can't load, the page now says why, for example a key that isn't accepted, instead of quietly showing only Steam prices.
- Release notes on GitHub now always include the list of changes.

## v0.0.30

- **Collections page**: big tiles for each collection, like Steam's. Use your own picture or a collage of the game covers, make new collections from the first tile, and fold open the list on the left to see each collection's games. Favorites and Play next show there too.
- **Shelves**: a new Library view with rows of games. Add, remove, reorder and sort shelves: Recent, Play next, Favorites, All games, Installed, Uncategorized, or any collection or folder. Switch between Grid, Shelves and Collections at the top of the Library.
- **Custom pictures** for folders and collections.
- **Surprise me**: picks a random installed game for when you can't decide.
- **Quick launch (Ctrl+K)**: type part of a game's name, then press Enter to play.
- **Wishlist price alerts**: set a price on any wishlist game. The hub tells you when it drops to or below that price.
- **Screenshot viewer**: full screen, with arrow keys, copy to clipboard, and delete (to the Recycle Bin, after you confirm).
- **Games in common**: click a Steam friend to see the games you both own.
- **Year in review** card on Stats.
- **Linux ready badge** from ProtonDB ratings, on tiles and in the game panel.
- **Notes** for each game.
- **Play-time goals**: set "play N more hours (by a date)" on a game and follow your progress on Stats.
- **Last working mod setup**: save a copy of an r2modman profile or CurseForge pack's mods and configs, and restore it if an update breaks it. Saves and worlds are never touched.
- **Couch mode** now covers Deals and Screenshots too. Switch between them with LB / RB.
- **Hub backup**: settings, collections, notes and custom pictures are copied to your backup folder (for example the Seagate drive).
- Stats table: sortable columns, store filter, "not played in 6+ months" filter, achievements column, playtime bars, click a row to open the game, and CSV export.
- Games start almost instantly, with a "Starting…" message while they open.
- ProtonDB button on Steam games.
- Modrinth App: play time and versions are read correctly on newer Modrinth App versions.

## v0.0.29

- Search box in the Stats played-games table.

## v0.0.28

- Screenshots: search by game, and pick a date range for one game's pictures.

## v0.0.27

- Stats count every Steam game you own, installed or not, using your play time across all PCs.
- Achievements tile on Stats.

## v0.0.26

- Rename r2modman profiles in the Mods list. The names are kept in the hub only, so r2modman's folders never change.

## v0.0.25

- Fixed Risk of Rain 2 and Valheim r2modman profiles showing as their dedicated servers and not launching.

## v0.0.24

- uBlock Origin Lite and Privacy Badger for the built-in browser (Windows), switched on in Settings → Browser.

## v0.0.23

- CurseForge play time shows in the Library and on Stats.
- Fixed the game banner not showing.
- Resize the game details panel by dragging its edge.
- Favourite friends: they always show first.

## v0.0.22

- Fixed blank thumbnails on the Screenshots page.

## v0.0.21

- New gear-and-eye app icon.

## v0.0.20

- Wishlist deals compare Steam, GOG and the cheapest store, with the all-time low (IsThereAnyDeal).
- Lutris and minigalaxy games in the Library.
- CurseForge pack update alerts.
- Discord status shows the game you're playing.
- Every build is published on the Releases page.
