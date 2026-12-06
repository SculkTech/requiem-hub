import type { BrowserMode } from "../lib/types";
import { browserOpen, errorText } from "../lib/backend";
import { WebPanelView } from "../components/WebPanelView";
import { SmallButton } from "../components/Slab";

/** Built-in browser mounted inside the hub. "Firefox" opens the page in the hub's own Firefox profile. */
export function Browser(props: { mode: BrowserMode; pendingUrl: string | null; onPendingDone: () => void; suspended: boolean; onError: (m: string) => void }) {
  if (props.mode !== "builtin") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <p className="max-w-md text-[13px] leading-relaxed text-bone">
          The built-in browser is off. Links open in {props.mode === "disabled" ? "your default browser" : "the hub's Firefox"}. Turn it back on in Settings → Browser.
        </p>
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
        <SmallButton className="w-24" onClick={() => browserOpen(url).catch((e) => props.onError(errorText(e)))} title="Open this page in the hub's Firefox">
          Firefox
        </SmallButton>
      )}
    />
  );
}
