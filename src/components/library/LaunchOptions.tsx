import { useEffect, useState } from "react";
import type { Game, LaunchOpts } from "../../lib/types";
import { errorText, prefixOpen, prefixWinetricks, protonList, type ProtonInfo } from "../../lib/backend";
import { SmallButton } from "../Slab";
import { LinuxSwitches } from "./LinuxSwitches";

const EMPTY: LaunchOpts = { args: "", env: "", proton: "", pre: "", post: "", gamemode: false, mangohud: false, gamescope: false, gs_height: 0, gs_fps: 0 };

/** Extra arguments, environment variables and (Linux) Proton or Wine for one game. Used only when the hub starts it. */
export function LaunchOptions({ game, opts, onSave, os }: { game: Game; opts?: LaunchOpts; onSave: (o: LaunchOpts | null) => void; os: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<LaunchOpts>({ ...EMPTY, ...opts });
  const [note, setNote] = useState("");
  const [proton, setProton] = useState<ProtonInfo | null>(null);
  useEffect(() => setDraft({ ...EMPTY, ...opts }), [opts, game.id]);
  const steam = game.source === "steam";
  const exe = game.launch.type === "exec" && /\.exe$/i.test(game.launch.exe);
  const linux = os !== "windows";
  useEffect(() => {
    if (open && linux && !proton)
      protonList()
        .then(setProton)
        .catch(() => setProton({ protons: [], steamPicks: {}, wrappers: [] }));
  }, [open, linux, proton]);
  const set = (k: keyof LaunchOpts, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const changed = JSON.stringify(draft) !== JSON.stringify({ ...EMPTY, ...opts });
  const used = (o: LaunchOpts) => !!(o.args || o.env || o.proton || o.pre || o.post || o.gamemode || o.mangohud || o.gamescope);
  const active = opts && used(opts);
  const steamPick = steam ? proton?.steamPicks[game.nativeId] : undefined;

  if (game.source === "r2modman") return null;
  return (
    <section className="flex flex-col gap-2" aria-label="Launch options">
      <button type="button" className="flex items-center justify-between text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="side-label">Launch options{active ? " · on" : ""}</span>
        <span className="text-[11px] text-steel-3">{open ? "Hide" : "Edit"}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-2 text-[12px]">
          <label className="text-steel-3">
            Extra arguments
            <input className="field mt-1 block w-full" value={draft.args} onChange={(e) => set("args", e.target.value)} placeholder="-dx11 -skipintro" spellCheck={false} />
          </label>
          {steam ? (
            <p className="text-[11px] text-steel-3">
              Passed to the game through Steam when you press PLAY here. Steam&apos;s own launch options aren&apos;t changed.
              {linux && (
                <>
                  {" "}
                  Proton for Steam games is picked in Steam (right-click the game → Properties → Compatibility)
                  {steamPick ? `; it's set to ${steamPick}.` : "; it's on Steam's default."}
                </>
              )}
            </p>
          ) : (
            <label className="text-steel-3">
              Environment variables (one NAME=value per line)
              <textarea
                className="field mt-1 block h-16 w-full font-mono text-[11px]"
                value={draft.env}
                onChange={(e) => set("env", e.target.value)}
                placeholder={linux ? "DXVK_HUD=fps\nPROTON_ENABLE_WAYLAND=1" : "SOME_SETTING=1"}
                spellCheck={false}
              />
            </label>
          )}
          {(["pre", "post"] as const).map((k) => (
            <label key={k} className="text-steel-3">
              {k === "pre" ? "Run before the game starts (the hub waits for it, up to 2 minutes)" : "Run after the game closes"}
              <input className="field mt-1 block w-full font-mono text-[11px]" value={draft[k] ?? ""} onChange={(e) => set(k, e.target.value)} placeholder={k === "pre" ? '"C:\\Tools\\backup.bat" --quick' : "notify-send 'Game closed'"} spellCheck={false} />
            </label>
          ))}
          {linux && exe && opts?.proton && (
            <div className="flex flex-wrap gap-2">
              <SmallButton onClick={() => prefixOpen(game.id).catch((e) => setNote(errorText(e)))} title="This game's own C: drive">
                Open drive_c
              </SmallButton>
              <SmallButton onClick={() => prefixWinetricks(game.id).catch((e) => setNote(errorText(e)))} title="Install Windows parts (fonts, runtimes) into this game's prefix">
                Run Winetricks
              </SmallButton>
              {note && <span className="text-[11px] text-danger">{note}</span>}
            </div>
          )}
          {linux && exe && (
            <label className="text-steel-3">
              Run with
              <select className="field mt-1 block w-full" value={draft.proton} onChange={(e) => set("proton", e.target.value)}>
                <option value="">How your system opens .exe files</option>
                {[false, true].map((wine) => {
                  const list = (proton?.protons ?? []).filter((p) => p.wine === wine);
                  return (
                    list.length > 0 && (
                      <optgroup key={String(wine)} label={wine ? "Wine" : "Proton"}>
                        {list.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </optgroup>
                    )
                  );
                })}
              </select>
              <span className="mt-1 block text-[11px]">Each game gets its own Windows folder (prefix), so settings don't mix between games.</span>
            </label>
          )}
          {linux && <LinuxSwitches game={game} draft={draft} installed={proton?.wrappers} onChange={(o) => setDraft((d) => ({ ...d, ...o }))} />}
          <div className="flex gap-2">
            <SmallButton disabled={!changed} onClick={() => onSave(used(draft) ? draft : null)}>
              Save
            </SmallButton>
            {active && <SmallButton onClick={() => onSave(null)}>Clear</SmallButton>}
          </div>
        </div>
      )}
    </section>
  );
}
