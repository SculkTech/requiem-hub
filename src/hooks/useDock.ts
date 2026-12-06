import { useCallback, useEffect, useRef, useState } from "react";
import { dockPoll, dockUndock, errorText, type DockSlot, type DockState } from "../lib/backend";

const NO_DOCK: DockState = { toolId: null, docked: false, waiting: false, frozen: false };
const WAIT_MS = 30_000;

/**
 * A docked window in one slot (Mods & Tools or Browser): starts it, watches it
 * (every second while its window is coming up, then every 3 s to notice it closing
 * or freezing) and gives it back. `name` is used in the messages.
 */
export function useDock(slot: DockSlot, enabled: boolean, name: string, onError: (m: string) => void) {
  const [dock, setDock] = useState<DockState>(NO_DOCK);
  const since = useRef(0);

  useEffect(() => {
    if (enabled)
      dockPoll(slot)
        .then(setDock)
        .catch(() => {});
  }, [slot, enabled]);

  useEffect(() => {
    if (!dock.toolId) return;
    const id = window.setInterval(
      () => {
        if (dock.waiting && !dock.docked && Date.now() - since.current > WAIT_MS) {
          dockUndock(slot)
            .then(setDock)
            .catch(() => {});
          onError(`${name} didn't open a window the hub could dock, so it was left as a normal window.`);
          return;
        }
        dockPoll(slot)
          .then((st) => {
            if (st.frozen) onError(`${name} stopped responding, so it was undocked into its own window.`);
            setDock(st);
          })
          .catch(() => {});
      },
      dock.docked ? 3000 : 1000,
    );
    return () => window.clearInterval(id);
  }, [slot, dock.toolId, dock.docked, dock.waiting, name, onError]);

  /** Run a start call (dockLaunch / browserDock) and track the window it opens. */
  const start = useCallback(
    (begin: () => Promise<DockState>) => {
      since.current = Date.now();
      begin()
        .then(setDock)
        .catch((e) => onError(errorText(e)));
    },
    [onError],
  );
  const undock = useCallback(
    () =>
      dockUndock(slot)
        .then(setDock)
        .catch(() => {}),
    [slot],
  );

  return { dock, start, undock };
}
