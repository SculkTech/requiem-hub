import { useEffect, useState } from "react";
import { steamLaunchLine } from "../../lib/backend";
import type { Game, LaunchOpts } from "../../lib/types";
import { SmallButton } from "../Slab";

const SWITCHES = [
  ["gamemode", "gamemoderun", "GameMode", "gives the game more of your PC while it runs"],
  ["mangohud", "mangohud", "MangoHud", "shows FPS and temperatures on screen"],
  ["gamescope", "gamescope", "Gamescope", "its own screen, for scaling and frame limits"],
] as const;

/** Linux: GameMode, MangoHud and Gamescope for one game. */
export function LinuxSwitches({ game, draft, installed, onChange }: { game: Game; draft: LaunchOpts; installed?: string[]; onChange: (o: Partial<LaunchOpts>) => void }) {
  const steam = game.source === "steam";
  const any = !!(draft.gamemode || draft.mangohud || draft.gamescope);
  const [line, setLine] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    setCopied(false);
    if (steam && any)
      steamLaunchLine(draft)
        .then((l) => live && setLine(l))
        .catch(() => live && setLine(""));
    return () => {
      live = false;
    };
  }, [steam, any, draft]);
  if (!steam && game.launch.type !== "exec")
    return <p className="text-[11px] text-steel-3">GameMode, MangoHud and Gamescope for this game are set in the launcher that starts it.</p>;
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-steel-3">Linux extras</legend>
      {SWITCHES.map(([key, program, name, what]) => {
        const missing = !!installed && !installed.includes(program);
        return (
          <label key={key} className={`flex items-start gap-2 ${missing && !draft[key] ? "opacity-50" : "cursor-pointer"}`}>
            <input type="checkbox" className="mt-0.5 accent-[var(--color-brass-3)]" checked={!!draft[key]} disabled={missing && !draft[key]} onChange={(e) => onChange({ [key]: e.target.checked })} />
            <span>
              <span className="text-bone">{name}</span> <span className="text-steel-3">{missing ? "isn't installed" : what}</span>
            </span>
          </label>
        );
      })}
      {draft.gamescope && (
        <div className="grid grid-cols-2 gap-2 pl-5 text-steel-3">
          <label>
            Game draws at
            <select className="field mt-1 block w-full" value={draft.gs_height ?? 0} onChange={(e) => onChange({ gs_height: Number(e.target.value) })}>
              <option value={0}>Your screen&apos;s size</option>
              {[1440, 1080, 900, 720].map((h) => (
                <option key={h} value={h}>
                  {h}p, scaled up
                </option>
              ))}
            </select>
          </label>
          <label>
            Frame limit (0 = none)
            <input type="number" className="field mt-1 block w-full" min={0} max={1000} value={draft.gs_fps ?? 0} onChange={(e) => onChange({ gs_fps: Math.min(1000, Math.max(0, Math.floor(Number(e.target.value)) || 0)) })} />
          </label>
        </div>
      )}
      {steam && any && line && (
        <div className="flex flex-col gap-1.5">
          <p className="text-[11px] text-steel-3">Steam starts this game, so Steam has to add these. Paste this line in Steam: right-click the game → Properties → Launch Options.</p>
          <code className="block break-all bg-well p-2 text-[11px] text-bone">{line}</code>
          <SmallButton
            className="self-start"
            onClick={() =>
              navigator.clipboard
                .writeText(line)
                .then(() => setCopied(true))
                .catch(() => {})
            }
          >
            {copied ? "Copied" : "Copy line"}
          </SmallButton>
        </div>
      )}
    </fieldset>
  );
}
