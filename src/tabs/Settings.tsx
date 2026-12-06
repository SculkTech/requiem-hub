import { useState } from "react";
import type { AppConfig, SystemInfo } from "../lib/types";
import { dockLog, backupFolderAdd, backupFolderRemove, backupRun, backupTargetPick, errorText, type BackupReport } from "../lib/backend";
import { PageHeader, PlayButton, RowButton, SmallButton, Toggle } from "../components/Slab";

type Cat = "general" | "library" | "backups" | "browser" | "market" | "discord" | "about";
const CATS: { id: Cat; label: string }[] = [
  { id: "general", label: "General" },
  { id: "library", label: "Library" },
  { id: "backups", label: "Backups" },
  { id: "browser", label: "Browser" },
  { id: "market", label: "Market" },
  { id: "discord", label: "Discord" },
  { id: "about", label: "About" },
];

export function Settings({
  config,
  sys,
  onSave,
  onRunWizard,
  onConfig,
}: {
  config: AppConfig;
  sys: SystemInfo;
  onSave: (c: AppConfig) => Promise<void>;
  onRunWizard: () => void;
  onConfig: (c: AppConfig) => void;
}) {
  // Remembered so the page stays put when a Backups button refreshes the settings.
  const [cat, setCatState] = useState<Cat>(() => (sessionStorage.getItem("settings.cat") as Cat) || "general");
  const setCat = (c: Cat) => {
    sessionStorage.setItem("settings.cat", c);
    setCatState(c);
  };
  const [draft, setDraft] = useState<AppConfig>(config);
  const [saved, setSaved] = useState<string>("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  const set = <K extends keyof AppConfig>(k: K, v: Partial<AppConfig[K]>) => setDraft((d) => ({ ...d, [k]: { ...(d[k] as object), ...v } }));

  const save = async () => {
    try {
      await onSave(draft);
      setSaved("Saved to config.toml");
    } catch (e) {
      setSaved(`Could not save: ${String(e)}`);
    }
  };

  return (
    <div className="flex h-full gap-6">
      <div className="flex w-[170px] shrink-0 flex-col gap-[4px]">
        <div className="pixel mb-2 text-[10px] text-steel-3">Settings</div>
        {CATS.map((c) => (
          <RowButton key={c.id} arrow={false} selected={cat === c.id} onClick={() => setCat(c.id)}>
            {c.label}
          </RowButton>
        ))}
        <div className="mt-auto">
          <PlayButton className="w-full" onClick={save} disabled={!dirty}>
            Done
          </PlayButton>
          <div className="mt-2 min-h-4 text-[11px] text-steel-3">{dirty ? "Unsaved changes" : saved}</div>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <PageHeader>{CATS.find((c) => c.id === cat)?.label}</PageHeader>
        <div className="terminal solid flex-1 overflow-y-auto p-4">
          {cat === "general" && (
            <>
              <Toggle
                label="Animated background"
                checked={draft.ui.animated_background}
                onChange={(v) => set("ui", { animated_background: v })}
                hint="The turning gear core behind the screens."
              />
              <Toggle label="Reduce motion" checked={draft.ui.reduce_motion} onChange={(v) => set("ui", { reduce_motion: v })} hint="Turns off slides, pulses and arrow fills." />
              <div className="mt-4 w-48">
                <SmallButton className="w-full" onClick={onRunWizard}>
                  Run setup again
                </SmallButton>
                <SmallButton
                  className="mt-2 w-full"
                  onClick={() =>
                    dockLog()
                      .then((l) => navigator.clipboard.writeText(l.join("\n") || "(nothing docked yet)"))
                      .then(() => setSaved("Docking log copied. Paste it in the chat."))
                      .catch(() => setSaved("Could not copy the docking log."))
                  }
                >
                  Copy docking log
                </SmallButton>
              </div>
              <div className="side-label mt-6">Keyboard shortcuts</div>
              <dl className="grid max-w-md grid-cols-[140px_1fr] gap-y-1 text-[12px]">
                {[
                  ["Ctrl + 1 to 9", "Open the screens in side panel order"],
                  ["Ctrl + F  or  /", "Search the Library or Mods list"],
                  ["Enter", "Play the selected game (Library)"],
                  ["Esc", "Leave a text box"],
                  ["F11", "Fullscreen"],
                  ["Ctrl + B", "Couch mode (controller friendly)"],
                ].map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="font-mono text-brass-4">{k}</dt>
                    <dd className="text-steel-3">{v}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {cat === "library" && (
            <>
              <Toggle
                label="Read my Steam library"
                checked={draft.library.steam.enabled}
                onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, steam: { ...d.library.steam, enabled: v } } }))}
                hint="Read-only. The hub never changes Steam's files."
              />
              <label className="mt-3 block text-[12px] text-steel-3">
                Steam folder (leave empty to find it automatically)
                <input
                  className="field mt-1 block w-[420px]"
                  value={draft.library.steam.root_override}
                  onChange={(e) => setDraft((d) => ({ ...d, library: { ...d.library, steam: { ...d.library.steam, root_override: e.target.value } } }))}
                  placeholder={sys.os === "windows" ? "C:\\Program Files (x86)\\Steam" : "~/.local/share/Steam"}
                />
              </label>
              <label className="mt-3 block text-[12px] text-steel-3">
                Steam account number for playtime (leave empty for the last one used)
                <input
                  className="field mt-1 block w-48"
                  value={draft.library.steam.userdata_id}
                  onChange={(e) => setDraft((d) => ({ ...d, library: { ...d.library, steam: { ...d.library.steam, userdata_id: e.target.value.replace(/\D/g, "") } } }))}
                />
              </label>
            </>
          )}
          {cat === "library" && (
            <div className="mt-6">
              <Toggle
                label="Read my GOG library"
                checked={draft.library.gog.enabled}
                onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, gog: { enabled: v } } }))}
                hint="GOG Galaxy's games, including games you added to Galaxy yourself. Read-only."
              />
            </div>
          )}
          {cat === "library" && (
            <div className="mt-6">
              <Toggle
                label="Show my Minecraft modpacks"
                checked={draft.library.curseforge.enabled}
                onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, curseforge: { ...d.library.curseforge, enabled: v } } }))}
                hint="CurseForge, Prism Launcher and Modrinth App packs. Only the Mods list's on/off switch changes anything (it renames that mod file)."
              />
              <label className="mt-3 block text-[12px] text-steel-3">
                CurseForge Instances folder (leave empty for the usual place)
                <input
                  className="field mt-1 block w-[420px]"
                  value={draft.library.curseforge.instances_dir}
                  onChange={(e) => setDraft((d) => ({ ...d, library: { ...d.library, curseforge: { ...d.library.curseforge, instances_dir: e.target.value } } }))}
                  placeholder={sys.os === "windows" ? "C:\\Users\\you\\curseforge\\minecraft\\Instances" : "~/curseforge/minecraft/Instances"}
                />
              </label>
              <div className="mt-6" />
              <Toggle
                label="Show my itch.io games"
                checked={draft.library.itch.enabled}
                onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, itch: { enabled: v } } }))}
                hint="Games installed with the itch app. PLAY starts the game's own program; browser games open in the itch app."
              />
              <div className="mt-6" />
              <Toggle
                label="Show my r2modman profiles"
                checked={draft.library.r2modman.enabled}
                onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, r2modman: { ...d.library.r2modman, enabled: v } } }))}
                hint="One Library entry per r2modman (Thunderstore) profile. PLAY starts BepInEx profiles of Steam games modded, the same way r2modman does."
              />
              <label className="mt-3 block text-[12px] text-steel-3">
                r2modman data folder (leave empty unless you moved it in r2modman's settings)
                <input
                  className="field mt-1 block w-[420px]"
                  value={draft.library.r2modman.data_dir}
                  onChange={(e) => setDraft((d) => ({ ...d, library: { ...d.library, r2modman: { ...d.library.r2modman, data_dir: e.target.value } } }))}
                  placeholder={sys.os === "windows" ? "C:\\Users\\you\\AppData\\Roaming\\r2modmanPlus-local" : "~/.config/r2modmanPlus-local"}
                />
              </label>
            </div>
          )}
          {cat === "backups" && <Backups config={config} onConfig={onConfig} />}
          {cat === "browser" && (
            <>
              <label className="block text-[12px] text-steel-3">
                Browser mode
                <select className="field mt-1 block w-64" value={draft.browser.mode} onChange={(e) => set("browser", { mode: e.target.value as AppConfig["browser"]["mode"] })}>
                  <option value="builtin">Built-in browser panel (recommended)</option>
                  {sys.os === "windows" && <option value="docked">My own browser, docked in the hub</option>}
                  <option value="external">External Firefox</option>
                  <option value="disabled">Disabled</option>
                </select>
              </label>
              <div className="mt-3">
                <Toggle
                  label="Apply the Requiem look to Firefox"
                  checked={draft.browser.apply_user_chrome}
                  onChange={(v) => set("browser", { apply_user_chrome: v })}
                  hint="Only affects the hub's own Firefox profile."
                />
                <Toggle
                  label="Close Firefox when the hub closes"
                  checked={draft.browser.close_with_hub}
                  onChange={(v) => set("browser", { close_with_hub: v })}
                  hint="Only the Firefox window the hub opened."
                />
              </div>
            </>
          )}
          {cat === "market" && (
            <>
              <Toggle label="Show the Market tab" checked={draft.market.enabled} onChange={(v) => set("market", { enabled: v })} />
              <label className="mt-2 block text-[12px] text-steel-3">
                Region (two-letter country code)
                <input
                  className="field mt-1 block w-24 uppercase"
                  maxLength={2}
                  value={draft.market.region}
                  onChange={(e) => set("market", { region: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
                />
              </label>
              <p className="mt-3 text-[12px] text-steel-3">Your IsThereAnyDeal key goes here in step 3. It is kept in your system keyring, never in a file.</p>
            </>
          )}
          {cat === "discord" && (
            <>
              <Toggle label="Show the Discord drawer" checked={draft.discord.drawer} onChange={(v) => set("discord", { drawer: v })} />
              <Toggle label='Show "Playing …" in Discord' checked={draft.discord.rich_presence} onChange={(v) => set("discord", { rich_presence: v })} />
              <Toggle label="Include the game name" checked={draft.discord.show_game_name} onChange={(v) => set("discord", { show_game_name: v })} />
            </>
          )}
          {cat === "about" && (
            <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-[12px]">
              <dt className="text-steel-3">Version</dt>
              <dd>{sys.appVersion}</dd>
              <dt className="text-steel-3">System</dt>
              <dd>{sys.os}</dd>
              <dt className="text-steel-3">Desktop session</dt>
              <dd>{sys.sessionType}</dd>
              <dt className="text-steel-3">Settings file</dt>
              <dd className="break-all font-mono text-[11px]">{sys.configPath}</dd>
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}

const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(0)} MB` : `${Math.round(b / 1e3)} KB`);

/** Backups: one button copies your saves to the backup folder. */
function Backups({ config, onConfig }: { config: AppConfig; onConfig: (c: AppConfig) => void }) {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<BackupReport | null>(null);
  const [problem, setProblem] = useState("");
  const b = config.backups;
  const apply = (p: Promise<AppConfig | null>) => p.then((c) => c && onConfig(c)).catch((e) => setProblem(errorText(e)));
  const run = () => {
    setBusy(true);
    setProblem("");
    setReport(null);
    backupRun()
      .then(setReport)
      .catch((e) => setProblem(errorText(e)))
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex max-w-2xl flex-col gap-4 text-[12px]">
      <p className="text-steel-3">
        One button backs up your game saves (through Ludusavi, which knows where thousands of games keep them) and any extra folders you add below, like a Nolvus profile. Extra
        folders are kept as dated copies.
      </p>
      <div>
        <div className="side-label">Backup folder</div>
        <div className="flex items-center gap-2">
          <div className="field min-w-0 flex-1 truncate font-mono text-[11px]" title={b.target}>
            {b.target || "Not picked yet (pick a folder on your backup drive)"}
          </div>
          <SmallButton className="w-28" onClick={() => apply(backupTargetPick())}>
            Browse
          </SmallButton>
        </div>
      </div>
      <div>
        <div className="side-label">Extra folders</div>
        <ul className="well divide-y divide-ink">
          {b.folders.map((f) => (
            <li key={f.name} className="flex items-center gap-3 px-3 py-1.5">
              <div className="min-w-0 flex-1">
                <div className="text-bone">{f.name}</div>
                <div className="truncate font-mono text-[10px] text-steel-3">{f.path}</div>
              </div>
              <SmallButton className="w-20" onClick={() => apply(backupFolderRemove(f.name))}>
                Remove
              </SmallButton>
            </li>
          ))}
          {b.folders.length === 0 && <li className="px-3 py-2 text-steel-3">None yet.</li>}
        </ul>
        <SmallButton className="mt-2 w-36" onClick={() => apply(backupFolderAdd())}>
          + Add folder
        </SmallButton>
      </div>
      <div className="flex items-center gap-3">
        <PlayButton className="w-56" onClick={run} disabled={busy || !b.target}>
          {busy ? "Backing up…" : "Back up now"}
        </PlayButton>
        <span className="text-steel-3">{b.last_run ? `Last backup: ${new Date(b.last_run * 1000).toLocaleString()}` : "No backup yet"}</span>
      </div>
      {report && (
        <div className="terminal p-3">
          <div className="text-bone">
            {report.games != null ? `${report.games} games' saves (${size(report.gameBytes)})` : "Game saves skipped"}
            {` · ${report.folders} extra folder${report.folders === 1 ? "" : "s"} (${size(report.folderBytes)})`}
          </div>
          {report.warnings.map((w) => (
            <div key={w} className="text-steel-3">
              {w}
            </div>
          ))}
        </div>
      )}
      {problem && <div className="text-[#e0a050]">{problem}</div>}
    </div>
  );
}
