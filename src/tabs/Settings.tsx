import { useEffect, useState } from "react";
import { applyTheme, DEFAULT_COLORS, THEMES } from "../lib/theme";
import type { AppConfig, SystemInfo, TabId, ThemeColors } from "../lib/types";
import { markAllRead } from "../lib/notify";
import { NotificationList } from "../components/Notifications";
import {
  browserExtList,
  browserExtSet,
  type BrowserExt,
  updateCheck,
  updateInstall,
  type UpdateInfo,
  keySet,
  keysStatus,
  type KeyKind,
  type KeySource,
  openInHubLink,
  dockLog,
  backupFolderAdd,
  backupFolderRemove,
  backupRun,
  backupTargetPick,
  errorText,
  hubSettingsBackup,
  hubSettingsBackups,
  hubSettingsRestore,
  type BackupReport,
  autostartGet,
  autostartSet,
  hubSettingsRestorePick,
  DEFAULT_LOOK,
} from "../lib/backend";
import { PageHeader, PlayButton, RowButton, SmallButton, Toggle } from "../components/Slab";
import { useUserData } from "../lib/userdata";
import { AppearanceExtras } from "../components/settings/Appearance";

const COLOUR_NAMES: [keyof ThemeColors, string][] = [
  ["background", "Background"],
  ["panel", "Panels"],
  ["accent", "Accent"],
  ["action", "Main action"],
  ["text", "Text"],
];
type Cat = "general" | "appearance" | "library" | "music" | "backups" | "browser" | "market" | "discord" | "notifications" | "about";
const CATS: { id: Cat; label: string }[] = [
  { id: "general", label: "General" },
  { id: "appearance", label: "Appearance" },
  { id: "library", label: "Library" },
  { id: "music", label: "Music" },
  { id: "backups", label: "Backups" },
  { id: "browser", label: "Browser" },
  { id: "market", label: "Market" },
  { id: "discord", label: "Discord" },
  { id: "notifications", label: "Notifications" },
  { id: "about", label: "About" },
];

export function Settings({
  config,
  sys,
  onSave,
  onRunWizard,
  onConfig,
  onTab,
}: {
  config: AppConfig;
  sys: SystemInfo;
  onSave: (c: AppConfig) => Promise<void>;
  onRunWizard: () => void;
  onConfig: (c: AppConfig) => void;
  onTab: (t: TabId) => void;
}) {
  // Remembered so the page stays put when a Backups button refreshes the settings.
  const [cat, setCatState] = useState<Cat>(() => (sessionStorage.getItem("settings.cat") as Cat) || "general");
  const setCat = (c: Cat) => {
    sessionStorage.setItem("settings.cat", c);
    setCatState(c);
  };
  const [draft, setDraft] = useState<AppConfig>(config);
  // Notifications count as read once you leave the list.
  useEffect(() => (cat === "notifications" ? () => void markAllRead() : undefined), [cat]);
  const [saved, setSaved] = useState<string>("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  // Preview the theme while picking; leaving Settings unsaved puts the saved one back.
  useEffect(() => applyTheme(draft.ui), [draft.ui]);
  useEffect(() => () => applyTheme(config.ui), [config.ui]);

  const set = <K extends keyof AppConfig>(k: K, v: Partial<AppConfig[K]>) => setDraft((d) => ({ ...d, [k]: { ...(d[k] as object), ...v } }));

  const setPlay = (v: Partial<{ keep_awake: boolean; tuck_away: boolean }>) =>
    setDraft((d) => ({ ...d, library: { ...d.library, play: { keep_awake: true, tuck_away: true, ...d.library.play, ...v } } }));

  // Colours of the theme on screen (your changes, else the theme's own), for every theme made from five colours.
  const [colours, setColours] = useState<ThemeColors | null>(null);
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const v = (n: string) => css.getPropertyValue(`--c-${n}`).trim();
    setColours(v("bg") ? { background: v("bg"), panel: v("panel"), accent: v("accent"), action: v("action"), text: v("text") } : null);
  }, [draft.ui]);
  const setColour = (k: keyof ThemeColors, hex: string) => {
    if (!colours) return;
    const next = { ...colours, [k]: hex };
    if (draft.ui.theme === "custom") set("ui", { custom_colors: next });
    else set("ui", { theme_colors: { ...draft.ui.theme_colors, [draft.ui.theme]: next } });
  };
  const resetColours = () => {
    if (draft.ui.theme === "custom") return set("ui", { custom_colors: { ...DEFAULT_COLORS } });
    const { [draft.ui.theme]: _gone, ...rest } = draft.ui.theme_colors ?? {};
    set("ui", { theme_colors: rest });
  };
  // Matrix brings its code rain along when the background is still the default.
  const pickTheme = (theme: string) =>
    set("ui", theme === "matrix" && (draft.ui.look?.background ?? "gear") === "gear" ? { theme, look: { ...DEFAULT_LOOK, ...draft.ui.look, background: "rain" } } : { theme });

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
          {cat === "music" && <MusicTabs />}
          {cat === "general" && (
            <>
              <p className="mb-2 text-[12px] text-steel-3">Background, animations, fonts and the rest of the look are in Appearance.</p>
              <AutoStart />
              <label className="mt-3 block text-[12px] text-steel-3">
                Hotkey to bring up the hub from anywhere, even over a game (empty = off)
                <input className="field mt-1 block w-48" value={draft.ui.hotkey} placeholder="Ctrl+Shift+R" onChange={(e) => set("ui", { hotkey: e.target.value })} />
              </label>
              {sys.portable && (
                <p className="mt-2 text-[12px] text-steel-3">Portable copy: settings and data are in the &quot;Requiem Hub Data&quot; folder next to the program.</p>
              )}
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
                  ["Ctrl + K", "Quick launch: type a game, Enter plays"],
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
          {cat === "appearance" && (
            <>
              <div className="side-label">Theme</div>
              <select className="field w-64" value={draft.ui.theme} onChange={(e) => pickTheme(e.target.value)} aria-label="Theme">
                {THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 max-w-xl text-[12px] text-steel-3">{THEMES.find((t) => t.id === draft.ui.theme)?.hint}</p>
              {colours && (
                <>
                  <div className="side-label mt-6">Colours</div>
                  <div className="flex flex-wrap gap-4 text-[12px]">
                    {COLOUR_NAMES.map(([k, label]) => (
                      <label key={k} className="flex flex-col items-center gap-1">
                        <input
                          type="color"
                          className="h-8 w-14 cursor-pointer rounded border border-steel-2 bg-transparent"
                          value={colours[k]}
                          onChange={(e) => setColour(k, e.target.value)}
                        />
                        <span className="text-steel-3">{label}</span>
                      </label>
                    ))}
                    <SmallButton className="self-start px-3" onClick={resetColours}>
                      Reset
                    </SmallButton>
                  </div>
                </>
              )}
              <AppearanceExtras ui={draft.ui} startUi={config.ui} os={sys.os} onUi={(u) => set("ui", u)} />
              <p className="mt-6 max-w-xl text-[12px] text-steel-3">Changes show right away (the background after Done). Press Done to keep them.</p>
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
              <LinuxCheckToggle />
              <StoreTagsSetting />
              <ApiKey kind="steam" os={sys.os} />
              <ApiKey kind="curseforge" os={sys.os} />
              <ApiKey kind="nexus" os={sys.os} />
              <ApiKey kind="igdb" os={sys.os} />
              <ApiKey kind="steamgriddb" os={sys.os} />
            </>
          )}
          {cat === "library" && (
            <div className="mt-6">
              <Toggle
                label="Keep the screen on while I play"
                checked={draft.library.play?.keep_awake ?? true}
                onChange={(v) => setPlay({ keep_awake: v })}
                hint="Handy with a controller, which doesn't count as activity. Works for Steam games and programs the hub starts."
              />
              <Toggle
                label="Minimize the hub while I play"
                checked={draft.library.play?.tuck_away ?? true}
                onChange={(v) => setPlay({ tuck_away: v })}
                hint="Comes back when the game closes. Works for Steam games and programs the hub starts."
              />
              <Toggle
                label="Save a mod snapshot before each launch"
                checked={!!draft.library.snapshot_before_launch}
                onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, snapshot_before_launch: v } }))}
                hint="For r2modman profiles and CurseForge packs. Keeps the newest 5, so a bad update can be undone from the game's details."
              />
              <Toggle
                label="Read my GOG library"
                checked={draft.library.gog.enabled}
                onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, gog: { enabled: v } } }))}
                hint="GOG Galaxy's games, including games you added to Galaxy yourself. Read-only."
              />
              <Toggle
                label="Read my Heroic library"
                checked={draft.library.heroic?.enabled ?? true}
                onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, heroic: { enabled: v } } }))}
                hint="Your Epic, GOG and Amazon games from Heroic Games Launcher (normal or Flatpak), also the ones you haven't installed. Play and Install go through Heroic."
              />
              {sys.os === "windows" && (
                <Toggle
                  label="Read my Epic, EA, Ubisoft and Battle.net games"
                  checked={draft.library.launchers?.enabled ?? true}
                  onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, launchers: { enabled: v } } }))}
                  hint="Installed games from those launchers. Epic and Ubisoft games start straight away; EA and Battle.net games open their launcher. Read-only."
                />
              )}
              {sys.os !== "windows" && (
                <Toggle
                  label="Read my Lutris and minigalaxy games"
                  checked={draft.library.lutris?.enabled ?? true}
                  onChange={(v) => setDraft((d) => ({ ...d, library: { ...d.library, lutris: { enabled: v } } }))}
                  hint="Games installed with Lutris (normal or Flatpak) and native GOG games from minigalaxy. Read-only."
                />
              )}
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
                  <option value="disabled">Off (no Browser screen; links open in your normal browser)</option>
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
              <Blockers os={sys.os} />
            </>
          )}
          {cat === "market" && (
            <>
              <Toggle label="Show the Market tab" checked={draft.market.enabled} onChange={(v) => set("market", { enabled: v })} />
              <ApiKey kind="itad" os={sys.os} />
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
              <Toggle
                label="Discord in the hub"
                checked={draft.discord.enabled}
                onChange={(v) => set("discord", { enabled: v })}
                hint="Off = no Discord panel, button or status at all, so it never opens over the hub."
              />
              <Toggle label="Show the Discord drawer" disabled={!draft.discord.enabled} checked={draft.discord.drawer} onChange={(v) => set("discord", { drawer: v })} />
              <Toggle label='Show "Playing …" in Discord' checked={draft.discord.rich_presence} onChange={(v) => set("discord", { rich_presence: v })} />
              <Toggle label="Include the game name" checked={draft.discord.show_game_name} onChange={(v) => set("discord", { show_game_name: v })} />
              <p className="mt-2 max-w-xl text-[12px] text-steel-3">
                Shows while a game you started from the hub is running, and clears when it closes. Works for Steam games and games the hub starts itself (not ones started through
                GOG Galaxy, Heroic or Lutris). Needs the Discord app open on this PC.
              </p>
              <label className="mt-3 block text-[12px] text-steel-3">
                Discord application ID (the name your status shows under)
                <input className="field mt-1 block w-64" value={draft.discord.app_id ?? ""} onChange={(e) => set("discord", { app_id: e.target.value.replace(/\D/g, "") })} />
              </label>
            </>
          )}
          {cat === "notifications" && <NotificationList onTab={onTab} />}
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
          {cat === "about" && <Updates />}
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
  const [hubNote, setHubNote] = useState("");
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
        One button backs up your game saves (through Ludusavi, which knows where thousands of games keep them), any extra folders you add below (like a Nolvus profile), and the
        hub's own settings, collections, notes, goals and custom pictures. Everything is kept as dated copies. For a cloud copy, pick a folder that OneDrive, Dropbox, Google Drive
        or Nextcloud syncs.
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
      <div className="flex items-center gap-3">
        <SmallButton
          className="px-4"
          disabled={busy || !b.target}
          title="Only the hub's settings, collections, notes, goals and pictures (quick)"
          onClick={() => {
            setProblem("");
            hubSettingsBackup()
              .then((n) => setHubNote(`Hub settings backed up (${size(n)}) to "Requiem Hub" in your backup folder.`))
              .catch((e) => setProblem(errorText(e)));
          }}
        >
          Back up hub settings only
        </SmallButton>
        {hubNote && <span className="text-ok">{hubNote}</span>}
      </div>
      {b.target && <RestoreHub onError={setProblem} />}
      <div className="flex flex-wrap items-center gap-3">
        <SmallButton
          className="px-4"
          onClick={() =>
            hubSettingsRestorePick()
              .then((done) => done && window.location.reload())
              .catch((e) => setProblem(errorText(e)))
          }
          title="For a backup on another drive or from another computer (Windows or Linux)"
        >
          Restore from another folder…
        </SmallButton>
        <span className="text-[12px] text-steel-3">Your current settings are kept in a &quot;before-restore&quot; folder first.</span>
      </div>
      {report && (
        <div className="terminal p-3">
          <div className="text-bone">
            {report.games != null ? `${report.games} games' saves (${size(report.gameBytes)})` : "Game saves skipped"}
            {` · ${report.folders} extra folder${report.folders === 1 ? "" : "s"} (${size(report.folderBytes)})`}
            {report.hubBytes != null ? ` · hub settings (${size(report.hubBytes)})` : ""}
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

const KEY_INFO: Record<KeyKind, { title: string; what: string; url: string; site: string; extra?: string }> = {
  steam: {
    title: "Steam Web API key",
    what: "Turns on achievements and friends' activity.",
    url: "https://steamcommunity.com/dev/apikey",
    site: "steamcommunity.com/dev/apikey",
    extra: 'Any domain name works, like "localhost". Your Steam profile\'s game details and friends list need to be visible to friends or the public.',
  },
  itad: {
    title: "IsThereAnyDeal API key",
    what: "Compares your wishlist's Steam prices with GOG and other stores in Market → Deals.",
    url: "https://isthereanydeal.com/apps/my/",
    site: "isthereanydeal.com/apps/my",
    extra: "Sign in, press Register app (any name), and copy its API key.",
  },
  curseforge: {
    title: "CurseForge API key",
    what: "Checks your CurseForge modpacks for updates.",
    url: "https://console.curseforge.com/",
    site: "console.curseforge.com",
    extra: "CurseForge has to approve the key, which can take a few days.",
  },
  nexus: {
    title: "Nexus Mods API key",
    what: "Checks the mods in your Mod Organizer and Wabbajack setups for updates on Nexus Mods.",
    url: "https://www.nexusmods.com/settings/api-keys",
    site: "nexusmods.com (Site preferences → API keys, Personal API key)",
    extra: "Use your own personal key only.",
  },
  igdb: {
    title: "IGDB key (Twitch app)",
    what: "Shows how long a game takes to beat in the game details (from IGDB; HowLongToBeat has no API).",
    url: "https://dev.twitch.tv/console/apps",
    site: "dev.twitch.tv/console/apps",
    extra: 'Register an app (any name, OAuth Redirect URL "http://localhost", Client Type Confidential), press New Secret, and paste it here as client id:client secret.',
  },
  steamgriddb: {
    title: "SteamGridDB API key",
    what: "Finds covers and banners for your games (Find art online in the game details).",
    url: "https://www.steamgriddb.com/profile/preferences/api",
    site: "steamgriddb.com (Preferences → API)",
    extra: "Sign in with Steam, then press Generate API key.",
  },
};

/** One of your API keys. Saved in the system password store; the page never sees it again. */
function ApiKey({ kind, os }: { kind: KeyKind; os: string }) {
  const info = KEY_INFO[kind];
  const [source, setSource] = useState<KeySource | null>(null);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const refresh = () =>
    keysStatus()
      .then((k) => setSource(k[kind]))
      .catch(() => setSource("none"));
  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  const saved = source === "mine";
  const store = (k: string) =>
    keySet(kind, k)
      .then((ok) => {
        setText("");
        setNote(ok ? "Key saved." : "Key removed.");
        refresh();
      })
      .catch((e) => setNote(errorText(e)));
  return (
    <div className="mt-6 max-w-xl">
      <div className="side-label">
        {info.title}
        {source === "mine" ? " · yours" : source === "builtin" ? " · built in" : ""}
      </div>
      <p className="text-[12px] text-steel-3">
        {info.what} Get a free key at{" "}
        <button type="button" className="underline hover:text-bone" onClick={() => openInHubLink(info.url)}>
          {info.site}
        </button>
        . {info.extra} It&apos;s kept in {os === "windows" ? "Windows Credential Manager" : "your system keyring"}, never in a file.
        {source === "builtin" && " This copy of the hub has a built-in key, so this works already; a key you save here is used instead."}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <input
          className="field w-[320px]"
          type="password"
          autoComplete="off"
          placeholder={saved ? "A key is saved (type to replace it)" : kind === "igdb" ? "client id:client secret" : "Paste your key"}
          value={text}
          onChange={(e) => setText(e.target.value.trim())}
        />
        <SmallButton disabled={text.length === 0} onClick={() => store(text)}>
          Save key
        </SmallButton>
        {saved && <SmallButton onClick={() => store("")}>Remove</SmallButton>}
      </div>
      {note && <div className="mt-1 text-[11px] text-steel-3">{note}</div>}
    </div>
  );
}

/** Check GitHub for a newer signed release and install it (the hub restarts). */
/** uBlock Origin Lite and Privacy Badger for the built-in browser panel. */
function Blockers({ os }: { os: string }) {
  const [list, setList] = useState<BrowserExt[] | null>(null);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    browserExtList()
      .then(setList)
      .catch(() => setList([]));
  }, []);
  const flip = (e: BrowserExt) => {
    setBusy(e.id);
    setNote(e.installed ? "" : `Downloading ${e.name} from the Chrome Web Store…`);
    browserExtSet(e.id, !e.installed)
      .then((l) => {
        setList(l);
        setNote(e.installed ? `${e.name} removed. Restart the hub to fully unload it.` : `${e.name} is on. The built-in browser reloads with it.`);
      })
      .catch((err) => setNote(errorText(err)))
      .finally(() => setBusy(""));
  };
  return (
    <div className="mt-6 max-w-xl">
      <div className="side-label">Ad and tracker blocking (built-in browser)</div>
      {os !== "windows" ? (
        <p className="text-[12px] text-steel-3">The built-in browser can only load extensions on Windows. On Linux, use your own browser with these add-ons instead.</p>
      ) : (
        <>
          {(list ?? []).map((e) => (
            <Toggle
              key={e.id}
              label={busy === e.id ? `${e.name} (working…)` : e.name}
              checked={e.installed}
              onChange={() => busy === "" && flip(e)}
              hint={`${e.about}${e.version ? ` Version ${e.version}.` : ""}`}
            />
          ))}
          <p className="mt-1 text-[12px] text-steel-3">
            They're downloaded from the Chrome Web Store when you switch them on and run only inside the built-in browser, which keeps its own sign-ins apart from the rest of the
            hub.
          </p>
        </>
      )}
      {note && <p className="mt-2 text-[12px] text-steel-3">{note}</p>}
    </div>
  );
}

function Updates() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState<"" | "check" | "install">("");
  const [note, setNote] = useState("");
  const check = () => {
    setBusy("check");
    setNote("");
    updateCheck()
      .then((i) => {
        setInfo(i);
        if (!i.available) setNote("You're on the newest version.");
      })
      .catch((e) => setNote(errorText(e)))
      .finally(() => setBusy(""));
  };
  const install = () => {
    setBusy("install");
    setNote("Downloading and checking the update's signature… the hub restarts when it's done.");
    updateInstall()
      .catch((e) => setNote(errorText(e)))
      .finally(() => setBusy(""));
  };
  return (
    <div className="mt-6 max-w-xl">
      <div className="side-label">Updates</div>
      <div className="flex items-center gap-2">
        <SmallButton disabled={busy !== ""} onClick={check}>
          {busy === "check" ? "Checking…" : "Check for updates"}
        </SmallButton>
        {info?.available && (
          <PlayButton disabled={busy !== ""} onClick={install}>
            Install v{info.available}
          </PlayButton>
        )}
      </div>
      {info?.notes && info.available && <p className="mt-2 whitespace-pre-line text-[12px] text-steel-3">{info.notes}</p>}
      {note && <p className="mt-2 text-[12px] text-steel-3">{note}</p>}
    </div>
  );
}

/** Settings → Library: the optional "Linux ready?" check on Stats (off until you turn it on). */
function LinuxCheckToggle() {
  const [on, setOn] = useUserData<boolean>("linuxCheck", false);
  return (
    <Toggle
      label='Show the "Linux ready?" check on Stats'
      checked={on}
      onChange={setOn}
      hint="Sorts your games by how well they run on Linux (Steam Deck, ProtonDB and anti-cheat info), for when you're thinking of switching."
    />
  );
}

/** Steam's store tags in the Library, and the ones you hid. Saved right away. */
function StoreTagsSetting() {
  const [on, setOn] = useUserData<boolean>("storeTags", true);
  const [hidden, setHidden] = useUserData<string[]>("storeTagsHidden", []);
  return (
    <>
      <Toggle
        label="Show Steam's store tags on my games"
        checked={on}
        onChange={setOn}
        hint="Games from other stores get the tags of the same game on Steam. Your own tags stay separate."
      />
      {on && hidden.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-[6px] text-[12px] text-steel-3">
          Hidden tags (click to bring back):
          {hidden.map((t) => (
            <button key={t} type="button" className="tag-chip store" onClick={() => setHidden(hidden.filter((h) => h !== t))} title={`Show ${t} again`}>
              {t}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Settings → Music: hide the streaming tabs you don't use. Saved right away. */
function MusicTabs() {
  const [hidden, setHidden] = useUserData<string[]>("musicHidden", []);
  const tabs: [string, string][] = [
    ["spotify", "Spotify"],
    ["applemusic", "Apple Music"],
    ["ytmusic", "YouTube Music"],
    ["bandcamp", "Bandcamp"],
    ["soundcloud", "SoundCloud"],
  ];
  return (
    <>
      <div className="side-label">Tabs in the Music screen</div>
      {tabs.map(([id, label]) => (
        <Toggle
          key={id}
          label={`Show ${label}`}
          checked={!hidden.includes(id)}
          onChange={(v) => setHidden(v ? hidden.filter((h) => h !== id) : [...hidden, id])}
          hint={`Untick to hide the ${label} tab. Nothing is signed out or deleted.`}
        />
      ))}
      <p className="mt-2 text-[12px] text-steel-3">My music and Steam soundtracks always stay. This takes effect right away.</p>
    </>
  );
}

/** Put a hub settings backup back (settings, collections, tags, notes, pictures). Asks twice, then reloads. */
/** Start the hub with the computer (Windows: your Run list; Linux: autostart folder). */
function AutoStart() {
  const [on, setOn] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    autostartGet()
      .then(setOn)
      .catch(() => setOn(false));
  }, []);
  if (on === null) return null;
  return (
    <>
      <Toggle
        label="Start Requiem Hub when the computer starts"
        checked={on}
        onChange={(v) =>
          autostartSet(v)
            .then(setOn)
            .catch((e) => setNote(errorText(e)))
        }
      />
      {note && <div className="text-[11px] text-steel-3">{note}</div>}
    </>
  );
}

function RestoreHub({ onError }: { onError: (m: string) => void }) {
  const [list, setList] = useState<string[]>([]);
  const [pick, setPick] = useState("");
  const [sure, setSure] = useState(false);
  useEffect(() => {
    hubSettingsBackups()
      .then((l) => {
        setList(l);
        setPick(l[0] ?? "");
      })
      .catch(() => {});
  }, []);
  if (!list.length) return null;
  const nice = (n: string) => n.replace(/^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2}).*$/, "$1 at $2:$3");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span>Restore hub settings from</span>
      <select
        className="field w-56"
        value={pick}
        onChange={(e) => {
          setPick(e.target.value);
          setSure(false);
        }}
        aria-label="Backup to restore"
      >
        {list.map((n) => (
          <option key={n} value={n}>
            {nice(n)}
          </option>
        ))}
      </select>
      {!sure ? (
        <SmallButton className="px-4" onClick={() => setSure(true)} title="Put back settings, collections, tags, notes, goals and pictures from this backup">
          Restore…
        </SmallButton>
      ) : (
        <>
          <SmallButton
            className="px-4"
            onClick={() =>
              hubSettingsRestore(pick)
                .then(() => window.location.reload())
                .catch((e) => onError(errorText(e)))
            }
          >
            Yes, replace my settings
          </SmallButton>
          <SmallButton className="px-4" onClick={() => setSure(false)}>
            Cancel
          </SmallButton>
          <span className="text-[12px] text-steel-3">Your current settings are kept in the hub's data folder under "before-restore".</span>
        </>
      )}
    </div>
  );
}
