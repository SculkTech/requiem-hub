// Placeholder data for the M0 skeleton. Step 2 replaces the library with a real Steam scan.
import type { Game, Soundtrack, ToolInfo } from "./types";

const NOW = Math.floor(Date.now() / 1000);
const steam = (appid: string, title: string, minutes: number, installed = true, daysAgo?: number): Game => ({
  id: `steam:${appid}`,
  title,
  source: "steam",
  nativeId: appid,
  installed,
  playtimeMinutes: minutes,
  lastPlayed: daysAgo === undefined ? null : NOW - Math.round(daysAgo * 86400),
  launch: { type: "uri", uri: `steam://rungameid/${appid}` },
  boundToolIds: appid === "294100" ? ["rimsort"] : [],
});

export const MOCK_GAMES: Game[] = [
  steam("294100", "RimWorld", 61_200, true, 0.1),
  steam("1144200", "Ready or Not", 3_060, true, 1),
  steam("394360", "Hearts of Iron IV", 24_000, true, 4),
  steam("281990", "Stellaris", 9_500),
  steam("1158310", "Crusader Kings III", 7_200),
  steam("553850", "HELLDIVERS 2", 4_100, true, 20),
  steam("548430", "Deep Rock Galactic", 5_600, true, 12),
  steam("334920", "Zero-K", 900, false),
  { id: "epic:Fortnite", title: "Fortnite", source: "epic", nativeId: "Fortnite", installed: true, launch: { type: "uri", uri: "" }, boundToolIds: [] },
  { id: "heroic:legendary:Alan", title: "Alan Wake", source: "heroic", nativeId: "Alan", installed: false, subtitle: "Heroic · Epic", launch: { type: "uri", uri: "" }, boundToolIds: [] },
  { id: "battlenet:Diablo IV", title: "Diablo IV", source: "battlenet", nativeId: "Diablo IV", installed: true, launch: { type: "exec", exe: "", args: [] }, boundToolIds: [] },
  {
    id: "curseforge:requiem",
    title: "Requiem of Gears (Minecraft)",
    source: "curseforge",
    nativeId: "requiem",
    installed: true,
    playtimeMinutes: 2_400,
    launch: { type: "exec", exe: "", args: [] },
    boundToolIds: [],
  },
  {
    id: "r2modman:LethalCompany/Friends",
    title: "Lethal Company",
    source: "r2modman",
    nativeId: "1966720",
    installed: true,
    subtitle: "Friends · 42 mods · bepinex",
    launch: { type: "tool", toolId: "r2modman", args: [] },
    boundToolIds: ["r2modman"],
  },
];

const tool = (id: string, name: string, kind: ToolInfo["kind"], linux: boolean, linuxNote?: string, bound: string[] = []): ToolInfo => ({
  id,
  name,
  kind,
  os: { windows: true, linux, linuxNote },
  detected: false,
  boundGameIds: bound,
  enabled: true,
  pinned: id === "rimsort",
  supportedHere: linux,
});

export const MOCK_TOOLS: ToolInfo[] = [
  tool("rimsort", "RimSort", "mod_manager", true, undefined, ["steam:294100"]),
  tool("vortex", "Vortex", "mod_manager", false, "Windows only. Wine is unsupported."),
  tool("deadlock_mod_manager", "Deadlock Mod Manager", "mod_manager", true),
  tool("genlauncher", "GenLauncher", "mod_manager", false, "Windows only."),
  tool("age_of_the_ring", "Age of the Ring", "launcher", false, "Lutris/Wine only, may fail."),
  tool("hytale", "Hytale Launcher", "launcher", true),
  tool("vintage_story", "Vintage Story", "game", true),
  tool("gameranger", "GameRanger", "launcher", false, "Windows and Mac only."),
  tool("vscodium", "VSCodium", "utility", true),
  tool("razer_cortex", "Razer Cortex", "utility", false, "Windows only."),
];

const album = (appId: string, title: string, gameId: string, songs: string[]): Soundtrack => ({
  appId,
  title,
  dir: "",
  gameId,
  tracks: songs.map((t, i) => ({ title: t, path: `${appId}/${i + 1}.mp3` })),
});

export const MOCK_SOUNDTRACKS: Soundtrack[] = [
  album("1149640", "RimWorld Soundtrack", "steam:294100", ["Riverside", "Gathering Storm", "Night Raid", "Harvest", "Quiet Days"]),
  album("1590500", "Deep Rock Galactic OST", "steam:548430", ["Rock and Stone", "Into the Abyss", "Drop Pod", "Mission Complete"]),
  album("1205470", "Hearts of Iron IV Soundtrack", "steam:394360", ["Overture", "Steel and Thunder", "The Long Front"]),
];

const song = (n: number, title: string, artist: string, album: string, year: number, genre: string, seconds: number, comment?: string) => ({
  title,
  path: `my/${album}/${n}.mp3`,
  artist,
  album,
  genre,
  year,
  number: n,
  seconds,
  comment,
  added: Math.floor(Date.now() / 1000) - (n * 5 + year - 2000) * 86400,
});

export const MOCK_MY_MUSIC = {
  folders: [
    { path: "C:\\Users\\you\\Music\\Requiem Hub", kind: "mine" as const, exists: true, songs: 4 },
    { path: "C:\\Users\\you\\Music\\iTunes\\iTunes Media", kind: "itunes" as const, exists: true, songs: 3 },
  ],
  protected: 2,
  albums: [
    {
      appId: "my:1",
      title: "Brass Age",
      dir: "",
      artist: "The Gearwrights",
      year: 2024,
      genre: "Rock",
      tracks: [
        song(1, "Wind the Spring", "The Gearwrights", "Brass Age", 2024, "Rock", 214, "Recorded live in one take."),
        song(2, "Teal Eye", "The Gearwrights", "Brass Age", 2024, "Rock", 187),
        song(3, "Steam Choir", "The Gearwrights", "Brass Age", 2024, "Rock", 243),
        song(4, "Last Cog", "The Gearwrights", "Brass Age", 2024, "Rock", 301),
      ],
    },
    {
      appId: "my:2",
      title: "Night Shift",
      dir: "",
      artist: "Low Orbit",
      year: 2019,
      genre: "Electronic",
      tracks: [
        song(1, "Afterglow", "Low Orbit", "Night Shift", 2019, "Electronic", 256),
        song(2, "Signal", "Low Orbit", "Night Shift", 2019, "Electronic", 198),
        song(3, "Drift", "Low Orbit", "Night Shift", 2019, "Electronic", 222),
      ],
    },
  ],
};
