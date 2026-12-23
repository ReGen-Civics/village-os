/**
 * "NO PAY CEILING SET YET" (the lead, 1 Dec 2026): one line on an open paid role's card, for an ADMIN, with a press
 * that opens the card editor on its "Total compensation up to" field.
 *
 * Whoever draws it decides it from a list only an admin is sent: `noCeiling` on /api/org/founding-team
 * (server/routes/roleEdit.ts) and on the Gate's desk (server/routes/openProposals.ts). Nobody else receives the list,
 * so nobody else can draw the line. The editor is the same separate chunk "Edit this role" loads, fetched on the press.
 *
 * "THE LAST DAY TO APPLY HAS PASSED" (22 Dec 2026) stands in the same place and manner, for whoever may edit the card:
 * the ribbon goes when its day does, and nobody was told the role still says it is open. The day is on the public card
 * already, so the reader's own door into the editor (`useEditAccess`, the one "Edit this role" asks) decides who sees
 * it. It only says so: the role stays open and takes proposals until somebody changes it.
 */
import { lazy, Suspense, useState, type ReactNode } from "react";
import { Trans } from "@lingui/react/macro";
import { useEditAccess } from "./useEditAccess";

const RoleEditor = lazy(() => import("./RoleEditor"));

interface NoteProps {
  roleId: string;
  onSaved?: () => void;
  className?: string;
}

/** The line both notes draw: what is so, then the press that opens the editor at its field. */
function EditorNote({ roleId, onSaved, className = "", focus, says, door }: NoteProps & { focus: "ceiling" | "applyBy"; says: ReactNode; door: ReactNode }) {
  const [open, setOpen] = useState(false);
  const mark = focus === "ceiling" ? { line: { "data-no-ceiling": roleId }, press: { "data-set-ceiling": roleId } } : { line: { "data-apply-by-passed": roleId }, press: { "data-set-apply-by": roleId } };
  return (
    <>
      <p className={`flex flex-wrap items-center gap-x-2 text-sm text-card-foreground ${className}`.trim()} {...mark.line}>
        <span className="font-semibold text-notice">{says}</span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center text-left font-medium text-notice underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          {...mark.press}
        >
          {door}
        </button>
      </p>
      {open && (
        <Suspense fallback={null}>
          <RoleEditor roleId={roleId} focusField={focus} onClose={() => setOpen(false)} onSaved={onSaved} />
        </Suspense>
      )}
    </>
  );
}

export default function NoCeilingNote(p: NoteProps) {
  return (
    <EditorNote
      {...p}
      focus="ceiling"
      says={<Trans context="role card, admin only: this paid role's card has no pay ceiling">No pay ceiling set yet</Trans>}
      door={<Trans context="role card, admin only: opens the card editor on the pay ceiling field">Set it in the card editor: Total compensation up to</Trans>}
    />
  );
}

/** `day`: the day that has gone by, in the reader's words (frontWords.ts `applyByPassed`). Nothing without a door into the editor. */
export function ApplyByPassedNote({ day, ...p }: NoteProps & { day: string }) {
  if (!useEditAccess()) return null;
  return (
    <EditorNote
      {...p}
      focus="applyBy"
      says={<Trans context="role card, for the people who may edit it: the role is still open and its last day to apply has gone by">The last day to apply has passed: {day}</Trans>}
      door={<Trans context="role card, for the people who may edit it: opens the card editor on the last day to apply">Change it in the card editor: Apply by</Trans>}
    />
  );
}
