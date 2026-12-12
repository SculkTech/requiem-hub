import { useEffect } from "react";
import { marketWishlist, onGameSession, packUpdate, r2modmanUpdates, steamFriends, updateCheck } from "../lib/backend";
import { notify } from "../lib/notify";
import { alertsHit } from "../lib/prices";
import type { Game } from "../lib/types";
import { getUserData, loadUserData, setUserData } from "../lib/userdata";
import type { Sessions } from "./library/DiskBox";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Background checks that feed the notification center (a little after start, friends every 10 minutes). */
export function Notifier({ games }: { games: Game[] }) {
  // Sessions of games the hub started; one that ends within 20 seconds probably crashed.
  const titles = new Map(games.map((g) => [g.id, g.title]));
  useEffect(() => {
    const off = onGameSession(async ({ gameId, secs }) => {
      await loadUserData();
      const all = getUserData<Sessions>("sessions", {});
      const s = all[gameId] ?? { count: 0, secs: 0, last: 0 };
      setUserData("sessions", { ...all, [gameId]: { count: s.count + 1, secs: s.secs + secs, last: Date.now() } });
      if (secs < 20)
        notify(
          `crash:${gameId}:${Date.now()}`,
          `${titles.get(gameId) ?? "A game"} closed ${secs} s after starting. It may have crashed: check its log, or put back a mod snapshot in its details.`,
          "library",
        );
    });
    return () => void off.then((f) => f());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games]);
  // Game invites from Steam's web chat (Community tab), once it has been opened.
  useEffect(() => {
    const off = import("@tauri-apps/api/event")
      .then(({ listen }) =>
        listen<{ title: string; body: string }>("steam:invite", ({ payload: p }) =>
          notify(`invite:${p.title}:${p.body}:${Math.floor(Date.now() / 60_000)}`, [p.title, p.body].filter(Boolean).join(": ") || "Steam game invite", "community"),
        ),
      )
      .catch(() => () => {});
    return () => void off.then((f) => f());
  }, []);
  useEffect(() => {
    const t = window.setTimeout(async () => {
      updateCheck()
        .then((u) => u.available && notify(`hub:${u.available}`, `Requiem Hub ${u.available} is out. Install it from Settings → About.`, "settings"))
        .catch(() => {});
      await loadUserData();
      const alerts = getUserData<Record<string, number>>("priceAlerts", {});
      if (Object.keys(alerts).length)
        marketWishlist()
          .then((d) => alertsHit(d, alerts).forEach((h) => notify(`price:${h.id}:${h.price}`, `${h.title} is ${h.price}, at or under your alert price.`, "market")))
          .catch(() => {});
    }, 20_000);
    return () => window.clearTimeout(t);
  }, []);

  // Updates for the packs and mod profiles you played most recently.
  const recent = games
    .filter((g) => g.source === "modrinth" || g.source === "r2modman")
    .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
    .slice(0, 8)
    .map((g) => `${g.id}\n${g.title}\n${g.source}`)
    .join("\n\n");
  useEffect(() => {
    if (!recent) return;
    const t = window.setTimeout(async () => {
      for (const [id, title, source] of recent.split("\n\n").map((r) => r.split("\n"))) {
        if (source === "modrinth") {
          const u = await packUpdate(id);
          if (u) notify(`pack:${id}:${u[1]}`, `${title}: version ${u[1]} is out (you have ${u[0]}).`, "library");
        } else {
          const u = await r2modmanUpdates(id).catch(() => []);
          if (u.length) notify(`r2:${id}:${u.map((x) => x.file + x.latest).join()}`, `${title}: ${plural(u.length, "mod update")} on Thunderstore.`, "mods");
        }
      }
    }, 40_000);
    return () => window.clearTimeout(t);
  }, [recent]);

  // Friends who start a game (once per friend, game and day).
  useEffect(() => {
    const seen = new Set<string>();
    let first = true;
    const check = () =>
      steamFriends()
        .then((f) => {
          const day = new Date().toDateString();
          for (const x of f.filter((x) => x.game)) {
            const k = `${x.steamid ?? x.name}:${x.gameId ?? x.game}`;
            // Friends already playing when the hub starts aren't news.
            if (!first && !seen.has(k)) notify(`friend:${k}:${day}`, `${x.name} started playing ${x.game}.`, "community");
            seen.add(k);
          }
          first = false;
        })
        .catch(() => {});
    const t = window.setTimeout(check, 30_000);
    const iv = window.setInterval(check, 10 * 60_000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(iv);
    };
  }, []);
  return null;
}
