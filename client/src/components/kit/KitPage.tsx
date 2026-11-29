/**
 * THE PAGE SKELETON, the same in every place (PASS-2, 28 Nov 2026: "extend the grounds to be 2/3 the screen and have
 * the Scarlet/agent and explore box be the other 1/3").
 *
 * - 1280 and wider: the work takes two thirds (a narrow rail on its left where the place has one, then the reading
 *   column) and the side panel the other third, the same width in the same spot everywhere. One press folds the panel
 *   to a thin strip; the caller remembers that per person (`folded`, `onFoldChange`).
 * - Narrower: one column. The side panel becomes a sheet rising from a bar at the foot ("Ask Scarlet or find anything"),
 *   and the place's main act sits in a thumb dock above the bar. A slip's press can sit there too (useKitDock).
 *
 * The side panel is a SLOT: the shell fills it (Find anything above Scarlet). It is drawn once, so its conversation
 * and draft are one, whether it stands beside the work or rises as a sheet. Nothing is fetched here.
 *
 * A KitPage inside a KitPage is a pass-through (a place's frame.tsx keeps its own KitPage, and the shell mounts the
 * outer one): it draws only its children, hands its `saveBar`, `dock` and (when the outer has no rail of its own) `rail`
 * up to the outer to draw in its slots, takes them back on unmount, and ignores its `panel`, `panelName`, `barLabel`,
 * `folded` and `onFoldChange`.
 *
 * The look is kit.css (kit-* classes), which ships only with a page that uses the kit.
 */
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import "./kit.css";

export interface KitPageProps {
  /** The work: the place's own page. */
  children: ReactNode;
  /** A narrow rail on the work's left (Find within the place, ways in, filters), where the place has one. */
  rail?: ReactNode;
  /** The side panel's contents (the shell's: Find anything, then Scarlet). Null draws no panel and no bar: the work takes the whole width. */
  panel: ReactNode;
  /** The side panel's name, read aloud and on its fold control ("Scarlet and Find anything"). */
  panelName: string;
  /** The words on the bar at a phone's foot ("Ask Scarlet or find anything"). */
  barLabel: string;
  /** The place's main act, in the thumb dock above the bar on a phone. */
  dock?: ReactNode;
  /**
   * The place's save or decide bar. On a phone it sits on top of the stack, bottom to top: the bar that raises the
   * panel, the thumb dock, then this. From 1280 it keeps to the foot of the work. A place that draws its own pinned bar
   * instead sets its `bottom` to `calc(var(--tabbar-h, 0px) + var(--kit-foot-h))`, which KitPage measures.
   */
  saveBar?: ReactNode;
  /** The panel folded to a thin strip (1280 and wider). */
  folded?: boolean;
  /** Called when a person folds or opens the panel; the caller keeps it per person. Left out, the panel cannot fold. */
  onFoldChange?: (folded: boolean) => void;
  className?: string;
}

/**
 * What an outer KitPage gives a KitPage nested inside it: whether it already has a rail, and setters for the slots the
 * inner one hands up. Null outside a KitPage.
 */
export interface KitPageContextValue {
  outerHasRail: boolean;
  handRail: (node: ReactNode) => void;
  handSaveBar: (node: ReactNode) => void;
  handDock: (node: ReactNode) => void;
}
export const KitPageContext = createContext<KitPageContextValue | null>(null);

/** The thumb dock's element on a phone, for a press that belongs there (the slip's). Null outside a KitPage. */
const DockContext = createContext<HTMLElement | null>(null);
export const useKitDock = (): HTMLElement | null => useContext(DockContext);

/** Whether the page is wide enough for the panel to stand beside the work (1280). */
export const WIDE_QUERY = "(min-width: 80rem)";
export function useWide(): boolean {
  const read = () => {
    try {
      return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(WIDE_QUERY).matches;
    } catch {
      return false;
    }
  };
  const [wide, setWide] = useState(read);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(WIDE_QUERY);
    const on = () => setWide(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return wide;
}

/** A chevron, drawn inline. `dir` is where it points. */
function Chevron({ dir }: { dir: "left" | "right" | "down" }) {
  const d = dir === "left" ? "m15 18-6-6 6-6" : dir === "right" ? "m9 18 6-6-6-6" : "m6 9 6 6 6-6";
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The height of an element as drawn, for the stack's offsets. */
function useHeight(el: HTMLElement | null): number {
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setH(el.offsetHeight || 0);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);
  return h;
}

export function KitPage(props: KitPageProps) {
  const outer = useContext(KitPageContext);
  return outer ? <NestedKitPage outer={outer} rail={props.rail} dock={props.dock} saveBar={props.saveBar}>{props.children}</NestedKitPage> : <OuterKitPage {...props} />;
}

/** A KitPage inside a KitPage: its children, and its slots handed up to the outer's. */
function NestedKitPage({ outer, children, rail, dock, saveBar }: { outer: KitPageContextValue; children: ReactNode; rail?: ReactNode; dock?: ReactNode; saveBar?: ReactNode }) {
  const handedRail = outer.outerHasRail ? null : (rail ?? null);
  useLayoutEffect(() => outer.handRail(handedRail));
  useLayoutEffect(() => outer.handSaveBar(saveBar ?? null));
  useLayoutEffect(() => outer.handDock(dock ?? null));
  useLayoutEffect(
    () => () => {
      outer.handRail(null);
      outer.handSaveBar(null);
      outer.handDock(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return <>{children}</>;
}

function OuterKitPage({ children, rail: ownRail, panel, panelName, barLabel, dock: ownDock, saveBar: ownSaveBar, folded = false, onFoldChange, className = "" }: KitPageProps) {
  const { t } = useLingui();
  const [handedRail, setHandedRail] = useState<ReactNode>(null);
  const [handedSave, setHandedSave] = useState<ReactNode>(null);
  const [handedDock, setHandedDock] = useState<ReactNode>(null);
  const rail = ownRail || handedRail;
  const saveBar = ownSaveBar || handedSave;
  const dock = ownDock || handedDock;
  const outerHasRail = Boolean(ownRail);
  const nested = useMemo<KitPageContextValue>(() => ({ outerHasRail, handRail: setHandedRail, handSaveBar: setHandedSave, handDock: setHandedDock }), [outerHasRail]);
  const [open, setOpen] = useState(false);
  const [dockEl, setDockEl] = useState<HTMLElement | null>(null);
  const sheetId = useId();
  const bar = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const hasPanel = panel !== null && panel !== undefined && panel !== false;
  const canFold = Boolean(onFoldChange) && hasPanel;
  const isFolded = canFold && folded;
  const [footEl, setFootEl] = useState<HTMLElement | null>(null);
  const [saveEl, setSaveEl] = useState<HTMLElement | null>(null);
  const footH = useHeight(footEl);
  const saveH = useHeight(saveEl);
  const stack = { "--kit-foot-h": `${footH}px`, "--kit-save-h": `${saveH}px` } as CSSProperties;

  // The sheet open: Escape closes it and the bar takes focus back.
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        bar.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const foldLabel = t({ message: `Fold ${panelName} away`, context: "shared kit, the side panel's fold control" });
  const unfoldLabel = t({ message: `Open ${panelName}`, context: "shared kit, the side panel's fold control" });
  const closeLabel = t({ message: `Close ${panelName}`, context: "shared kit, the side panel's sheet on a phone" });

  return (
    <KitPageContext.Provider value={nested}>
    <DockContext.Provider value={dockEl}>
      <div data-kit-page="" data-folded={isFolded ? "" : undefined} data-no-panel={hasPanel ? undefined : ""} className={`kit-page ${className}`} style={stack}>
        <div data-kit-work="" data-rail={rail ? "" : undefined} className="kit-work">
          {rail ? (
            <aside data-kit-rail="" className="kit-rail">
              {rail}
            </aside>
          ) : null}
          <div data-kit-reading="" className="kit-reading">
            {children}
            {saveBar ? (
              <div ref={setSaveEl} data-kit-save="" className="kit-save">
                {saveBar}
              </div>
            ) : null}
          </div>
        </div>

        {/* The side panel: beside the work from 1280, a sheet from the foot below that. Drawn once, and only when filled. */}
        {hasPanel ? (
        <aside
          id={sheetId}
          aria-label={panelName}
          data-kit-panel=""
          data-open={open ? "" : undefined}
          role={open ? "dialog" : undefined}
          aria-modal={open ? true : undefined}
          className="kit-panel"
        >
          <div className="kit-panel-head">
            <button
              ref={closeRef}
              type="button"
              onClick={() => {
                setOpen(false);
                bar.current?.focus();
              }}
              className="kit-control kit-close"
            >
              <Chevron dir="down" />
              {closeLabel}
            </button>
            {canFold ? (
              <button
                type="button"
                onClick={() => onFoldChange?.(!isFolded)}
                aria-expanded={!isFolded}
                aria-label={isFolded ? unfoldLabel : foldLabel}
                title={isFolded ? unfoldLabel : foldLabel}
                data-kit-fold=""
                className="kit-control kit-fold"
              >
                <Chevron dir={isFolded ? "left" : "right"} />
              </button>
            ) : null}
          </div>
          <div data-kit-panel-body="" data-text-panel="" className="kit-panel-body">
            {panel}
          </div>
        </aside>
        ) : null}

        {/* A phone's foot: the place's main act in the thumb dock, then the bar that raises the panel. */}
        <div ref={setFootEl} data-kit-foot="" className="kit-foot">
          <div ref={setDockEl} data-kit-dock="" className="kit-dock">
            {dock}
          </div>
          {hasPanel ? (
            <button ref={bar} type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls={sheetId} data-kit-bar="" className="kit-bar">
              <span aria-hidden="true" className="kit-bar-dot" />
              {barLabel}
            </button>
          ) : null}
        </div>
      </div>
    </DockContext.Provider>
    </KitPageContext.Provider>
  );
}
