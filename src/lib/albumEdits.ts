import type { Soundtrack } from "./types";

/**
 * Your changes to an album, kept in the hub only (song files are never changed):
 * a new name, album artist, year or genre, your own cover, or "merge into" another album.
 */
export type AlbumEdit = { title?: string; artist?: string; year?: number; genre?: string; cover?: boolean; merge?: string };
export type AlbumEdits = Record<string, AlbumEdit>;

/** Apply edits: merged albums join their target (songs sorted by disc order and number), then names and covers change. */
export function applyEdits(albums: Soundtrack[], edits: AlbumEdits, art: Record<string, string>): Soundtrack[] {
  const ids = new Set(albums.map((a) => a.appId));
  // Follow merge chains (A → B → C) to the album that stays, ignoring loops and gone albums.
  const root = (id: string) => {
    const seen = new Set<string>();
    let cur = id;
    while (edits[cur]?.merge && ids.has(edits[cur].merge!) && !seen.has(cur)) {
      seen.add(cur);
      cur = edits[cur].merge!;
    }
    return seen.has(cur) ? id : cur;
  };
  const extra = new Map<string, Soundtrack[]>();
  for (const a of albums) {
    const r = root(a.appId);
    if (r !== a.appId) extra.set(r, [...(extra.get(r) ?? []), a]);
  }
  return albums
    .filter((a) => root(a.appId) === a.appId)
    .map((a) => {
      const e = edits[a.appId] ?? {};
      const more = extra.get(a.appId) ?? [];
      const title = e.title || a.title;
      const cover = (e.cover && art[`album:${a.appId}`]) || a.coverPath || more.find((m) => m.coverPath)?.coverPath;
      let tracks = [...a.tracks, ...more.flatMap((m) => m.tracks.map((t) => ({ ...t, cover: t.cover ?? m.coverPath })))];
      if (more.length) tracks = tracks.sort((x, y) => (x.number ?? 999) - (y.number ?? 999) || x.title.localeCompare(y.title));
      if (e.title || e.cover) tracks = tracks.map((t) => ({ ...t, album: e.title ? title : t.album, cover: e.cover ? cover : t.cover }));
      return {
        ...a,
        title,
        artist: e.artist || a.artist || more.find((m) => m.artist)?.artist,
        year: e.year || a.year || more.find((m) => m.year)?.year,
        genre: e.genre || a.genre || more.find((m) => m.genre)?.genre,
        coverPath: cover,
        tracks,
        mergedFrom: more.map((m) => ({ id: m.appId, title: m.title, songs: m.tracks.length })),
      };
    });
}
