import { useEffect, useRef, useState } from "react";
import type { ToolInfo } from "../lib/types";
import { dockLaunch, dockPoll, dockUndock, errorText, toolBrowse, toolLaunch, toolSet, type DockState } from "../lib/backend";
import { PageHeader, SmallButton } from "../components/Slab";
import { DockHost } from "../components/PanelHost";

const KIND: Record<string, string> = { mod_manager: "Mod manager", launcher: "Launcher", game: "Game", utility: "Utility" };
const VIA: Record<string, string> = { registry: "Installed apps", desktop: "App menu", flatpak: "Flatpak", path: "Found on disk", user: "You picked it", drive: "Found on another drive" };

const NO_DOCK: DockState = { toolId: null, docked: false, waiting: false, frozen: false };
const WAIT_MS = 30_000;

export function ModsTools(props: {
  tools: ToolInfo[];
  loading: boolean;
  canDock: boolean;
  suspended: boolean;
  onTools: (t: ToolInfo[]) => void;
  onRefresh: () => void;
  onError: (m: string) => void;
}) {
  const { canDock, onError } = props;
  const act = (p: Promise<ToolInfo[] | void>) =>
    p.then((t) => t && props.onTools(t)).catch((e) => props.onError(errorText(e)));

  // Snap-dock: the tool's own window is held over the box below (Windows only).
  const [dock, setDock] = useState<DockState>(NO_DOCK);
  const [showList, setShowList] = useState(false);
  const waitSince = useRef(0);
  const docked = props.tools.find((t) => t.id === dock.toolId);

  useEffect(() => {
    if (canDock) dockPoll("tools").then(setDock).catch(() => {});
  }, [canDock]);

  // While waiting, look for the window every second; once docked, notice when it closes.
  useEffect(() => {
    if (!dock.toolId) return;
    const id = window.setInterval(
      () => {
        if (dock.waiting && !dock.docked && Date.now() - waitSince.current > WAIT_MS) {
          dockUndock("tools").then(setDock).catch(() => {});
          onError(`${docked?.name ?? "The tool"} didn't open a window the hub could dock, so it was left as a normal window.`);
          return;
        }
        dockPoll("tools")
          .then((st) => {
            if (st.frozen) onError(`${docked?.name ?? "The tool"} stopped responding, so it was undocked into its own window.`);
            setDock(st);
          })
          .catch(() => {});
      },
      dock.docked ? 3000 : 1000,
    );
    return () => window.clearInterval(id);
  }, [dock.toolId, dock.docked, dock.waiting, docked?.name, onError]);

  const launch = (t: ToolInfo) => {
    if (!canDock || t.kind === "game") return act(toolLaunch(t.id));
    waitSince.current = Date.now();
    setShowList(false);
    dockLaunch(t.id)
      .then(setDock)
      .catch((e) => onError(errorText(e)));
  };

  if (dock.toolId && !showList) {
    return (
      <div className="flex h-full flex-col gap-3">
        <PageHeader
          right={
            <div className="flex gap-[8px]">
              <SmallButton className="w-28" onClick={() => setShowList(true)}>All tools</SmallButton>
              <SmallButton className="w-28" title="Give the tool back its own window" onClick={() => dockUndock("tools").then(setDock).catch(() => {})}>
                Undock
              </SmallButton>
            </div>
          }
        >
          {docked?.name ?? "Tool"}
        </PageHeader>
        <DockHost slot="tools" hidden={props.suspended || !dock.docked} className="min-h-0 flex-1">
          {dock.docked ? "" : `Waiting for ${docked?.name ?? "the tool"} to open…`}
        </DockHost>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader
        right={
          <div className="flex gap-[8px]">
            {dock.toolId && (
              <SmallButton className="w-32" onClick={() => setShowList(false)}>Back to {docked?.name ?? "tool"}</SmallButton>
            )}
            <SmallButton className="w-32" onClick={props.onRefresh} disabled={props.loading}>{props.loading ? "Looking" : "Look again"}</SmallButton>
          </div>
        }
      >
        Mods &amp; Tools
      </PageHeader>
      <p className="text-[12px] text-steel-3">
        The hub looks for each tool on your computer. If one isn't found, use Browse to point at its program. Pin a tool to put it on the Library quick bar.
        {canDock && " Launch opens the tool docked inside this screen; Undock gives it its own window again."}
      </p>
      <div className="terminal min-h-0 flex-1 overflow-y-auto">
        <table className="w-full border-separate border-spacing-y-[4px] text-[12px]">
          <thead className="pixel text-left text-[10px] text-steel-3">
            <tr>
              <th className="px-3 font-normal">Tool</th>
              <th className="font-normal">Found</th>
              <th className="font-normal">Pin</th>
              <th />
            </tr>
          </thead>
          <tbody className="stagger">
            {props.tools.map((t) => (
              <tr key={t.id} className={`slot ${t.supportedHere || t.detected ? "" : "opacity-60"}`}>
                <td className="px-3 py-2">
                  <div className="text-bone">{t.name}</div>
                  <div className="text-[11px] text-steel-3">
                    {KIND[t.kind]}
                    {!t.supportedHere && t.os.linuxNote ? ` · ${t.os.linuxNote}` : ""}
                  </div>
                </td>
                <td className="max-w-[320px]">
                  {t.detected ? (
                    <div>
                      <span className="text-ok">{VIA[t.detectedVia ?? ""] ?? "Yes"}</span>
                      <div className="truncate font-mono text-[10px] text-steel-3" title={t.location ?? ""}>{t.location}</div>
                    </div>
                  ) : (
                    <span className="text-steel-3">Not found</span>
                  )}
                </td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Pin ${t.name}`}
                    checked={t.pinned}
                    onChange={(e) => act(toolSet(t.id, { pinned: e.target.checked }))}
                    className="accent-[var(--color-brass-3)]"
                  />
                </td>
                <td className="py-1 pr-3">
                  <div className="flex justify-end gap-[8px]">
                    {t.detectedVia === "user" && (
                      <SmallButton className="w-20" onClick={() => act(toolSet(t.id, { clearPath: true }))} title="Forget the program you picked">Reset</SmallButton>
                    )}
                    <SmallButton className="w-24" onClick={() => act(toolBrowse(t.id))}>Browse</SmallButton>
                    <SmallButton className="w-24" disabled={!t.detected} title={t.detected ? undefined : "Not found yet"} onClick={() => launch(t)}>
                      Launch
                    </SmallButton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
