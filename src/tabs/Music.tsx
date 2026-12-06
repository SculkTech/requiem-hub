import { useState } from "react";
import { useDock } from "../hooks/useDock";
import type { Soundtrack, ToolInfo } from "../lib/types";
import { errorText, spotifyDock, toolLaunch } from "../lib/backend";
import { PageHeader, SmallButton } from "../components/Slab";
import { DockHost } from "../components/PanelHost";
import { WebPanelView } from "../components/WebPanelView";
import { SoundtrackList, SoundtrackTile } from "../components/library/SoundtrackList";

type View = "spotify" | "web" | "soundtracks";

/**
 * MUSIC: Spotify inside the hub (the Spotify app docked here on Windows, or Spotify's
 * web player), plus the Steam soundtracks you own.
 */
export function Music(props: { soundtracks: Soundtrack[]; tools: ToolInfo[]; canDock: boolean; suspended: boolean; onError: (m: string) => void }) {
  const { canDock, onError } = props;
  const [view, setView] = useState<View>(canDock ? "spotify" : "web");
  const [albumId, setAlbumId] = useState<string | null>(null);
  const { dock, start, undock } = useDock("music", canDock, "Spotify", onError);
  const spotify = props.tools.find((t) => t.id === "spotify");
  const album = props.soundtracks.find((a) => a.appId === albumId) ?? props.soundtracks[0];

  const tabs: [View, string][] = [
    ["spotify", "Spotify app"],
    ["web", "Spotify web"],
    ["soundtracks", `Soundtracks · ${props.soundtracks.length}`],
  ];

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="px-5 pt-4">
        <PageHeader
          right={
            <div className="flex gap-[8px]">
              {tabs.map(([v, label]) => (
                <SmallButton key={v} className="px-4" selected={view === v} onClick={() => setView(v)}>
                  {label}
                </SmallButton>
              ))}
            </div>
          }
        >
          Music
        </PageHeader>
      </div>

      <div key={view} className="screen-in flex min-h-0 flex-1 flex-col px-5 pb-4">
        {view === "spotify" &&
          (dock.toolId ? (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <div className="flex justify-end">
                <SmallButton className="w-28" title="Give Spotify its own window again" onClick={undock}>
                  Undock
                </SmallButton>
              </div>
              <DockHost slot="music" hidden={props.suspended || !dock.docked} className="min-h-0 flex-1">
                {dock.docked ? "" : "Waiting for Spotify to open…"}
              </DockHost>
            </div>
          ) : (
            <div className="terminal solid flex flex-col items-start gap-3 p-5">
              <p className="text-[13px] text-bone">Play Spotify without leaving the hub.</p>
              <p className="text-[12px] text-steel-3">
                {canDock
                  ? "This opens your Spotify app and holds it inside this screen, like the tools in Tools. Undock gives it its own window again."
                  : "Docking apps works on Windows. Here, this opens the Spotify app in its own window."}
                {spotify?.detected ? "" : " If Spotify came from the Microsoft Store, that works too. If it isn't installed, use Spotify web."}
              </p>
              <SmallButton className="px-6" onClick={() => (canDock ? start(spotifyDock) : toolLaunch("spotify").catch((e) => onError(errorText(e))))}>
                Open Spotify
              </SmallButton>
            </div>
          ))}
        {view === "web" && (
          <>
            <WebPanelView name="spotify" home="https://open.spotify.com/" addressBar={false} suspended={props.suspended} onError={onError} />
            <p className="pt-2 text-[11px] text-steel-3">If songs won't play here (Spotify needs copy protection the built-in browser may lack), use the Spotify app instead.</p>
          </>
        )}
        {view === "soundtracks" && (
          <div className="flex min-h-0 flex-1 gap-3">
            <div className="terminal grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-[8px] overflow-y-auto p-2">
              {props.soundtracks.map((a) => (
                <SoundtrackTile key={a.appId} album={a} selected={a.appId === album?.appId} onSelect={() => setAlbumId(a.appId)} />
              ))}
              {props.soundtracks.length === 0 && (
                <p className="col-span-full p-3 text-[12px] text-steel-3">No Steam soundtracks installed. Install one in Steam (they're listed as DLC), then Rescan the Library.</p>
              )}
            </div>
            {album && (
              <section className="terminal solid w-[340px] shrink-0 overflow-y-auto p-3" aria-label={album.title}>
                <div className="pixel mb-2 text-[14px] text-brass-4">{album.title}</div>
                <SoundtrackList album={album} />
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
