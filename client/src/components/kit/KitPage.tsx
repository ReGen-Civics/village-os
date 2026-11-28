/**
 * THE PAGE SKELETON, the same in every place (PASS-2, 28 Nov 2026: "extend the grounds to be 2/3 the screen and have
 * the Scarlet/agent and explore box be the other 1/3").
 *
 * - 1280 and wider: the work takes two thirds (a narrow rail on its left where the place has one, then the reading
 *   column) and the side panel the other third, the same width in the same spot everywhere. One press folds the panel
 *   to a thin strip; the caller remembers that per person (`folded`, `onFoldChange`).
 * - Narrower: one column. The side panel becomes a sheet rising from a bar at the foot ("Ask Scarlet or find anything"),
 *   and the place's main act sits in a thumb dock above the bar.
 *
 * The side panel is a SLOT: the frame lane fills it (Find anything above Scarlet). It is drawn once, so its
 * conversation and draft are one, whether it stands beside the work or rises as a sheet. Nothing is fetched here.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";

export interface KitPageProps {
  /** The work: the place's own page. */
  children: ReactNode;
  /** A narrow rail on the work's left (Find within the place, ways in, filters), where the place has one. */
  rail?: ReactNode;
  /** The side panel's contents (the frame lane: Find anything, then Scarlet). */
  panel: ReactNode;
  /** The side panel's name, read aloud and on its fold control ("Scarlet and Find anything"). */
  panelName: string;
  /** The words on the bar at a phone's foot ("Ask Scarlet or find anything"). */
  barLabel: string;
  /** The place's main act, in the thumb dock above the bar on a phone. */
  dock?: ReactNode;
  /** The panel folded to a thin strip (1280 and wider). */
  folded?: boolean;
  /** Called when a person folds or opens the panel; the caller keeps it per person. Left out, the panel cannot fold. */
  onFoldChange?: (folded: boolean) => void;
  className?: string;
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

export function KitPage({ children, rail, panel, panelName, barLabel, dock, folded = false, onFoldChange, className = "" }: KitPageProps) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const sheetId = useId();
  const bar = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const canFold = Boolean(onFoldChange);
  const isFolded = canFold && folded;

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
    <div
      data-kit-page=""
      data-folded={isFolded ? "" : undefined}
      className={`grid min-w-0 grid-cols-1 gap-4 max-xl:pb-36 xl:items-start xl:gap-6 ${isFolded ? "xl:grid-cols-[minmax(0,1fr)_3rem]" : "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"} ${className}`}
    >
      <div data-kit-work="" className={`min-w-0 ${rail ? "grid grid-cols-1 gap-4 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-6" : ""}`}>
        {rail ? (
          <aside data-kit-rail="" className="min-w-0">
            {rail}
          </aside>
        ) : null}
        <div data-kit-reading="" className="min-w-0">
          {children}
        </div>
      </div>

      {/* The side panel: beside the work from 1280, a sheet from the foot below that. Drawn once. */}
      <aside
        id={sheetId}
        aria-label={panelName}
        data-kit-panel=""
        data-open={open ? "" : undefined}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        className={`z-50 flex min-h-0 flex-col border border-notice/30 bg-card text-foreground shadow-sm max-xl:fixed max-xl:inset-x-0 max-xl:bottom-0 max-xl:h-[85dvh] max-xl:rounded-t-2xl max-xl:border-b-0 max-xl:p-4 max-xl:motion-safe:transition-transform max-xl:motion-safe:duration-200 xl:sticky xl:top-4 xl:h-[calc(100dvh-2rem)] xl:rounded-2xl ${
          open ? "max-xl:translate-y-0" : "max-xl:invisible max-xl:translate-y-full"
        } ${isFolded ? "xl:items-center xl:p-1" : "xl:p-4"}`}
      >
        <div className="flex shrink-0 items-center justify-end gap-2 max-xl:mb-2">
          <button
            ref={closeRef}
            type="button"
            onClick={() => {
              setOpen(false);
              bar.current?.focus();
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium text-foreground xl:hidden"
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
              className="hidden size-11 items-center justify-center rounded-lg border border-border text-foreground hover:bg-muted xl:inline-flex"
            >
              <Chevron dir={isFolded ? "left" : "right"} />
            </button>
          ) : null}
        </div>
        <div data-kit-panel-body="" className={`flex min-h-0 flex-1 flex-col ${isFolded ? "xl:hidden" : ""}`}>
          {panel}
        </div>
      </aside>

      {/* A phone's foot: the place's main act in the thumb dock, then the bar that raises the panel. */}
      <div data-kit-foot="" className="fixed inset-x-0 bottom-[var(--tabbar-h,0px)] z-40 flex flex-col gap-2 border-t border-notice/30 bg-card px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] xl:hidden">
        {dock ? <div data-kit-dock="" className="flex flex-wrap items-center justify-end gap-2">{dock}</div> : null}
        <button
          ref={bar}
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls={sheetId}
          data-kit-bar=""
          className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-border bg-background px-4 text-left text-base text-muted-foreground"
        >
          <span aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-full bg-notice" />
          {barLabel}
        </button>
      </div>
    </div>
  );
}
