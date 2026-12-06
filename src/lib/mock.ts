// Placeholder data for the M0 skeleton. Step 2 replaces the library with a real Steam scan.
import type { Deal, Game, ToolInfo } from "./types";

const steam = (appid: string, title: string, minutes: number, installed = true): Game => ({
  id: `steam:${appid}`,
  title,
  source: "steam",
  nativeId: appid,
  installed,
  playtimeMinutes: minutes,
  launch: { type: "uri", uri: `steam://rungameid/${appid}` },
  boundToolIds: appid === "294100" ? ["rimsort"] : [],
});

export const MOCK_GAMES: Game[] = [
  steam("294100", "RimWorld", 61_200),
  steam("1144200", "Ready or Not", 3_060),
  steam("394360", "Hearts of Iron IV", 24_000),
  steam("281990", "Stellaris", 9_500),
  steam("1158310", "Crusader Kings III", 7_200),
  steam("553850", "HELLDIVERS 2", 4_100),
  steam("548430", "Deep Rock Galactic", 5_600),
  steam("334920", "Zero-K", 900, false),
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
  id, name, kind, os: { windows: true, linux, linuxNote }, detected: false, boundGameIds: bound, enabled: true, pinned: id === "rimsort", supportedHere: linux,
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

const usd = (cents: number) => ({ amountMinor: cents, currency: "USD" });
const deal = (title: string, steamId: string, gogSlug: string | null, base: number, steamNow: number, gogNow?: number): Deal => {
  const listings: Deal["listings"] = [
    { store: "steam", storeId: steamId, title, url: `https://store.steampowered.com/app/${steamId}`, price: usd(steamNow), basePrice: usd(base), discountPercent: Math.round((1 - steamNow / base) * 100) },
  ];
  if (gogSlug && gogNow !== undefined) {
    listings.push({ store: "gog", storeId: gogSlug, title, url: `https://www.gog.com/en/game/${gogSlug}`, price: usd(gogNow), basePrice: usd(base), discountPercent: Math.round((1 - gogNow / base) * 100) });
  }
  const best = listings.reduce((a, b) => (b.price.amountMinor < a.price.amountMinor ? b : a));
  return { gameKey: steamId, title, listings, bestStore: listings.length > 1 ? best.store : undefined };
};

export const MOCK_DEALS: Deal[] = [
  deal("Cyberpunk 2077", "1091500", "cyberpunk_2077", 5999, 2999, 2399),
  deal("Frostpunk 2", "1601580", "frostpunk_2", 4499, 2699, 2699),
  deal("Kenshi", "233860", "kenshi", 2999, 1499, 1199),
  deal("Against the Storm", "1336490", "against_the_storm", 2999, 1799, 1949),
  deal("Factorio", "427520", null, 3500, 3500),
  deal("Baldur's Gate 3", "1086940", "baldurs_gate_iii", 5999, 4799, 4799),
];

export const SPLASHES = [
  "Now with 100% more brass!",
  "The eye is watching your backlog.",
  "Penguin approved.",
  "1000 hours of RimWorld and counting.",
  "Gears turn, mods load.",
  "No telemetry. Just vibes.",
];
