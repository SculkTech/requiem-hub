import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AppConfig, LibraryResult, SystemInfo, TabId, ToolInfo } from "./lib/types";
import {
  DEFAULT_CONFIG,
  configGet,
  configSet,
  errorText,
  libraryScan,
  systemInfo,
  toolsList,
  windowFullscreen,
  windowSplit,
  onHubOpen,
  openUrl,
  loadSteamFont,
} from "./lib/backend";
import { PanelHost } from "./components/PanelHost";
import { SmallButton } from "./components/Slab";
import { Backdrop } from "./components/Backdrop";
import { SidePanel } from "./components/SidePanel";
import { StatusBar } from "./components/StatusBar";
import { MusicBar } from "./components/MusicBar";
import { DiscordDrawer } from "./components/DiscordDrawer";
import { Wizard } from "./components/Wizard";
import { Library } from "./tabs/Library";
import { Market } from "./tabs/Market";
import { ModsTools } from "./tabs/ModsTools";
import { Mods } from "./tabs/Mods";
import { Music } from "./tabs/Music";
import { Stats } from "./tabs/Stats";
import { Gallery } from "./tabs/Gallery";
import { CouchMode } from "./components/CouchMode";
import { QuickLaunch } from "./components/QuickLaunch";
import { Notifier } from "./components/Notifier";
import { applyTheme } from "./lib/theme";
import { recordPlaytime } from "./lib/playlog";
import { startPadNav } from "./lib/padnav";
import { Browser } from "./tabs/Browser";
import { Community } from "./tabs/Community";
import { Settings } from "./tabs/Settings";

/** `?solo=market` etc.: this window was popped out and shows only that screen. */
const SOLO = new URLSearchParams(location.search).get("solo") as TabId | "discord" | null;
const TITLES: Record<string, string> = {
  library: "Library",
  market: "Market",
  mods: "Mods",
  tools: "Tools",
  music: "Music",
  stats: "Stats",
  gallery: "Screenshots",
  browser: "Browser",
  community: "Community",
  settings: "Settings",
  discord: "Discord",
};
/** Every screen a shortcut can open (side panel actions like Pop out aren't screens). */
const SCREENS: TabId[] = ["stats", "gallery", "library", "market", "mods", "tools", "music", "browser", "community", "settings"];
/** Screens that are full-bleed web pages (no padding around them). */
const FULL_BLEED = new Set(["market", "browser", "community", "music"]);

const PLATFORM: Record<string, string> = { linux: "Linux", windows: "Windows", preview: "Browser preview" };

export default function App() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const featuresOff = useMemo(() => [...(config.discord.enabled ? [] : ["discord"]), ...(config.browser.mode === "disabled" ? ["browser"] : [])], [config.discord.enabled, config.browser.mode]);
  const navHidden = useMemo(() => [...(config.ui.nav_hidden ?? []), ...featuresOff], [config.ui.nav_hidden, featuresOff]);
  const [loaded, setLoaded] = useState(false);
  const [sys, setSys] = useState<SystemInfo>({ os: "preview", sessionType: "unknown", appVersion: "", configPath: "", regionGuess: "US" });
  const [tab, setTab] = useState<TabId>("library");
  const [message, setMessage] = useState("");
  const [library, setLibrary] = useState<LibraryResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [toolsLoading, setToolsLoading] = useState(false);
  const [wizard, setWizard] = useState(false);
  // Couch mode: big-screen, controller-driven layout over everything.
  const [couch, setCouch] = useState(false);
  const [quick, setQuick] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [browserUrl, setBrowserUrl] = useState<string | null>(null);
  // A game to show selected when the Library opens (e.g. clicked in Stats).
  const [focusGame, setFocusGame] = useState<string | null>(null);
  // It only applies to the Library opening right then.
  useEffect(() => {
    if (tab === "library" && focusGame) {
      const t = window.setTimeout(() => setFocusGame(null), 0);
      return () => window.clearTimeout(t);
    }
  }, [tab, focusGame]);

  const showError = useCallback((m: string) => setMessage(m), []);

  const scan = useCallback(() => {
    setScanning(true);
    libraryScan()
      .then((r) => {
        setLibrary(r);
        recordPlaytime(r.games).catch(() => {});
      })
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
    loadSteamFont().catch(() => {});
  }, []);

  useEffect(() => {
    Promise.all([configGet(), systemInfo()])
      .then(([c, s]) => {
        setConfig(c);
        setSys(s);
        setTab(SOLO && SOLO !== "discord" ? SOLO : c.ui.nav_default);
        setWizard(!SOLO && !c.first_run_completed);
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

  const toggleFullscreen = useCallback(() => {
    windowFullscreen()
      .then(setFullscreen)
      .catch((e) => showError(errorText(e)));
  }, [showError]);

  useEffect(() => {
    // Keyboard shortcuts (listed in Settings): F11 fullscreen, Ctrl+1-9 screens,
    // Ctrl+F or / to search, Esc to leave a text box.
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuick((q) => !q);
      } else if (e.ctrlKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setCouch((c) => !c);
      } else if (e.key === "F11") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.ctrlKey && /^[1-9]$/.test(e.key)) {
        const order = (config.ui.nav_order ?? []).filter((id) => !navHidden.includes(id) && SCREENS.includes(id as TabId));
        const next = order[Number(e.key) - 1] as TabId | undefined;
        if (next) {
          e.preventDefault();
          setTab(next);
        }
      } else if ((e.ctrlKey && e.key.toLowerCase() === "f") || (e.key === "/" && !typing)) {
        const box = document.querySelector<HTMLInputElement>("input[data-search]");
        if (box) {
          e.preventDefault();
          box.focus();
          box.select();
        }
      } else if (e.key === "Escape" && typing) {
        (e.target as HTMLElement).blur();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toggleFullscreen, config.ui.nav_order, navHidden]);

  // Controller: move around the whole hub, LB/RB switch screens, Start opens couch mode.
  const navRef = useRef({ tab, order: config.ui.nav_order, hidden: navHidden, paused: wizard });
  navRef.current = { tab, order: config.ui.nav_order, hidden: navHidden, paused: wizard };
  useEffect(() => {
    if (couch) return;
    return startPadNav({
      onStart: () => setCouch(true),
      paused: () => navRef.current.paused,
      onTab: (delta) => {
        const { tab: now, order, hidden } = navRef.current;
        const tabs = (order ?? []).filter((id) => !(hidden ?? []).includes(id) && SCREENS.includes(id as TabId)) as TabId[];
        if (!tabs.length) return;
        const i = tabs.indexOf(now);
        setTab(tabs[(i + delta + tabs.length) % tabs.length]);
      },
    });
  }, [couch]);

  // Links clicked in Discord (or elsewhere) open in the Browser tab, inside the hub.
  const openInHub = useCallback(
    (url: string) => {
      if (config.browser.mode !== "builtin" && !(config.browser.mode === "docked" && sys.os === "windows")) {
        openUrl(url).catch((e) => showError(errorText(e)));
        return;
      }
      setTab("browser");
      setBrowserUrl(url);
    },
    [config.browser.mode, sys.os, showError],
  );
  const clearBrowserUrl = useCallback(() => setBrowserUrl(null), []);
  useEffect(() => {
    const on = (e: Event) => {
      const url = (e as CustomEvent<string>).detail;
      if (typeof url === "string" && url.startsWith("https://")) openInHub(url);
    };
    window.addEventListener("hub-open", on);
    return () => window.removeEventListener("hub-open", on);
  }, [openInHub]);
  useEffect(() => {
    let off: (() => void) | undefined;
    let live = true;
    onHubOpen(openInHub).then((f) => (live ? (off = f) : f()));
    return () => {
      live = false;
      off?.();
    };
  }, [openInHub]);

  const popOut = (t: string) => windowSplit(t).catch((e) => showError(errorText(e)));

  const save = async (next: AppConfig) => setConfig(await configSet(next));
  const patch = (next: AppConfig) => save(next).catch((e) => showError(errorText(e)));

  useEffect(() => applyTheme(config.ui), [config.ui]);

  const motion = !config.ui.reduce_motion;
  const platform = `${PLATFORM[sys.os] ?? sys.os}${sys.sessionType !== "unknown" && sys.sessionType !== sys.os ? ` · ${sys.sessionType}` : ""}`;
  const gameCount = library?.games.length ?? 0;

  const screen = (
    <div key={tab} className={`screen-in h-full ${FULL_BLEED.has(tab) ? "" : "p-5"}`}>
      {tab === "library" && (
        <Library
          result={library}
          loading={scanning}
          tools={tools}
          onRescan={scan}
          onError={showError}
          folders={config.library.folders}
          onFolders={(folders) => patch({ ...config, library: { ...config.library, folders } })}
          favorites={config.library.favorites ?? []}
          onFavorites={(favorites) => patch({ ...config, library: { ...config.library, favorites } })}
          hidden={config.library.hidden ?? []}
          onHidden={(hidden) => patch({ ...config, library: { ...config.library, hidden } })}
          launch={config.library.launch ?? {}}
          onLaunch={(id, opts) => {
            const launch = { ...(config.library.launch ?? {}) };
            if (opts) launch[id] = opts;
            else delete launch[id];
            patch({ ...config, library: { ...config.library, launch } });
          }}
          os={sys.os}
          initialSelected={focusGame}
        />
      )}
      {tab === "market" && <Market games={library?.games ?? []} suspended={wizard || couch} onError={showError} />}
      {tab === "mods" && <Mods games={library?.games ?? []} tools={tools} canDock={sys.os === "windows"} suspended={wizard || couch} onError={showError} />}
      {tab === "gallery" && (
        <Gallery
          onError={showError}
          onDiscord={(note) => {
            showError(note);
            if (config.discord.enabled && !config.discord.drawer) patch({ ...config, discord: { ...config.discord, drawer: true } });
          }}
        />
      )}
      {tab === "stats" && (
        <Stats
          games={(library?.games ?? []).filter((g) => g.source !== "r2modman")}
          onOpen={(id) => {
            setFocusGame(id);
            setTab("library");
          }}
        />
      )}
      {tab === "music" && <Music soundtracks={library?.soundtracks ?? []} tools={tools} canDock={sys.os === "windows"} suspended={wizard || couch} onError={showError} />}
      {tab === "tools" && (
        <ModsTools
          tools={tools}
          loading={toolsLoading}
          canDock={sys.os === "windows"}
          suspended={wizard || couch}
          onTools={setTools}
          onRefresh={refreshTools}
          onError={showError}
        />
      )}
      {tab === "browser" && config.browser.mode !== "disabled" && (
        <Browser
          mode={config.browser.mode}
          config={config}
          canDock={sys.os === "windows"}
          pendingUrl={browserUrl}
          onPendingDone={clearBrowserUrl}
          suspended={wizard || couch}
          onMode={(mode) => patch({ ...config, browser: { ...config.browser, mode } })}
          onConfig={setConfig}
          onError={showError}
        />
      )}
      {tab === "community" && <Community suspended={wizard || couch} onError={showError} onDiscord={config.discord.enabled ? () => patch({ ...config, discord: { ...config.discord, drawer: true } }) : undefined} />}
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
          onConfig={setConfig}
          onTab={setTab}
        />
      )}
    </div>
  );
  const status = (
    <>
      <MusicBar />
      <StatusBar
        items={[message ? message : scanning ? "Scanning library…" : `${gameCount} games`, `Browser: ${config.browser.mode}`, `Region: ${config.market.region}`]}
        alert={!!message}
        onTab={setTab}
      />
    </>
  );

  // Popped-out window: just the one screen, a slim title bar, no side panel.
  if (SOLO) {
    return (
      <div className={`relative flex h-full flex-col ${motion ? "" : "reduce-motion"}`}>
        <Backdrop ui={config.ui} animated={motion} shiftX={0} />
        <header
          className="relative z-10 flex h-11 shrink-0 items-center gap-3 border-b-2 border-ink px-4"
          style={{ background: "color-mix(in srgb, var(--color-panel) 96%, transparent)" }}
        >
          <span className="pixel text-[12px] text-brass-4">Requiem Hub</span>
          <span className="pixel text-[11px] text-bone">{TITLES[SOLO] ?? SOLO}</span>
          <SmallButton className="ml-auto w-28" selected={fullscreen} onClick={toggleFullscreen} title="Fullscreen (F11)">
            Fullscreen
          </SmallButton>
        </header>
        <main className="relative z-10 min-h-0 flex-1" style={{ background: "color-mix(in srgb, var(--color-ink) 45%, transparent)" }}>
          {SOLO === "discord" ? <PanelHost name="discord" className="h-full w-full" /> : screen}
        </main>
        {status}
      </div>
    );
  }

  return (
    <div className={`relative flex h-full flex-col ${motion ? "" : "reduce-motion"}`}>
      <Backdrop ui={config.ui} animated={motion} shiftX={config.ui.sidebar_collapsed ? 32 : 120} />
      <div className="relative flex min-h-0 flex-1">
        <SidePanel
          tab={tab}
          onTab={setTab}
          drawerOpen={config.discord.drawer}
          onToggleDrawer={() => patch({ ...config, discord: { ...config.discord, drawer: !config.discord.drawer } })}
          onPopOut={() => popOut(tab)}
          collapsed={config.ui.sidebar_collapsed}
          onCollapse={() => patch({ ...config, ui: { ...config.ui, sidebar_collapsed: !config.ui.sidebar_collapsed } })}
          fullscreen={fullscreen}
          onFullscreen={toggleFullscreen}
          onCouch={() => setCouch(true)}
          order={config.ui.nav_order ?? []}
          hidden={config.ui.nav_hidden ?? []}
          off={featuresOff}
          onLayout={(nav_order, nav_hidden) => patch({ ...config, ui: { ...config.ui, nav_order, nav_hidden } })}
          version={sys.appVersion}
          platform={platform}
          title={config.ui.look?.title}
          subtitle={config.ui.look?.subtitle}
        />
        <main className="relative min-w-0 flex-1 overflow-hidden" style={{ background: "color-mix(in srgb, var(--color-ink) 45%, transparent)" }}>
          {screen}
        </main>
        {config.discord.enabled && config.discord.drawer && (
          <div className="drawer-in relative z-10 flex">
            <DiscordDrawer
              width={config.ui.discord_width}
              onWidth={(w) => patch({ ...config, ui: { ...config.ui, discord_width: w } })}
              onClose={() => patch({ ...config, discord: { ...config.discord, drawer: false } })}
              onPopOut={() => {
                patch({ ...config, discord: { ...config.discord, drawer: false } });
                popOut("discord");
              }}
              suspended={wizard || couch}
            />
          </div>
        )}
      </div>
      {status}
      {couch && (
        <CouchMode
          games={(library?.games ?? []).filter((g) => g.source !== "r2modman" && !(config.library.hidden ?? []).includes(g.id))}
          favorites={config.library.favorites ?? []}
          onFavorite={(id) => {
            const f = config.library.favorites ?? [];
            patch({ ...config, library: { ...config.library, favorites: f.includes(id) ? f.filter((x) => x !== id) : [...f, id] } });
          }}
          onClose={() => setCouch(false)}
          onError={showError}
        />
      )}
      {quick && !couch && (
        <QuickLaunch
          games={(library?.games ?? []).filter((g) => !(config.library.hidden ?? []).includes(g.id))}
          onClose={() => setQuick(false)}
          onTab={setTab}
          onOpen={(id) => {
            setFocusGame(id);
            setTab("library");
          }}
          onError={showError}
        />
      )}
      {loaded && !wizard && <Notifier games={library?.games ?? []} />}
      {wizard && loaded && (
        <Wizard
          config={config}
          portable={sys.portable}
          onDone={(c) => {
            setConfig(c);
            setWizard(false);
          }}
        />
      )}
    </div>
  );
}
