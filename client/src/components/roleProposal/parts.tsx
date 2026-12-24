/**
 * The small parts the role proposal steps draw with (role proposals PR C):
 * the classes, the save line, the gold frame a changed field sits in, and the
 * posted words behind it.
 *
 * The steps sit on the profile's night sheet. Colours are tokens, so a
 * heading stays moonlight on the dark ground and a card stays a card.
 * Gold is the card's own `notice` token. Phone first: every control is
 * at least 44px and nothing is wider than the screen.
 */
import type { ReactNode } from "react";
import { textOf } from "./roleWords";

import type { SaveStatus } from "./useAutosave";
import type { WordValue } from "@shared/roleProposals";
import { useProposalWords } from "@/components/roleProposal/proposalWordsMirror";

export const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const INPUT = `min-h-[44px] w-full rounded-lg border border-border bg-card px-3 py-2 text-base text-foreground ${FOCUS}`;
export const PRIMARY = `inline-flex min-h-[44px] max-w-full items-center justify-center gap-1.5 whitespace-normal rounded-lg bg-dash-gold px-4 py-1.5 text-center font-semibold text-dash-gold-ink hover:opacity-90 disabled:opacity-50 ${FOCUS}`;
export const SECONDARY = `inline-flex min-h-[44px] max-w-full items-center justify-center gap-1.5 whitespace-normal rounded-lg border border-border bg-card px-4 py-1.5 text-center font-medium text-foreground hover:bg-muted disabled:opacity-50 ${FOCUS}`;
export const QUIET = `inline-flex min-h-[44px] max-w-full items-center gap-1.5 whitespace-normal rounded-lg px-3 text-sm font-medium text-dash-gold-lit hover:bg-muted ${FOCUS}`;
export const PANEL = "rounded-xl border border-border bg-card p-4 text-foreground";
export const H2 = "font-display text-xl text-foreground";
export const LEDE = "text-sm leading-relaxed text-muted-foreground";

/**
 * A gold button that says what it is doing while it does it. Both labels stand in the same place, the one not meant
 * hidden from the eye and the ear, so the button keeps its width. Under way it refuses a second press but stays in the
 * tab order, so the focus is still on it when an answer comes.
 */
export function PressButton({
  busy,
  underWay,
  icon,
  onPress,
  children,
  ...rest
}: {
  busy: boolean;
  underWay: string;
  icon?: ReactNode;
  onPress: () => void;
  children: string;
} & Record<`data-${string}`, string>) {
  const label = (text: string, meant: boolean) => (
    <span className={`col-start-1 row-start-1${meant ? "" : " invisible"}`} aria-hidden={meant ? undefined : true}>
      {text}
    </span>
  );
  return (
    <button type="button" {...rest} aria-disabled={busy || undefined} onClick={() => !busy && onPress()} className={PRIMARY}>
      {icon}
      <span className="grid">
        {label(children, !busy)}
        {label(underWay, busy)}
      </span>
    </button>
  );
}

/** Where the save stands, for a screen reader. Always on the page, outside the bar, so a change in it is heard. */
export function SaveSaid({ status, error }: { status: SaveStatus; error: string | null }) {
  const RW = useProposalWords();
  const said = status === "saving" ? RW.saving : status === "saved" ? RW.savedReturn : status === "failed" ? [RW.notSaved, error].filter(Boolean).join(". ") : "";
  return (
    <p role="status" data-save-status={status} className="sr-only">
      {said}
    </p>
  );
}

/** The same in the bar, for the eye. Nothing at all until there is something to say. */
export function SaveLine({ status, error, onRetry }: { status: SaveStatus; error: string | null; onRetry: () => void }) {
  const RW = useProposalWords();
  if (status === "idle") return null;
  if (status === "failed") {
    return (
      <div className="flex flex-wrap items-center gap-x-3 text-sm" data-save-line="failed">
        <span aria-hidden="true" className="font-semibold text-coral">
          {RW.notSaved}
        </span>
        {error && (
          <span aria-hidden="true" className="text-muted-foreground">
            {error}
          </span>
        )}
        <button type="button" onClick={onRetry} className={QUIET}>
          {RW.tryAgain}
        </button>
      </div>
    );
  }
  return (
    <p aria-hidden="true" className="text-sm text-muted-foreground" data-save-line={status}>
      {status === "saving" ? RW.saving : RW.savedReturn}
    </p>
  );
}

/**
 * One field's frame. Changed from the posted role, it is gold and says so,
 * with the posted words a tap away; on a new role it says "New".
 */
export function FieldFrame({
  changed,
  isNew,
  posted,
  field,
  children,
}: {
  changed: boolean;
  isNew: boolean;
  posted: WordValue | undefined;
  field: string;
  children: ReactNode;
}) {
  const RW = useProposalWords();
  // A new role has nothing posted, so every field of it reads "New".
  const gold = isNew || changed;
  return (
    <div
      data-field={field}
      data-changed={gold ? "true" : "false"}
      className={`min-w-0 rounded-xl border p-3 ${gold ? "border-notice border-l-4 bg-notice/10" : "border-border bg-card"}`}
    >
      {children}
      {gold && (
        <div className="mt-2 grid gap-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-notice" data-changed-label="">
            {isNew ? RW.isNew : RW.changed}
          </p>
          {!isNew && (
            <details className="text-sm">
              <summary className={`inline-flex min-h-[44px] cursor-pointer items-center font-medium text-foreground ${FOCUS}`}>{RW.seePosted}</summary>
              <div className="mt-1 rounded-lg border border-border bg-muted p-3" data-posted-words="">
                <p className="text-xs font-semibold text-muted-foreground">{RW.posted}</p>
                {textOf(posted) ? (
                  <p className="mt-1 whitespace-pre-line break-words text-foreground">{textOf(posted)}</p>
                ) : (
                  <p className="mt-1 text-muted-foreground">{RW.nothingPosted}</p>
                )}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
