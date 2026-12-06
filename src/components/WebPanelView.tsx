import { useEffect, useRef, useState } from "react";
import { errorText, panelGo, panelNav, onPanelUrl, type PanelName } from "../lib/backend";
import { PanelHost } from "./PanelHost";
import { SmallButton } from "./Slab";

/** A mounted website with a slim toolbar: back, forward, reload, home, address bar. */
export function WebPanelView(props: {
  name: PanelName;
  home: string;
  suspended: boolean;
  onError: (m: string) => void;
  /** Extra buttons at the end of the toolbar. */
  extra?: (currentUrl: string) => React.ReactNode;
  /** Open this URL as soon as the panel is ready. */
  pendingUrl?: string | null;
  onPendingDone?: () => void;
  addressBar?: boolean;
}) {
  const [address, setAddress] = useState(props.home);
  const [current, setCurrent] = useState(props.home);
  const [loading, setLoading] = useState(true);
  const editing = useRef(false);

  useEffect(() => {
    let stop = () => {};
    onPanelUrl(props.name, (u) => {
      setCurrent(u);
      setLoading(false);
      if (!editing.current) setAddress(u);
    }).then((s) => (stop = s));
    return () => stop();
  }, [props.name]);

  useEffect(() => {
    if (!props.pendingUrl) return;
    const u = props.pendingUrl;
    const id = window.setTimeout(() => {
      panelGo(props.name, u)
        .then(setAddress)
        .catch((e) => props.onError(errorText(e)))
        .finally(() => props.onPendingDone?.());
    }, 500);
    return () => window.clearTimeout(id);
  }, [props.pendingUrl, props.name]);

  const fail = (e: unknown) => props.onError(errorText(e));
  const go = (to = address) => {
    editing.current = false;
    setLoading(true);
    panelGo(props.name, to).then((u) => to !== "home" && setAddress(u)).catch(fail);
  };
  const nav = (a: "back" | "forward" | "reload") => {
    setLoading(true);
    panelNav(props.name, a).catch(fail);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative flex shrink-0 items-center gap-[8px] border-b-2 border-ink bg-panel px-3 py-2">
        <SmallButton className="w-12" onClick={() => nav("back")} title="Back">{"<"}</SmallButton>
        <SmallButton className="w-12" onClick={() => nav("forward")} title="Forward">{">"}</SmallButton>
        <SmallButton className="w-12" onClick={() => nav("reload")} title="Reload">R</SmallButton>
        <SmallButton className="w-20" onClick={() => go("home")} title="Start page">Home</SmallButton>
        {props.addressBar !== false ? (
          <input
            className="field min-w-0 flex-1"
            value={address}
            aria-label="Address"
            spellCheck={false}
            onFocus={(e) => {
              editing.current = true;
              e.target.select();
            }}
            onBlur={() => (editing.current = false)}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && go()}
            placeholder="Type an address or search"
          />
        ) : (
          <div className="min-w-0 flex-1 truncate font-mono text-[11px] text-steel-3" title={current}>{current}</div>
        )}
        {props.extra?.(current)}
        {/* thin brass loading bar */}
        <div className={`load-bar absolute bottom-[-2px] left-0 h-[2px] bg-brass-3 ${loading ? "is-loading" : ""}`} />
      </div>
      <PanelHost name={props.name} hidden={props.suspended} className="min-h-0 flex-1" />
    </div>
  );
}
