import { useCallback, useEffect, useState } from "react";
import type { AppConfig, LibraryResult, SystemInfo, TabId, ToolInfo } from "./lib/types";
import { DEFAULT_CONFIG, configGet, configSet, errorText, libraryScan, systemInfo, toolsList } from "./lib/backend";
import { EyeBackground } from "./components/EyeBackground";
import { SidePanel } from "./components/SidePanel";
import { StatusBar } from "./components/StatusBar";
import { DiscordDrawer } from "./components/DiscordDrawer";
import { Wizard } from "./components/Wizard";
import { Library } from "./tabs/Library";
import { Market } from "./tabs/Market";
import { ModsTools } from "./tabs/ModsTools";
import { Browser } from "./tabs/Browser";
import { Community } from "./tabs/Community";
import { Settings } from "./tabs/Settings";

const PLATFORM: Record<string, string> = { linux: "Linux", windows: "Windows", preview: "Browser preview" };

export default function App() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [loaded, setLoaded] = useState(false);
  const [sys, setSys] = useState<SystemInfo>({ os: "preview", sessionType: "unknown", appVersion: "", configPath: "", regionGuess: "US" });
  const [tab, setTab] = useState<TabId>("library");
  const [message, setMessage] = useState("");
  const [library, setLibrary] = useState<LibraryResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [toolsLoading, setToolsLoading] = useState(false);
  const [wizard, setWizard] = useState(false);

  const showError = useCallback((m: string) => setMessage(m), []);

  const scan = useCallback(() => {
    setScanning(true);
    libraryScan()
      .then(setLibrary)
      .catch((e) => showError(errorText(e)))
      .finally(() => setScanning(false));
  }, [showError]);

  const refreshTools = useCallback(() => {
    setToolsLoading(true);
    toolsList()
      .then(setTools)
      .catch((e) => showError(errorText(e)))
      .finally(() => setToolsLoading(false));
  }, [showError]);

  useEffect(() => {
    Promise.all([configGet(), systemInfo()])
      .then(([c, s]) => {
        setConfig(c);
        setSys(s);
        setTab(c.ui.nav_default);
        setWizard(!c.first_run_completed);
        setLoaded(true);
      })
      .catch((e) => showError(errorText(e)));
  }, [showError]);

  // Scan once settings are loaded and the wizard is out of the way (spec: no work before setup).
  useEffect(() => {
    if (loaded && !wizard) {
      scan();
      refreshTools();
    }
  }, [loaded, wizard, scan, refreshTools]);

  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(() => setMessage(""), 8000);
    return () => window.clearTimeout(id);
  }, [message]);

  const save = async (next: AppConfig) => setConfig(await configSet(next));
  const patch = (next: AppConfig) => save(next).catch((e) => showError(errorText(e)));

  const motion = !config.ui.reduce_motion;
  const platform = `${PLATFORM[sys.os] ?? sys.os}${sys.sessionType !== "unknown" && sys.sessionType !== sys.os ? ` · ${sys.sessionType}` : ""}`;
  const gameCount = library?.games.length ?? 0;

  return (
    <div className={`relative flex h-full flex-col ${motion ? "" : "reduce-motion"}`}>
      <EyeBackground animated={motion && config.ui.animated_background} shiftX={60} />
      <div className="relative flex min-h-0 flex-1">
        <SidePanel
          tab={tab}
          onTab={setTab}
          drawerOpen={config.discord.drawer}
          onToggleDrawer={() => patch({ ...config, discord: { ...config.discord, drawer: !config.discord.drawer } })}
          version={sys.appVersion}
          platform={platform}
        />
        <main className="relative min-w-0 flex-1 p-5" style={{ background: "color-mix(in srgb, var(--color-ink) 45%, transparent)" }}>
          {tab === "library" && <Library result={library} loading={scanning} tools={tools} onRescan={scan} onError={showError} />}
          {tab === "market" && <Market />}
          {tab === "tools" && <ModsTools tools={tools} loading={toolsLoading} onTools={setTools} onRefresh={refreshTools} onError={showError} />}
          {tab === "browser" && <Browser sys={sys} mode={config.browser.mode} onMode={(m) => patch({ ...config, browser: { ...config.browser, mode: m } })} onError={showError} />}
          {tab === "community" && <Community />}
          {tab === "settings" && (
            <Settings
              key={JSON.stringify(config)}
              config={config}
              sys={sys}
              onSave={async (c) => {
                await save(c);
                scan();
                refreshTools();
              }}
              onRunWizard={() => setWizard(true)}
            />
          )}
        </main>
        {config.discord.drawer && (
          <DiscordDrawer presence={config.discord.rich_presence} onPresence={(v) => patch({ ...config, discord: { ...config.discord, rich_presence: v } })} onError={showError} />
        )}
      </div>
      <StatusBar
        items={[
          message ? message : scanning ? "Scanning library…" : `${gameCount} games`,
          `Browser: ${config.browser.mode}`,
          `Region: ${config.market.region}`,
        ]}
        alert={!!message}
      />
      {wizard && loaded && (
        <Wizard
          config={config}
          onDone={(c) => {
            setConfig(c);
            setWizard(false);
          }}
        />
      )}
    </div>
  );
}
