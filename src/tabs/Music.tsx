import { useEffect, useMemo, useState } from "react";
import { FolderOpen, FolderPlus, Heart, Library as LibraryIcon, Music2, Pause, Play, RefreshCw, Search, Shuffle, SkipBack, SkipForward, X } from "lucide-react";
import { useDock } from "../hooks/useDock";
import type { Soundtrack, ToolInfo } from "../lib/types";
import {
  coverSrc,
  errorText,
  myMusicAddFolder,
  myMusicOpenFolder,
  myMusicRemoveFolder,
  myMusicScan,
  spotifyControl,
  spotifyDock,
  spotifyNow,
  spotifyOpen,
  toolLaunch,
  type MyMusic,
  type NowPlaying,
  type PanelName,
} from "../lib/backend";
import { music, useMusic } from "../lib/music";
import { PageHeader, SmallButton } from "../components/Slab";
import { DockHost } from "../components/PanelHost";
import { WebPanelView } from "../components/WebPanelView";
import { SoundtrackList } from "../components/library/SoundtrackList";

type View = "spotify" | "applemusic" | "ytmusic" | "mine" | "soundtracks";
type Sort = "name" | "tracks" | "artist" | "year";

/** Spotify's "now playing", read every few seconds while this card is on screen. */
function useSpotifyNow(on: boolean) {
  const [now, setNow] = useState<NowPlaying | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = () =>
      spotifyNow()
        .then((n) => live && setNow(n))
        .catch(() => live && setNow(null));
    load();
    const id = window.setInterval(load, 3000);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [on]);
  return [now, setNow] as const;
}

/**
 * MUSIC: Spotify (now playing with controls, search, the app docked here or the web player)
 * and your Steam soundtracks (moved here from the Library), with shuffle and repeat.
 */
export function Music(props: { soundtracks: Soundtrack[]; tools: ToolInfo[]; canDock: boolean; suspended: boolean; onError: (m: string) => void }) {
  const { canDock, onError } = props;
  const [view, setView] = useState<View>("spotify");
  const [web, setWeb] = useState(!canDock);
  const { dock, start, undock } = useDock("music", canDock, "Spotify", onError);
  const spotify = props.tools.find((t) => t.id === "spotify");
  const [now] = useSpotifyNow(view === "spotify");
  const [q, setQ] = useState("");
  const run = (p: Promise<unknown>) => p.catch((e) => onError(errorText(e)));
  const [mine, setMine] = useState<MyMusic | null>(null);
  const [scanning, setScanning] = useState(false);
  const rescan = () => {
    setScanning(true);
    myMusicScan()
      .then(setMine)
      .catch((e) => onError(errorText(e)))
      .finally(() => setScanning(false));
  };
  useEffect(() => {
    if (view === "mine" && !mine && !scanning) rescan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  const openApp = () => (canDock ? start(spotifyDock) : run(toolLaunch("spotify")));

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="px-5 pt-4">
        <PageHeader
          right={
            <div className="flex flex-wrap gap-[8px]">
              {(
                [
                  ["spotify", "Spotify"],
                  ["applemusic", "Apple Music"],
                  ["ytmusic", "YouTube Music"],
                  ["mine", `My music${mine ? ` · ${mine.albums.reduce((n, a) => n + a.tracks.length, 0)}` : ""}`],
                  ["soundtracks", `Soundtracks · ${props.soundtracks.length}`],
                ] as [View, string][]
              ).map(([v, label]) => (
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

      <div key={view} className="screen-in flex min-h-0 flex-1 flex-col gap-3 px-5 pb-4">
        {view === "spotify" && (
          <>
            <section className="terminal solid music-hero flex flex-wrap items-center gap-4 p-4" aria-label="Spotify">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[10px] bg-[#1db954]/15 text-[#1ed760]">
                <Music2 size={28} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] uppercase tracking-wider text-steel-3">{now?.playing ? "Now playing on Spotify" : now?.running ? "Spotify is paused" : "Spotify"}</div>
                <div className="truncate text-[17px] text-bone">
                  {now?.playing ? now.song : now?.running ? "Press play to carry on" : now?.supported ? "Not open yet" : "Open Spotify below"}
                </div>
                {now?.artist && <div className="truncate text-[13px] text-steel-3">{now.artist}</div>}
              </div>
              {now?.supported && (
                <div className="flex items-center gap-2">
                  <button type="button" className="nav-icon" disabled={!now.running} onClick={() => run(spotifyControl("previous"))} aria-label="Previous song">
                    <SkipBack size={18} />
                  </button>
                  <button
                    type="button"
                    className="nav-icon on big"
                    disabled={!now.running}
                    onClick={() => run(spotifyControl("playpause"))}
                    aria-label={now.playing ? "Pause" : "Play"}
                  >
                    {now.playing ? <Pause size={22} /> : <Play size={22} />}
                  </button>
                  <button type="button" className="nav-icon" disabled={!now.running} onClick={() => run(spotifyControl("next"))} aria-label="Next song">
                    <SkipForward size={18} />
                  </button>
                </div>
              )}
              <form
                className="flex w-full items-center gap-2 xl:w-auto"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(spotifyOpen("search", q));
                }}
              >
                <Search size={16} className="text-steel-3" />
                <input className="field w-64" placeholder="Search Spotify…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search Spotify" />
                <SmallButton className="px-3" onClick={() => run(spotifyOpen("liked"))} title="Open your Liked Songs in Spotify">
                  <span className="inline-flex items-center gap-1.5">
                    <Heart size={14} /> Liked
                  </span>
                </SmallButton>
                <SmallButton className="px-3" onClick={() => run(spotifyOpen("library"))} title="Open Your Library in Spotify">
                  <span className="inline-flex items-center gap-1.5">
                    <LibraryIcon size={14} /> Library
                  </span>
                </SmallButton>
              </form>
            </section>

            <div className="flex items-center gap-2">
              <SmallButton className="px-4" selected={!web} onClick={() => setWeb(false)}>
                Spotify app
              </SmallButton>
              <SmallButton className="px-4" selected={web} onClick={() => setWeb(true)}>
                Web player
              </SmallButton>
              {!web && dock.toolId && (
                <SmallButton className="ml-auto w-28" title="Give Spotify its own window again" onClick={undock}>
                  Undock
                </SmallButton>
              )}
            </div>

            {web ? (
              <>
                <WebPanelView name="spotify" home="https://open.spotify.com/" addressBar={false} suspended={props.suspended} onError={onError} />
                <p className="text-[11px] text-steel-3">If songs won't play here (Spotify needs copy protection the built-in browser may lack), use the Spotify app instead.</p>
              </>
            ) : dock.toolId ? (
              <DockHost slot="music" hidden={props.suspended || !dock.docked} className="min-h-0 flex-1">
                {dock.docked ? "" : "Waiting for Spotify to open…"}
              </DockHost>
            ) : (
              <div className="terminal solid flex flex-col items-start gap-3 p-5">
                <p className="text-[13px] text-bone">Play Spotify without leaving the hub.</p>
                <p className="text-[12px] text-steel-3">
                  {canDock
                    ? "This opens your Spotify app and holds it inside this screen, like the tools in Tools. Undock gives it its own window again. The controls above work while Spotify is open, docked or not."
                    : "Docking apps works on Windows. Here, this opens the Spotify app in its own window."}
                  {spotify?.detected ? "" : " If Spotify came from the Microsoft Store, that works too. If it isn't installed, use the web player."}
                </p>
                <SmallButton className="px-6" onClick={openApp}>
                  Open Spotify
                </SmallButton>
              </div>
            )}
          </>
        )}
        {view === "applemusic" && (
          <StreamView
            name="applemusic"
            home="https://music.apple.com/"
            title="Apple Music"
            color="#fa2d48"
            blurb="Sign in with your Apple ID to play your Apple Music library and playlists here. Songs you've bought or synced in iTunes or the Apple Music app also show up in My music."
            suspended={props.suspended}
            onError={onError}
          />
        )}
        {view === "ytmusic" && (
          <StreamView
            name="ytmusic"
            home="https://music.youtube.com/"
            title="YouTube Music"
            color="#ff0033"
            blurb="Sign in with your Google account to play your YouTube Music library, likes and playlists here. Songs you got from Google Takeout can go in your My music folder."
            suspended={props.suspended}
            onError={onError}
          />
        )}
        {view === "mine" && (
          <MyMusicView
            data={mine}
            scanning={scanning}
            onRescan={rescan}
            onAdd={() => run(myMusicAddFolder().then((added) => added && rescan()))}
            onRemove={(p) => run(myMusicRemoveFolder(p).then(rescan))}
            onOpen={(p) => run(myMusicOpenFolder(p))}
          />
        )}
        {view === "soundtracks" && (
          <AlbumBrowser
            albums={props.soundtracks}
            label="Soundtrack"
            empty="No Steam soundtracks installed. Install one in Steam (they're listed as DLC), then Rescan the Library."
          />
        )}
      </div>
    </div>
  );
}

/** Apple Music or YouTube Music's own web player, in a panel inside the hub. */
function StreamView(props: { name: PanelName; home: string; title: string; color: string; blurb: string; suspended: boolean; onError: (m: string) => void }) {
  return (
    <>
      <section className="terminal solid stream-hero flex items-center gap-4 p-4" style={{ ["--stream" as string]: props.color }} aria-label={props.title}>
        <div className="stream-badge">
          <Music2 size={26} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[17px] text-bone">{props.title}</div>
          <div className="text-[12px] text-steel-3">{props.blurb}</div>
        </div>
      </section>
      <WebPanelView name={props.name} home={props.home} addressBar={false} suspended={props.suspended} onError={props.onError} />
      <p className="text-[11px] text-steel-3">
        If songs won't play here (some players need copy protection the built-in browser may lack), open {props.title} in your own browser instead.
      </p>
    </>
  );
}

const KIND: Record<string, string> = { mine: "Your hub folder", added: "Added by you", itunes: "iTunes", apple: "Apple Music app" };

/** Songs from folders on this PC: your own hub folder, iTunes / Apple Music, and folders you add. */
function MyMusicView(props: { data: MyMusic | null; scanning: boolean; onRescan: () => void; onAdd: () => void; onRemove: (p: string) => void; onOpen: (p?: string) => void }) {
  const d = props.data;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <section className="terminal solid flex flex-col gap-2 p-3" aria-label="Music folders">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-bone">Your music folders</span>
          <span className="text-[12px] text-steel-3">
            Put songs (MP3, FLAC, M4A, OGG, WAV, Opus) in your hub folder and they show up here, with album, artist, cover and description read from the files.
          </span>
          <div className="ml-auto flex gap-2">
            <SmallButton className="px-3" onClick={() => props.onOpen()} title="Open your Requiem Hub music folder (made if it's missing)">
              <span className="inline-flex items-center gap-1.5">
                <FolderOpen size={14} /> Open my music folder
              </span>
            </SmallButton>
            <SmallButton className="px-3" onClick={props.onAdd} title="Add another folder of songs">
              <span className="inline-flex items-center gap-1.5">
                <FolderPlus size={14} /> Add folder
              </span>
            </SmallButton>
            <SmallButton className="px-3" onClick={props.onRescan} disabled={props.scanning} title="Read the folders again">
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw size={14} className={props.scanning ? "animate-spin" : ""} /> Rescan
              </span>
            </SmallButton>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {d?.folders.map((f) => (
            <div key={f.path} className={`music-folder ${f.exists ? "" : "dim"}`} title={f.path}>
              <button type="button" className="min-w-0 truncate text-left" onClick={() => f.exists && props.onOpen(f.path)} disabled={!f.exists}>
                <span className="text-bone">{KIND[f.kind]}</span> <span className="text-steel-3">· {f.exists ? `${f.songs} songs` : "not made yet"}</span>
              </button>
              {f.kind === "added" && (
                <button
                  type="button"
                  className="p-0.5 text-steel-3 hover:text-bone"
                  onClick={() => props.onRemove(f.path)}
                  aria-label={`Stop reading ${f.path}`}
                  title="Stop reading this folder (the songs stay)"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
        {d && d.protected > 0 && (
          <p className="text-[11px] text-steel-3">
            {d.protected} song{d.protected === 1 ? " is" : "s are"} copy-protected (.m4p, older iTunes Store purchases) and only play in Apple's own app. Use the Apple Music tab
            for those.
          </p>
        )}
      </section>
      {!d ? (
        <p className="pixel p-3 text-[11px] text-steel-3">Reading your songs…</p>
      ) : (
        <AlbumBrowser albums={d.albums} label="Album" empty="No songs yet. Press Open my music folder, drop some songs in, then Rescan." />
      )}
    </div>
  );
}

/** Albums: search, sort, play, shuffle one or all. Used for Steam soundtracks and My music. */
function AlbumBrowser({ albums, label, empty }: { albums: Soundtrack[]; label: string; empty: string }) {
  const m = useMusic();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [pick, setPick] = useState<string | null>(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const hit = (x?: string) => !!x && x.toLowerCase().includes(s);
    const l = albums.filter((a) => !s || hit(a.title) || hit(a.artist) || hit(a.genre) || a.tracks.some((t) => hit(t.title) || hit(t.artist)));
    const by: Record<Sort, (a: Soundtrack, b: Soundtrack) => number> = {
      name: (a, b) => a.title.localeCompare(b.title),
      tracks: (a, b) => b.tracks.length - a.tracks.length,
      artist: (a, b) => (a.artist ?? "~").localeCompare(b.artist ?? "~") || a.title.localeCompare(b.title),
      year: (a, b) => (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title),
    };
    return [...l].sort(by[sort]);
  }, [albums, q, sort]);
  const album = list.find((a) => a.appId === pick) ?? list[0];
  const tracks = albums.reduce((n, a) => n + a.tracks.length, 0);
  const tagged = albums.some((a) => a.artist || a.year);
  if (albums.length === 0) return <p className="terminal solid p-4 text-[12px] text-steel-3">{empty}</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input data-search className="field w-64" placeholder="Search albums and songs…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search albums and songs" />
        <select className="field w-40" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="name">A to Z</option>
          <option value="tracks">Most tracks</option>
          {tagged && <option value="artist">Artist</option>}
          {tagged && <option value="year">Newest</option>}
        </select>
        <span className="text-[12px] text-steel-3">
          {albums.length} albums · {tracks} songs
        </span>
        <SmallButton className="ml-auto px-4" onClick={() => music.shuffleAll(albums)} title="Random songs from every album here">
          <span className="inline-flex items-center gap-1.5">
            <Shuffle size={14} /> Shuffle everything
          </span>
        </SmallButton>
      </div>
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="terminal grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-[10px] overflow-y-auto p-2">
          {list.map((a) => {
            const playing = m.album?.appId === a.appId && m.playing;
            return (
              <button
                key={a.appId}
                type="button"
                title={a.title}
                onClick={() => setPick(a.appId)}
                onDoubleClick={() => music.play(a)}
                className={`slot album-tile text-left ${a.appId === album?.appId ? "selected" : ""}`}
              >
                <div className="relative flex aspect-square w-full items-center justify-center bg-well">
                  {a.coverPath ? <img src={coverSrc(a.coverPath)} alt="" className="h-full w-full object-cover" /> : <Music2 size={36} className="text-steel-3" />}
                  <span
                    role="button"
                    tabIndex={-1}
                    className={`album-play ${playing ? "on" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (m.album?.appId === a.appId) music.toggle();
                      else music.play(a);
                    }}
                    aria-label={playing ? "Pause" : `Play ${a.title}`}
                  >
                    {playing ? <Pause size={18} /> : <Play size={18} />}
                  </span>
                </div>
                <div className="truncate px-2 pt-1.5 text-[12px] text-bone">{a.title}</div>
                <div className="truncate px-2 pb-1.5 text-[11px] text-steel-3">{a.artist ? `${a.artist} · ${a.tracks.length} songs` : `${a.tracks.length} songs`}</div>
              </button>
            );
          })}
          {list.length === 0 && <p className="col-span-full p-3 text-[12px] text-steel-3">Nothing matches "{q}".</p>}
        </div>
        {album && (
          <section className="terminal solid flex w-[360px] shrink-0 flex-col gap-3 overflow-y-auto p-3 [&>*]:shrink-0" aria-label={album.title}>
            {album.coverPath && <img src={coverSrc(album.coverPath)} alt="" className="aspect-square w-full rounded-[8px] object-cover" />}
            <div>
              <div className="pixel text-[14px] leading-snug text-brass-4">{album.title}</div>
              {(album.artist || album.year || album.genre) && (
                <div className="mt-1 text-[12px] text-steel-3">{[album.artist, album.year, album.genre].filter(Boolean).join(" · ")}</div>
              )}
            </div>
            <div className="flex gap-2">
              <SmallButton className="flex-1" onClick={() => music.play(album)}>
                <span className="inline-flex items-center gap-1.5">
                  <Play size={14} /> Play
                </span>
              </SmallButton>
              <SmallButton
                className="flex-1"
                onClick={() => {
                  music.setShuffle(true);
                  music.play(album, Math.floor(Math.random() * album.tracks.length));
                }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Shuffle size={14} /> Shuffle
                </span>
              </SmallButton>
            </div>
            <SoundtrackList album={album} label={label} />
          </section>
        )}
      </div>
    </div>
  );
}
