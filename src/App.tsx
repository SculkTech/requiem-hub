import { useEffect, useState } from "react";
import type { AppConfig, SystemInfo, TabId } from "./lib/types";
import { DEFAULT_CONFIG, configGet, configSet, systemInfo } from "./lib/backend";
import { EyeBackground } from "./components/EyeBackground";
import { SidePanel } from "./components/SidePanel";
import { StatusBar } from "./components/StatusBar";
import { DiscordDrawer } from "./components/DiscordDrawer";
import { Library } from "./tabs/Library";
import { Market } from "./tabs/Market";
import { ModsTools } from "./tabs/ModsTools";
import { Browser } from "./tabs/Browser";
import { Community } from "./tabs/Community";
import { Settings } from "./tabs/Settings";

const PLATFORM: Record<string, string> = { linux: "Linux", windows: "Windows", preview: "Browser preview" };

export default function App() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [sys, setSys] = useState<SystemInfo>({ os: "preview", sessionType: "unknown", appVersion: "0.0.1", configPath: "" });
  const [tab, setTab] = useState<TabId>("library");
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([configGet(), systemInfo()])
      .then(([c, s]) => {
        setConfig(c);
        setSys(s);
        setTab(c.ui.nav_default);
      })
      .catch((e) => setError(String(e)));
  }, []);

  const save = async (next: AppConfig) => setConfig(await configSet(next));
  const patch = (next: AppConfig) => save(next).catch((e) => setError(String(e)));

  const motion = !config.ui.reduce_motion;
  const platform = `${PLATFORM[sys.os] ?? sys.os}${sys.sessionType !== "unknown" && sys.sessionType !== sys.os ? ` · ${sys.sessionType}` : ""}`;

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
          {tab === "library" && <Library />}
          {tab === "market" && <Market />}
          {tab === "tools" && <ModsTools sys={sys} />}
          {tab === "browser" && <Browser sys={sys} mode={config.browser.mode} onMode={(m) => patch({ ...config, browser: { ...config.browser, mode: m } })} />}
          {tab === "community" && <Community />}
          {tab === "settings" && <Settings key={JSON.stringify(config)} config={config} sys={sys} onSave={save} />}
        </main>
        {config.discord.drawer && (
          <DiscordDrawer presence={config.discord.rich_presence} onPresence={(v) => patch({ ...config, discord: { ...config.discord, rich_presence: v } })} />
        )}
      </div>
      <StatusBar items={[error ? `Error: ${error}` : "Ready", `Browser: ${config.browser.mode}`, `Market region: ${config.market.region}`]} />
    </div>
  );
}
