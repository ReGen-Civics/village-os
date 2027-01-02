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
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLingui } from "@lingui/react/macro";
import "./kit.css";

export interface KitPageProps {
  /** The work: the place's own page. */
  children: ReactNode;
  /** A narrow rail on the work's left (Find within the place, ways in, filters), where the place has one. */
  rail?: ReactNode;
  /**
   * What the rail is, in a word or two ("Find", "Needs you"). Given, the rail folds behind one button with these words
   * under 1024 px, beside the head's own row, so on a phone the page is the page (23 Dec 2026: the Hall's page had 5% of
   * the first screen and the Tower's 12%). Left out, the rail stands open above the work there, as it did.
   */
  railName?: string;
  /** The page the rail stands beside, as a key: when it changes the folded rail shuts, so a new room opens on itself. */
  railOf?: string;
  /**
   * The place's head: its name and its row of rooms. Beside a rail it heads the reading column; on a phone, where the work
   * is one column, it stands above the rail, so a place reads name, then its Find and filters, then the work.
   */
  head?: ReactNode;
  /** The side panel's contents (the shell's: Find anything, then Scarlet). Null draws no panel and no bar: the work takes the whole width. */
  panel: ReactNode;
  /** The side panel's name, read aloud and on its fold control ("Scarlet and Find anything"). */
  panelName: string;
  /** A door that stands beside the bar at the foot of a phone (the shell's list of every page). Left out: the bar alone. */
  barBeside?: ReactNode;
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
  /**
   * The panel's width beside the work (1280 and wider), in CSS pixels, or null for the standard width. The page clamps
   * it to KIT_PANEL_MIN_PX and KIT_PANEL_MAX_SHARE of the window as drawn, so a width kept on a wide window never
   * covers the work on a narrower one.
   */
  panelWidth?: number | null;
  /**
   * Called when a person drags the panel's inner edge (or moves it with the keys while it has focus), with the new
   * width, or null when they double-press it back to the standard width. The caller keeps it per person. Left out, the
   * panel has no handle.
   */
  onPanelWidthChange?: (px: number | null) => void;
  /** The least the work is left while the panel is sized by hand. Left out, what the grounds' map needs. */
  workMinPx?: number;
  /** Called when a person pulls the edge a good way past its widest (or presses End twice): they want the panel to have the whole area. */
  onPanelPulled?: () => void;
  /** The panel takes the whole area beside the band, and the work is set aside until it returns (1280 and wider). */
  panelFull?: boolean;
  /** Below 1280, where the panel is a sheet: raise it, once, when this turns true. Lowered, it stays down. */
  panelRaised?: boolean;
  className?: string;
}

/** The narrowest a person may drag the panel, in CSS pixels. */
export const KIT_PANEL_MIN_PX = 320;
/** The widest, as a share of the window. */
export const KIT_PANEL_MAX_SHARE = 0.6;
/**
 * The work's floor while the panel is sized by hand: the width the grounds need for every painting to stay at least as
 * large as on the old map (measured 29 Nov 2026 with scripts/check-garden-doors.mjs: at 1280 the land is 884 px with
 * the standard 340 px panel, and a wider panel shrank every painting below today's and pushed three places below the
 * window). So the widest is the smaller of 60% of the window and what leaves the work this much.
 */
export const KIT_WORK_MIN_PX = 880;
/**
 * The work's floor where no map is drawn: a room is reading and forms, which reflow. At 1280 the map's floor left the
 * panel 24 px to move in, so a person who pulled the edge saw nothing happen; in a room it now has about 260.
 */
export const KIT_ROOM_MIN_PX = 640;
/** How far past its widest a person pulls the edge before the panel takes the whole area. */
export const KIT_PULL_PX = 96;
/** The gap between the work and the panel from 1280 (kit.css, 1.5rem). */
const KIT_GAP_PX = 24;
/** How far one arrow key moves the panel's edge, in CSS pixels. */
export const KIT_PANEL_STEP_PX = 16;

/**
 * A width held to the panel's limits on a window `windowPx` wide, in a page `pagePx` wide (the page's own width as drawn,
 * or 0 when it is not known, which leaves only the window's share), leaving the work at least `workMin`. PURE.
 */
export function clampPanelWidth(px: number, windowPx: number, pagePx = 0, workMin = KIT_WORK_MIN_PX): number {
  const byWindow = Math.round(windowPx * KIT_PANEL_MAX_SHARE);
  const byWork = pagePx > 0 ? Math.floor(pagePx - workMin - KIT_GAP_PX) : Number.POSITIVE_INFINITY;
  const max = Math.max(KIT_PANEL_MIN_PX, Math.min(byWindow, byWork));
  return Math.min(max, Math.max(KIT_PANEL_MIN_PX, Math.round(px)));
}

/** A slot an inner KitPage may fill in the outer one. */
export type KitSlot = "rail" | "save" | "dock";

/**
 * What an outer KitPage gives a KitPage nested inside it: a way to claim a slot, and the slot's element once drawn. The
 * inner page draws its rail, save bar and dock INTO those elements through a portal, so they stay inside the inner
 * page's own React tree and keep every context a place provides around its frame. Null outside a KitPage.
 *
 * THE PLACE'S OWN SLOT WINS (the Ceiba's lost trail, 29 Nov 2026). The shell loads a place's exported Rail lazily and,
 * where the place exports none, as a part that draws nothing, so "the shell passed a rail" cannot tell whether a rail
 * will show. A rail the place's own frame draws is always real, so it is drawn and the shell's is set aside.
 */
export interface KitPageContextValue {
  claim: (slot: KitSlot, on: boolean) => void;
  slots: Readonly<Record<KitSlot, HTMLElement | null>>;
}
export const KitPageContext = createContext<KitPageContextValue | null>(null);

/** The thumb dock's element on a phone, for a press that belongs there (the slip's). Null outside a KitPage. */
const DockContext = createContext<HTMLElement | null>(null);
export const useKitDock = (): HTMLElement | null => useContext(DockContext);

/** Tells the page how many things in the rail wait on a person, so the button it folds behind can say so. */
const RailCountContext = createContext<((n: number) => void) | null>(null);
/** For a rail that holds what waits ("Needs you"): the number shows on its button while it is folded. */
export function useKitRailCount(n: number): void {
  const tell = useContext(RailCountContext);
  useEffect(() => {
    if (!tell) return;
    tell(n);
    return () => tell(0);
  }, [tell, n]);
}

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

/** The height (or width) of an element as drawn, for the stack's offsets and the panel's edge. */
function useHeight(el: HTMLElement | null, side: "height" | "width" = "height"): number {
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setH((side === "width" ? el.offsetWidth : el.offsetHeight) || 0);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [el, side]);
  return h;
}

export function KitPage(props: KitPageProps) {
  const outer = useContext(KitPageContext);
  return outer ? <NestedKitPage outer={outer} rail={props.rail} dock={props.dock} saveBar={props.saveBar}>{props.children}</NestedKitPage> : <OuterKitPage {...props} />;
}

const present = (node: ReactNode): boolean => node !== null && node !== undefined && node !== false;

/** Claim one of the outer page's slots while this inner page has something for it. */
function useClaim(claim: KitPageContextValue["claim"], slot: KitSlot, on: boolean) {
  useLayoutEffect(() => {
    if (!on) return;
    claim(slot, true);
    return () => claim(slot, false);
  }, [claim, slot, on]);
}

/** A KitPage inside a KitPage: its children, and its rail, save bar and dock drawn into the outer's slots. */
function NestedKitPage({ outer, children, rail, dock, saveBar }: { outer: KitPageContextValue; children: ReactNode; rail?: ReactNode; dock?: ReactNode; saveBar?: ReactNode }) {
  const has = { rail: present(rail), save: present(saveBar), dock: present(dock) };
  useClaim(outer.claim, "rail", has.rail);
  useClaim(outer.claim, "save", has.save);
  useClaim(outer.claim, "dock", has.dock);
  const into = (on: boolean, node: ReactNode, el: HTMLElement | null) => (on && el ? createPortal(node, el) : null);
  return (
    <>
      {children}
      {into(has.rail, rail, outer.slots.rail)}
      {into(has.save, saveBar, outer.slots.save)}
      {into(has.dock, dock, outer.slots.dock)}
    </>
  );
}

/** The window's width, followed as it changes. */
function useWindowWidth(): number {
  const read = () => (typeof window === "undefined" ? 1440 : window.innerWidth || 1440);
  const [w, setW] = useState(read);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const on = () => setW(read());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

/**
 * THE PANEL'S INNER EDGE (Rye, 29 Nov 2026: "I should be able to size my agent bar over here by dragging the side").
 * A vertical separator on the panel's left edge, drawn in kit.css. A pointer drags it; with focus, the arrow keys move
 * it a step (left widens, as the edge moves left), Home and End go to the limits, and a double-press or Enter returns
 * the standard width. The width is said aloud as its value. During a drag the page follows the pointer and the width
 * is handed to the caller once, on release. Pulled a good way past its widest, or End pressed again there, the panel
 * takes the whole area (`onPulled`), as its own corner arrows do.
 */
function PanelEdge({ label, width, windowPx, pagePx, workMin, onPulled, onLive, onDone }: { label: string; width: number; windowPx: number; pagePx: number; workMin: number; onPulled?: () => void; onLive: (px: number | null) => void; onDone: (px: number | null) => void }) {
  const { t } = useLingui();
  const drag = useRef<{ x: number; w: number; id: number; last: number; asked: number } | null>(null);
  const clamp = (px: number) => clampPanelWidth(px, windowPx, pagePx, workMin);
  const max = clamp(Number.MAX_SAFE_INTEGER);
  const to = (px: number) => onDone(clamp(px));
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={KIT_PANEL_MIN_PX}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={t({ message: `${width} pixels wide`, context: "shared kit, the side panel's resize handle: its width read aloud" })}
      tabIndex={0}
      data-kit-resize=""
      className="kit-resize"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { x: e.clientX, w: width, id: e.pointerId, last: width, asked: width };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        d.asked = d.w + (d.x - e.clientX);
        d.last = clamp(d.asked);
        onLive(d.last);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        drag.current = null;
        e.currentTarget.releasePointerCapture?.(e.pointerId);
        onLive(null);
        if (onPulled && d.asked > max + KIT_PULL_PX) onPulled();
        else if (d.last !== d.w) onDone(d.last);
      }}
      onPointerCancel={() => {
        drag.current = null;
        onLive(null);
      }}
      onDoubleClick={() => onDone(null)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? KIT_PANEL_STEP_PX * 4 : KIT_PANEL_STEP_PX;
        if (e.key === "ArrowLeft") to(width + step);
        else if (e.key === "ArrowRight") to(width - step);
        else if (e.key === "Home") to(KIT_PANEL_MIN_PX);
        else if (e.key === "End" && width >= max && onPulled) onPulled();
        else if (e.key === "End") to(max);
        else if (e.key === "Enter") onDone(null);
        else return;
        e.preventDefault();
      }}
    />
  );
}

function OuterKitPage({ children, head, rail: ownRail, railName, railOf, panel, panelName, barLabel, barBeside, dock: ownDock, saveBar: ownSaveBar, folded = false, onFoldChange, panelWidth = null, onPanelWidthChange, workMinPx = KIT_WORK_MIN_PX, onPanelPulled, panelFull = false, panelRaised = false, className = "" }: KitPageProps) {
  const { t } = useLingui();
  // How many inner pages hold each slot. A held slot is drawn empty here, and the inner page portals into it.
  const [held, setHeld] = useState<Record<KitSlot, number>>({ rail: 0, save: 0, dock: 0 });
  const claim = useCallback((slot: KitSlot, on: boolean) => setHeld((h) => ({ ...h, [slot]: Math.max(0, h[slot] + (on ? 1 : -1)) })), []);
  const innerRail = held.rail > 0;
  const innerSave = held.save > 0;
  const innerDock = held.dock > 0;
  const hasRail = innerRail || present(ownRail);
  const hasSave = innerSave || present(ownSaveBar);
  const [railEl, setRailEl] = useState<HTMLElement | null>(null);
  const [railOpen, setRailOpen] = useState(false);
  const [railCount, setRailCount] = useState(0);
  const railId = useId();
  const folds = hasRail && !!railName;
  useEffect(() => setRailOpen(false), [railOf]);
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
  // The panel's width: the person's own while they drag, then the kept one, held to the limits of this window.
  const windowPx = useWindowWidth();
  const [panelEl, setPanelEl] = useState<HTMLElement | null>(null);
  const [pageEl, setPageEl] = useState<HTMLElement | null>(null);
  const pagePx = useHeight(pageEl, "width");
  const drawnW = useHeight(panelEl, "width");
  const [liveW, setLiveW] = useState<number | null>(null);
  const full = hasPanel && panelFull && !isFolded;
  const sized = full || isFolded ? null : liveW ?? (panelWidth === null ? null : clampPanelWidth(panelWidth, windowPx, pagePx, workMinPx));
  const canSize = Boolean(onPanelWidthChange) && hasPanel && !isFolded && !full;
  const stack = { "--kit-foot-h": `${footH}px`, "--kit-save-h": `${saveH}px`, ...(sized === null ? {} : { "--kit-panel-w": `${sized}px` }) } as CSSProperties;
  const nested = useMemo<KitPageContextValue>(() => ({ claim, slots: { rail: railEl, save: saveEl, dock: dockEl } }), [claim, railEl, saveEl, dockEl]);

  // The foot's and the save bar's height on the root, for the phone's corner button, which is drawn outside the page and
  // stands above them (kit.css, "below 1280"). Taken back when the page goes.
  useLayoutEffect(() => {
    const root = typeof document === "undefined" ? null : document.documentElement;
    if (!root) return;
    root.style.setProperty("--kit-stack-h", `${footH + saveH}px`);
    return () => {
      root.style.removeProperty("--kit-stack-h");
    };
  }, [footH, saveH]);

  // Raised by the page itself: where the panel stands beside the work there is no sheet to raise.
  useEffect(() => { if (panelRaised && !window.matchMedia?.(WIDE_QUERY).matches) setOpen(true); }, [panelRaised]);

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
    // A press inside the sheet that moves the page (Find's result, a door) lowers it, so the page it opened is seen
    // (live pass 3, 29 Nov 2026). The router's history events: wouter's pushState and replaceState, and Back.
    const onMove = () => setOpen(false);
    const moves = ["popstate", "pushState", "replaceState"] as const;
    for (const m of moves) window.addEventListener(m, onMove);
    return () => {
      window.removeEventListener("keydown", onKey);
      for (const m of moves) window.removeEventListener(m, onMove);
    };
  }, [open]);

  const foldLabel = t({ message: `Fold ${panelName} away`, context: "shared kit, the side panel's fold control" });
  const unfoldLabel = t({ message: `Open ${panelName}`, context: "shared kit, the side panel's fold control" });
  const closeLabel = t({ message: `Close ${panelName}`, context: "shared kit, the side panel's sheet on a phone" });

  const panelBar = (
    <button ref={bar} type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls={sheetId} data-kit-bar="" className="kit-bar">
      <span aria-hidden="true" className="kit-bar-dot" />
      {barLabel}
    </button>
  );

  return (
    <KitPageContext.Provider value={nested}>
    {/* Round everything, the work too: a place that draws its rail from inside its own page (the Tower) keeps its own tree. */}
    <RailCountContext.Provider value={setRailCount}>
    <DockContext.Provider value={dockEl}>
      <div ref={setPageEl} data-kit-page="" data-folded={isFolded ? "" : undefined} data-no-panel={hasPanel ? undefined : ""} data-panel-w={sized === null ? undefined : ""} data-panel-full={full ? "" : undefined} className={`kit-page ${className}`} style={stack}>
        <div data-kit-work="" data-rail={hasRail ? "" : undefined} data-head={present(head) ? "" : undefined} data-rail-folds={folds ? "" : undefined} className="kit-work">
          {present(head) ? <div data-kit-head="" className="kit-head">{head}</div> : null}
          {folds ? (
            <button type="button" data-kit-rail-toggle="" aria-expanded={railOpen} aria-controls={railId} onClick={() => setRailOpen((was) => !was)} className="kit-control kit-rail-toggle">
              {railName}
              {railCount > 0 ? <span className="kit-rail-count">{railCount}</span> : null}
              <Chevron dir="down" />
            </button>
          ) : null}
          {hasRail ? (
            <aside ref={setRailEl} id={railId} data-kit-rail="" data-open={railOpen ? "" : undefined} className="kit-rail">
              {innerRail ? null : ownRail}
            </aside>
          ) : null}
          <div data-kit-reading="" className="kit-reading">
            {children}
            {hasSave ? (
              <div ref={setSaveEl} data-kit-save="" className="kit-save">
                {innerSave ? null : ownSaveBar}
              </div>
            ) : null}
          </div>
        </div>

        {/* The side panel: beside the work from 1280, a sheet from the foot below that. Drawn once, and only when filled. */}
        {hasPanel ? (
        <aside
          ref={setPanelEl}
          id={sheetId}
          aria-label={panelName}
          data-kit-panel=""
          data-open={open ? "" : undefined}
          role={open ? "dialog" : undefined}
          aria-modal={open ? true : undefined}
          // The page's own panel raised on a phone, never a box of words: it keeps the page's look (index.css, "DIALOGUE IS SAND").
          data-scene=""
          className="kit-panel"
        >
          {canSize ? (
            <PanelEdge
              label={t({ message: `Resize ${panelName}`, context: "shared kit, the side panel's resize handle" })}
              width={sized ?? (Math.round(drawnW) || KIT_PANEL_MIN_PX)}
              windowPx={windowPx}
              pagePx={pagePx}
              workMin={workMinPx}
              onPulled={onPanelPulled}
              onLive={setLiveW}
              onDone={(px) => onPanelWidthChange?.(px)}
            />
          ) : null}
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
            {innerDock ? null : ownDock}
          </div>
          {hasPanel ? (barBeside ? <div className="kit-bar-row">{panelBar}{barBeside}</div> : panelBar) : null}
        </div>
      </div>
    </DockContext.Provider>
    </RailCountContext.Provider>
    </KitPageContext.Provider>
  );
}
