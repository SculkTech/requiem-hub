import { openUrl } from "../lib/backend";
import { SmallButton, Toggle } from "./Slab";

/** Discord only allows Rich Presence for unapproved apps (spec §5), so no friends list or chat. */
export function DiscordDrawer(props: { presence: boolean; onPresence: (v: boolean) => void }) {
  return (
    <aside className="relative z-10 flex w-[280px] shrink-0 flex-col gap-4 border-l-2 border-ink p-4" style={{ background: "color-mix(in srgb, var(--color-panel) 96%, transparent)" }}>
      <div className="pixel text-[12px] text-brass-4">Discord</div>
      <div className="well p-3 text-[12px]">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 bg-steel-2" />
          <span>Not connected yet</span>
        </div>
        <div className="mt-1 text-steel-3">Rich Presence arrives in step 4.</div>
      </div>
      <Toggle label='Show "Playing …" status' checked={props.presence} onChange={props.onPresence} hint="Shows only the game name. Nothing else is shared." />
      <SmallButton onClick={() => openUrl("discord://")}>Open Discord</SmallButton>
      <p className="text-[12px] leading-relaxed text-steel-3">
        Friends and chat are unavailable here. Discord only lets apps it has approved show them.
      </p>
    </aside>
  );
}
