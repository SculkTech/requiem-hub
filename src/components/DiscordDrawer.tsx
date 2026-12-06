import { discordPanel, errorText, openUrl } from "../lib/backend";
import { SmallButton, Toggle } from "./Slab";

export function DiscordDrawer(props: { presence: boolean; onPresence: (v: boolean) => void; onError: (m: string) => void }) {
  return (
    <aside className="relative z-10 flex w-[280px] shrink-0 flex-col gap-4 border-l-2 border-ink p-4" style={{ background: "color-mix(in srgb, var(--color-panel) 96%, transparent)" }}>
      <div className="pixel text-[12px] text-brass-4">Discord</div>
      <p className="text-[12px] leading-relaxed text-bone">
        Opens Discord's own web app in a window beside the hub. Sign in once and you get your friends, DMs and servers.
      </p>
      <SmallButton onClick={() => discordPanel().catch((e) => props.onError(errorText(e)))}>Open Discord here</SmallButton>
      <SmallButton onClick={() => openUrl("discord://")}>Open Discord app</SmallButton>
      <div className="divider" />
      <Toggle label='Show "Playing …" status' checked={props.presence} onChange={props.onPresence} hint="Arrives in step 4. Shows only the game name." />
      <p className="mt-auto text-[11px] leading-relaxed text-steel-3">The Discord window can only show Discord. It has no access to your files or the rest of the hub.</p>
    </aside>
  );
}
