import { useState } from "react";
import { linuxReady, protondbTiers, type LinuxFacts, type ProtonTier } from "../../lib/backend";
import { TIER_NAME } from "../../lib/protondb";
import type { Game } from "../../lib/types";
import { SmallButton } from "../Slab";

const GROUPS = [
  { id: "native", label: "Native", hint: "Has a Linux version" },
  { id: "works", label: "Works", hint: "Deck Verified or ProtonDB Gold/Platinum" },
  { id: "tweaks", label: "Needs tweaks", hint: "Deck Playable or ProtonDB Silver/Bronze" },
  { id: "no", label: "Won't run", hint: "Anti-cheat blocks Linux, or rated Borked" },
  { id: "unknown", label: "Unknown", hint: "No rating yet" },
] as const;
type GroupId = (typeof GROUPS)[number]["id"];
type Row = { game: Game; group: GroupId; why: string };
const DECK = ["", "Deck Unsupported", "Deck Playable", "Deck Verified"];

/** Sort one game into a group, with the reason shown next to it. */
function judge(g: Game, f?: LinuxFacts, tier?: ProtonTier): Row {
  const why = [f?.native && "Linux version", DECK[f?.deck ?? 0], tier && `ProtonDB ${TIER_NAME[tier]}`, f?.anticheat && `Anti-cheat: ${f.anticheat}`].filter(Boolean).join(" · ");
  const group: GroupId =
    f?.anticheat === "Broken" || f?.anticheat === "Denied"
      ? "no"
      : f?.native || tier === "native"
        ? "native"
        : f?.deck === 3 || tier === "platinum" || tier === "gold"
          ? "works"
          : f?.deck === 2 || tier === "silver" || tier === "bronze"
            ? "tweaks"
            : tier === "borked" || f?.deck === 1
              ? "no"
              : "unknown";
  return { game: g, group, why };
}

/** Scans the library: which games will run on Linux (Bazzite, SteamOS…) and which won't. */
export function LinuxReady({ games, onOpen }: { games: Game[]; onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<GroupId | null>(null);
  const check = async () => {
    setBusy(true);
    const steam = games.filter((g) => g.source === "steam");
    const ids = steam.map((g) => g.nativeId);
    const facts: Record<string, LinuxFacts> = {};
    const tiers: Record<string, ProtonTier> = {};
    for (let i = 0; i < ids.length; i += 200) {
      const part = ids.slice(i, i + 200);
      const [f, t] = await Promise.all([linuxReady(part).catch(() => ({})), protondbTiers(part).catch(() => ({}))]);
      Object.assign(facts, f);
      Object.assign(tiers, t);
    }
    const mc = games.filter((g) => ["curseforge", "prism", "modrinth"].includes(g.source)).map((game): Row => ({ game, group: "native", why: "Minecraft (Java) runs on Linux" }));
    setRows([...steam.map((g) => judge(g, facts[g.nativeId], tiers[g.nativeId])), ...mc]);
    setBusy(false);
  };
  const count = (id: GroupId) => rows?.filter((r) => r.group === id).length ?? 0;
  return (
    <section className="terminal solid flex flex-col gap-3 p-4" aria-label="Linux ready check">
      <div className="flex items-center gap-3">
        <div className="side-label">Linux ready?</div>
        <SmallButton className="ml-auto px-4" onClick={check} disabled={busy}>
          {busy ? "Checking…" : rows ? "Check again" : "Check my library"}
        </SmallButton>
      </div>
      {!rows && (
        <p className="text-[12px] text-steel-3">
          Checks your Steam games and Minecraft packs against Steam's own Linux and Deck info, ProtonDB and AreWeAntiCheatYet, so you know what works before switching.
        </p>
      )}
      {rows && (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`terminal flex flex-col items-start gap-0.5 p-3 text-left ${open === g.id ? "ring-1 ring-brass-3" : ""}`}
                onClick={() => setOpen(open === g.id ? null : g.id)}
                title={g.hint}
              >
                <span className="text-[22px] font-semibold text-bone">{count(g.id)}</span>
                <span className="text-[11px] uppercase tracking-wider text-steel-3">{g.label}</span>
              </button>
            ))}
          </div>
          {open && (
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto text-[12px]">
              {rows
                .filter((r) => r.group === open)
                .sort((a, b) => (b.game.playtimeMinutes ?? 0) - (a.game.playtimeMinutes ?? 0))
                .map((r) => (
                  <li key={r.game.id}>
                    <button type="button" className="flex w-full justify-between gap-3 text-left hover:text-bone" onClick={() => onOpen(r.game.id)}>
                      <span className="truncate text-bone">{r.game.title}</span>
                      <span className="shrink-0 text-steel-3">{r.why || "No info"}</span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
          <p className="text-[11px] text-steel-3">Games from other stores aren't rated by these sites, so they aren't counted.</p>
        </>
      )}
    </section>
  );
}
