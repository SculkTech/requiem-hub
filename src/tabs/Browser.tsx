import { useEffect, useRef, useState } from "react";
import type { AppConfig, BrowserMode } from "../lib/types";
import { browserDock, browserOpen, browserPick, dockPoll, dockUndock, errorText, type DockState } from "../lib/backend";
import { WebPanelView } from "../components/WebPanelView";
import { DockHost } from "../components/PanelHost";
import { SmallButton } from "../components/Slab";

const NO_DOCK: DockState = { toolId: null, docked: false, waiting: false, frozen: false };
const WAIT_MS = 30_000;
const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** Built-in / My browser switch, shown on top of either view (Windows only). */
function ModeSwitch(props: { mode: BrowserMode; onMode: (m: BrowserMode) => void }) {
  return (
    <div className="flex gap-[6px]">
      <SmallButton className="w-24" selected={props.mode === "builtin"} onClick={() => props.onMode("builtin")} title="The hub's own browser panel">
        Built-in
      </SmallButton>
      <SmallButton className="w-28" selected={props.mode === "docked"} onClick={() => props.onMode("docked")} title="Your own browser (Firefox, Chrome…) docked here">
        My browser
      </SmallButton>
    </div>
  );
}

/** Your own browser's window, held over this tab (Windows snap-dock). */
function DockedBrowser(props: {
  config: AppConfig;
  pendingUrl: string | null;
  onPendingDone: () => void;
  suspended: boolean;
  onMode: (m: BrowserMode) => void;
  onConfig: (c: AppConfig) => void;
  onError: (m: string) => void;
}) {
  const { onError, pendingUrl, onPendingDone } = props;
  const [dock, setDock] = useState<DockState>(NO_DOCK);
  const waitSince = useRef(0);
  const picked = props.config.browser.custom_path;
  const name = picked ? fileName(picked) : "Firefox";

  const start = (url?: string) => {
    waitSince.current = Date.now();
    browserDock(url)
      .then(setDock)
      .catch((e) => onError(errorText(e)));
  };

  useEffect(() => {
    dockPoll("browser").then(setDock).catch(() => {});
  }, []);

  // Links sent to the Browser tab (from Discord, the store…) open in your browser.
  useEffect(() => {
    if (!pendingUrl) return;
    start(pendingUrl);
    onPendingDone();
    // start only reads stable setters
  }, [pendingUrl, onPendingDone]);

  useEffect(() => {
    if (!dock.toolId) return;
    const id = window.setInterval(
      () => {
        if (dock.waiting && !dock.docked && Date.now() - waitSince.current > WAIT_MS) {
          dockUndock("browser").then(setDock).catch(() => {});
          onError(`${name} didn't open a window the hub could dock.`);
          return;
        }
        dockPoll("browser")
          .then((st) => {
            if (st.frozen) onError(`${name} stopped responding, so it was undocked into its own window.`);
            setDock(st);
          })
          .catch(() => {});
      },
      dock.docked ? 3000 : 1000,
    );
    return () => window.clearInterval(id);
  }, [dock.toolId, dock.docked, dock.waiting, name, onError]);

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-[8px]">
        <ModeSwitch mode="docked" onMode={props.onMode} />
        <span className="ml-2 truncate text-[12px] text-steel-3" title={picked || "Firefox, found automatically"}>
          {name}
        </span>
        <div className="ml-auto flex gap-[8px]">
          <SmallButton className="w-32" onClick={() => browserPick().then(props.onConfig).catch((e) => onError(errorText(e)))} title="Choose which browser program to dock">
            Pick browser
          </SmallButton>
          {dock.toolId ? (
            <SmallButton className="w-28" onClick={() => dockUndock("browser").then(setDock).catch(() => {})} title="Give the browser back its own window">
              Undock
            </SmallButton>
          ) : (
            <SmallButton className="w-28" onClick={() => start()}>
              Open
            </SmallButton>
          )}
        </div>
      </div>
      {dock.toolId ? (
        <DockHost slot="browser" hidden={props.suspended || !dock.docked} className="min-h-0 flex-1">
          {dock.docked ? "" : `Waiting for ${name} to open…`}
        </DockHost>
      ) : (
        <div className="well flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="max-w-md text-[13px] leading-relaxed text-bone">
            Press Open to start {name} docked right here, with your own bookmarks and logins. Pick browser chooses another browser's program (Chrome, Edge, Brave…).
          </p>
        </div>
      )}
    </div>
  );
}

/** The Browser tab: the hub's built-in panel, or your own browser docked (Windows). */
export function Browser(props: {
  mode: BrowserMode;
  config: AppConfig;
  canDock: boolean;
  pendingUrl: string | null;
  onPendingDone: () => void;
  suspended: boolean;
  onMode: (m: BrowserMode) => void;
  onConfig: (c: AppConfig) => void;
  onError: (m: string) => void;
}) {
  if (props.mode === "docked" && props.canDock) {
    return (
      <DockedBrowser
        config={props.config}
        pendingUrl={props.pendingUrl}
        onPendingDone={props.onPendingDone}
        suspended={props.suspended}
        onMode={props.onMode}
        onConfig={props.onConfig}
        onError={props.onError}
      />
    );
  }
  if (props.mode !== "builtin") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <p className="max-w-md text-[13px] leading-relaxed text-bone">
          The built-in browser is off. Links open in {props.mode === "disabled" ? "your default browser" : "the hub's Firefox"}. Turn it back on in Settings → Browser.
        </p>
        {props.canDock && <ModeSwitch mode={props.mode} onMode={props.onMode} />}
      </div>
    );
  }
  return (
    <WebPanelView
      name="browser"
      home="https://duckduckgo.com/"
      suspended={props.suspended}
      onError={props.onError}
      pendingUrl={props.pendingUrl}
      onPendingDone={props.onPendingDone}
      extra={(url) => (
        <>
          {props.canDock && (
            <SmallButton className="w-28" onClick={() => props.onMode("docked")} title="Use your own browser (Firefox, Chrome…) docked here">
              My browser
            </SmallButton>
          )}
          <SmallButton className="w-24" onClick={() => browserOpen(url).catch((e) => props.onError(errorText(e)))} title="Open this page in the hub's Firefox">
            Firefox
          </SmallButton>
        </>
      )}
    />
  );
}
