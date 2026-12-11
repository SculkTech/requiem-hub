import { useEffect, useState } from "react";
import type { AppConfig, BrowserMode, Detection, Look, ToolCfg } from "../lib/types";
import { autostartSet, errorText, hubSettingsRestorePick, wizardDetectAll, wizardFinish } from "../lib/backend";
import { applyTheme, DEFAULT_COLORS, THEMES } from "../lib/theme";
import { NAV_ITEMS } from "./SidePanel";
import { PlayButton, SmallButton, Toggle } from "./Slab";

const STEPS = ["Welcome", "Look", "Screens", "Browser", "Tools", "Market & Discord", "Done"];
const BACKGROUNDS: [Look["background"], string][] = [
  ["gear", "Animated gear core"],
  ["plain", "Plain colour"],
  ["desktop", "See-through (your desktop shows)"],
];
/** Screens you can hide (Settings always stays). */
const SCREENS = NAV_ITEMS.filter((n) => n.tab && n.tab !== "settings");

/** First-run setup (spec §9.3). Nothing is written until FINISH; SKIP keeps safe defaults. */
export function Wizard({ config, onDone, portable }: { config: AppConfig; onDone: (c: AppConfig) => void; portable?: boolean }) {
  const [step, setStep] = useState(0);
  const [autostart, setAutostart] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [det, setDet] = useState<Detection | null>(null);
  const [draft, setDraft] = useState<AppConfig>(config);
  const [error, setError] = useState("");

  useEffect(() => {
    wizardDetectAll()
      .then((d) => {
        setDet(d);
        setDraft((c) => {
          const tools = { ...c.tools };
          // Turn on what was found, leave the rest off so menus stay short.
          for (const t of d.tools) tools[t.id] = { ...toolCfg(c, t.id), enabled: t.detected };
          // No Firefox -> the external mode can't work; use the built-in panel.
          const browser = !d.firefox.found && c.browser.mode === "external" ? { ...c.browser, mode: "builtin" as const } : c.browser;
          return { ...c, tools, browser, market: { ...c.market, region: c.first_run_completed ? c.market.region : d.regionGuess } };
        });
      })
      .catch((e) => setError(errorText(e)));
  }, []);

  const finish = (cfg: AppConfig, start = false) =>
    wizardFinish(cfg)
      .then(async (c) => {
        if (start) await autostartSet(true).catch(() => false);
        onDone(c);
      })
      .catch((e) => setError(errorText(e)));
  // Show the look you pick right away (the app puts the saved one back on Skip).
  useEffect(() => applyTheme(draft.ui), [draft.ui]);
  const restore = () => {
    setRestoring(true);
    hubSettingsRestorePick()
      .then((done) => done && window.location.reload())
      .catch((e) => setError(errorText(e)))
      .finally(() => setRestoring(false));
  };
  const ui = (v: Partial<AppConfig["ui"]>) => setDraft((d) => ({ ...d, ui: { ...d.ui, ...v } }));
  const hidden = draft.ui.nav_hidden ?? [];

  const set = <K extends keyof AppConfig>(k: K, v: Partial<AppConfig[K]>) => setDraft((d) => ({ ...d, [k]: { ...(d[k] as object), ...v } }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/80 p-6" role="dialog" aria-modal="true" aria-label="Setup">
      <div
        className="pop-in flex h-[560px] max-h-full w-[720px] flex-col border-2 border-ink bg-panel"
        style={{ boxShadow: "inset 2px 2px 0 var(--color-bevel-hi), inset -2px -2px 0 var(--color-bevel-lo)" }}
      >
        <div className="flex items-center gap-2 border-b-2 border-bevel-lo px-5 py-3">
          <span className="pixel text-[13px] text-brass-4">Setup</span>
          <span className="pixel ml-auto text-[10px] text-steel-3">
            Step {step + 1} of {STEPS.length} · {STEPS[step]}
          </span>
        </div>

        <div key={step} className="screen-in min-h-0 flex-1 overflow-y-auto p-5 text-[13px] leading-relaxed">
          {step === 0 && (
            <>
              <p>
                Welcome to Requiem Hub. This quick setup looks around your computer and picks sensible settings. Nothing changes until you press Finish, and you can change
                everything later in Settings.
              </p>
              <div className="well mt-4 p-3">
                {!det ? (
                  <div className="pixel text-[11px] text-steel-3">Looking around…</div>
                ) : (
                  <ul className="space-y-1.5">
                    <li>
                      <Dot ok={det.steamFound} /> Steam: {det.steamFound ? `${det.steamGames} games found` : "not found"}
                      {det.steamRoot && <div className="ml-5 font-mono text-[11px] text-steel-3">{det.steamRoot}</div>}
                    </li>
                    <li>
                      <Dot ok={det.firefox.found} /> Firefox: {det.firefox.found ? `${det.firefox.flavor} install` : "not installed"}
                    </li>
                    <li>
                      <Dot ok={det.tools.some((t) => t.detected)} /> Tools found:{" "}
                      {det.tools
                        .filter((t) => t.detected)
                        .map((t) => t.name)
                        .join(", ") || "none yet"}
                    </li>
                    <li>
                      <Dot ok /> Desktop: {det.sessionType}
                    </li>
                  </ul>
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <SmallButton className="px-4" disabled={restoring} onClick={restore}>
                  {restoring ? "Restoring…" : "Bring back settings from a backup…"}
                </SmallButton>
                <span className="text-[12px] text-steel-3">Coming from another computer (Windows or Linux)? Pick the folder you backed up to.</span>
              </div>
              {portable && (
                <p className="mt-3 text-[12px] text-steel-3">This is a portable copy: everything it keeps stays in the &quot;Requiem Hub Data&quot; folder next to it.</p>
              )}
            </>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-[10px]">
                {THEMES.filter((t) => t.id !== "custom").map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => ui({ theme: t.id })}
                    className={`well p-3 text-left ${draft.ui.theme === t.id ? "outline-2 outline-tab" : "hover:outline-2 hover:outline-glow/55"}`}
                  >
                    <div className={`pixel text-[11px] ${draft.ui.theme === t.id ? "text-brass-4" : "text-bone"}`}>{t.label}</div>
                    <div className="text-[12px] text-steel-3">{t.hint}</div>
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-3 text-[12px] text-steel-3">
                Accent colour
                <input
                  type="color"
                  value={draft.ui.theme === "custom" ? draft.ui.custom_colors.accent : DEFAULT_COLORS.accent}
                  onChange={(e) => ui({ theme: "custom", custom_colors: { ...(draft.ui.theme === "custom" ? draft.ui.custom_colors : DEFAULT_COLORS), accent: e.target.value } })}
                  aria-label="Accent colour"
                />
                <span>Picking one switches to Custom, based on the Requiem colours.</span>
              </label>
              <div className="grid grid-cols-3 gap-[10px]">
                {BACKGROUNDS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => ui({ look: { ...draft.ui.look, background: id } })}
                    className={`well p-3 text-left text-[12px] ${draft.ui.look.background === id ? "text-brass-4 outline-2 outline-tab" : "text-bone hover:outline-2 hover:outline-glow/55"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[12px] text-steel-3">Pictures, videos, Wallpaper Engine, fonts and more are in Settings → Appearance.</p>
            </div>
          )}

          {step === 2 && (
            <>
              <p className="mb-3 text-steel-3">Untick screens you won&apos;t use. They come back any time with Edit buttons in the side menu.</p>
              <div className="grid grid-cols-3 gap-x-6">
                {SCREENS.map((n) => (
                  <Toggle
                    key={n.id}
                    label={n.label}
                    checked={!hidden.includes(n.id)}
                    onChange={(v) => ui({ nav_hidden: v ? hidden.filter((h) => h !== n.id) : [...hidden, n.id] })}
                  />
                ))}
              </div>
            </>
          )}

          {step === 3 && (
            <div className="grid gap-[10px]">
              {(
                [
                  ["builtin", "Built-in browser panel (recommended)", "Web pages open inside the hub's Browser tab. Nothing extra to install."],
                  ["docked", "Docked Firefox (Windows)", "Your real Firefox, held inside the hub's Browser tab with no frame."],
                  ["external", "External Firefox", "A separate Firefox window with its own profile. Your normal Firefox is never touched."],
                  ["disabled", "Disabled", "Store links open in your normal default browser."],
                ] as [BrowserMode, string, string][]
              ).map(([id, title, body]) => {
                const off = (id === "external" || id === "docked") && det && (!det.firefox.found || (id === "docked" && det.sessionType !== "windows"));
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!!off}
                    onClick={() => set("browser", { mode: id })}
                    className={`well p-3 text-left ${draft.browser.mode === id ? "outline-2 outline-tab" : "hover:outline-2 hover:outline-glow/55"} ${off ? "cursor-not-allowed opacity-45" : ""}`}
                  >
                    <div className={`pixel text-[11px] ${draft.browser.mode === id ? "text-brass-4" : "text-bone"}`}>{title}</div>
                    <div className="text-[12px] text-steel-3">{off ? (det?.firefox.found ? "Needs Windows." : "Firefox isn't installed.") : body}</div>
                  </button>
                );
              })}
              <Toggle label="Give the hub's Firefox the Requiem colours" checked={draft.browser.apply_user_chrome} onChange={(v) => set("browser", { apply_user_chrome: v })} />
            </div>
          )}

          {step === 4 && (
            <>
              <p className="mb-3 text-steel-3">Ticked tools show up in Launch menus. Found ones are ticked for you. You can point at missing ones later in Tools.</p>
              <Toggle
                label="Steam library"
                checked={draft.library.steam.enabled}
                onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, steam: { ...d.library.steam, enabled: v } } }))}
                hint={det?.steamFound ? `${det.steamGames} games` : "Not found"}
              />
              <div className="mt-2 grid grid-cols-2 gap-x-6">
                {det?.tools.map((t) => (
                  <Toggle
                    key={t.id}
                    label={t.name}
                    checked={draft.tools[t.id]?.enabled ?? false}
                    onChange={(v) => setDraft((d) => ({ ...d, tools: { ...d.tools, [t.id]: { ...toolCfg(d, t.id), enabled: v } } }))}
                    hint={t.detected ? "Found" : t.supportedHere ? "Not found" : (t.os.linuxNote ?? "Not for this system")}
                  />
                ))}
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <label className="block text-[12px] text-steel-3">
                Your country, for store prices (guessed from your system language, please check)
                <input
                  className="field mt-1 block w-24 uppercase"
                  maxLength={2}
                  value={draft.market.region}
                  onChange={(e) => set("market", { region: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
                />
              </label>
              <p className="mt-2 text-[12px] text-steel-3">Live deals need a free IsThereAnyDeal key. That comes in step 3 of the build.</p>
              <div className="mt-4">
                <Toggle label="Show the Discord panel" checked={draft.discord.drawer} onChange={(v) => set("discord", { drawer: v })} />
                <Toggle label='Show "Playing …" in Discord' checked={draft.discord.rich_presence} onChange={(v) => set("discord", { rich_presence: v })} />
              </div>
            </>
          )}

          {step === 6 && (
            <>
              <dl className="grid grid-cols-[160px_1fr] gap-y-1.5 text-[12px]">
                <dt className="text-steel-3">Look</dt>
                <dd>
                  {THEMES.find((t) => t.id === draft.ui.theme)?.label}, {BACKGROUNDS.find((b) => b[0] === draft.ui.look.background)?.[1] ?? draft.ui.look.background}
                </dd>
                <dt className="text-steel-3">Hidden screens</dt>
                <dd>{hidden.map((h) => NAV_ITEMS.find((n) => n.id === h)?.label ?? h).join(", ") || "None"}</dd>
                <dt className="text-steel-3">Browser</dt>
                <dd>{draft.browser.mode}</dd>
                <dt className="text-steel-3">Steam library</dt>
                <dd>{draft.library.steam.enabled ? "On" : "Off"}</dd>
                <dt className="text-steel-3">Tools turned on</dt>
                <dd>
                  {Object.entries(draft.tools)
                    .filter(([, t]) => t.enabled)
                    .map(([id]) => det?.tools.find((t) => t.id === id)?.name ?? id)
                    .join(", ") || "None"}
                </dd>
                <dt className="text-steel-3">Region</dt>
                <dd>{draft.market.region}</dd>
                <dt className="text-steel-3">Discord</dt>
                <dd>
                  {draft.discord.drawer ? "Panel on" : "Panel off"}, {draft.discord.rich_presence ? "status on" : "status off"}
                </dd>
              </dl>
              <div className="mt-4">
                <Toggle label="Start Requiem Hub when the computer starts" checked={autostart} onChange={setAutostart} hint="Change it later in Settings → General" />
              </div>
            </>
          )}
          {error && <div className="mt-3 text-[12px] text-danger">{error}</div>}
        </div>

        <div className="flex items-center gap-[10px] border-t-2 border-bevel-lo px-5 py-3">
          <SmallButton
            className="w-36"
            onClick={() =>
              finish({
                ...config,
                browser: det && !det.firefox.found && config.browser.mode === "external" ? { ...config.browser, mode: "builtin" } : config.browser,
                market: { ...config.market, region: det?.regionGuess ?? config.market.region },
              })
            }
          >
            Skip setup
          </SmallButton>
          <div className="ml-auto flex items-center gap-[10px]">
            {step > 0 && (
              <SmallButton className="w-24" onClick={() => setStep(step - 1)}>
                Back
              </SmallButton>
            )}
            {step < STEPS.length - 1 ? (
              <SmallButton className="w-24" onClick={() => setStep(step + 1)} disabled={step === 0 && !det && !error}>
                Next
              </SmallButton>
            ) : (
              <PlayButton onClick={() => finish(draft, autostart)}>Finish</PlayButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function toolCfg(c: AppConfig, id: string): ToolCfg {
  return (c.tools[id] as ToolCfg | undefined) ?? { exe: "", pinned: false, enabled: true };
}

function Dot({ ok }: { ok: boolean }) {
  return <span className={`mr-2 inline-block h-2 w-2 ${ok ? "bg-ok" : "bg-steel-2"}`} />;
}
