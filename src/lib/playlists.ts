import { useUserData } from "./userdata";
import type { Soundtrack, Track } from "./types";

/** A playlist keeps song file paths in your order; songs are looked up in My music and Soundtracks. */
export type Playlist = { id: string; name: string; paths: string[]; created: number };

/** An album's songs with the album's cover, artist and name filled in, ready for mixed lists. */
export function withCover(a: Soundtrack): Track[] {
  return a.tracks.map((t) => ({ ...t, cover: t.cover ?? a.coverPath ?? null, album: t.album ?? a.title, artist: t.artist ?? a.artist }));
}

export function usePlaylists() {
  const [lists, save] = useUserData<Playlist[]>("playlists", []);
  const edit = (id: string, f: (p: Playlist) => Playlist) => save(lists.map((p) => (p.id === id ? f(p) : p)));
  return {
    lists,
    create(name: string, paths: string[] = []) {
      const p = { id: Date.now().toString(36), name: name.trim() || "New playlist", paths, created: Math.floor(Date.now() / 1000) };
      save([...lists, p]);
      return p;
    },
    add: (id: string, paths: string[]) => edit(id, (p) => ({ ...p, paths: [...p.paths, ...paths.filter((x) => !p.paths.includes(x))] })),
    removeAt: (id: string, i: number) => edit(id, (p) => ({ ...p, paths: p.paths.filter((_, j) => j !== i) })),
    move: (id: string, i: number, by: number) =>
      edit(id, (p) => {
        const j = i + by;
        if (j < 0 || j >= p.paths.length) return p;
        const paths = [...p.paths];
        [paths[i], paths[j]] = [paths[j], paths[i]];
        return { ...p, paths };
      }),
    moveTo: (id: string, from: number, to: number) =>
      edit(id, (p) => {
        const paths = [...p.paths];
        const [x] = paths.splice(from, 1);
        if (x === undefined) return p;
        paths.splice(to, 0, x);
        return { ...p, paths };
      }),
    rename: (id: string, name: string) => edit(id, (p) => ({ ...p, name: name.trim() || p.name })),
    remove: (id: string) => save(lists.filter((p) => p.id !== id)),
  };
}
