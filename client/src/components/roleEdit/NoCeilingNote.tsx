/**
 * "NO PAY CEILING SET YET" (the lead, 1 Dec 2026): one line on an open paid role's card, for an ADMIN, with a press
 * that opens the card editor on its "Total compensation up to" field.
 *
 * Whoever draws it decides it from a list only an admin is sent: `noCeiling` on /api/org/founding-team
 * (server/routes/roleEdit.ts) and on the Gate's desk (server/routes/openProposals.ts). Nobody else receives the list,
 * so nobody else can draw the line. The editor is the same separate chunk "Edit this role" loads, fetched on the press.
 */
import { lazy, Suspense, useState } from "react";
import { Trans } from "@lingui/react/macro";

const RoleEditor = lazy(() => import("./RoleEditor"));

export default function NoCeilingNote({ roleId, onSaved, className = "" }: { roleId: string; onSaved?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className={`flex flex-wrap items-center gap-x-2 text-sm text-card-foreground ${className}`.trim()} data-no-ceiling={roleId}>
        <span className="font-semibold text-notice">
          <Trans context="role card, admin only: this paid role's card has no pay ceiling">No pay ceiling set yet</Trans>
        </span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center font-medium text-notice underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          data-set-ceiling={roleId}
        >
          <Trans context="role card, admin only: opens the card editor on the pay ceiling field">Set it in the card editor: Total compensation up to</Trans>
        </button>
      </p>
      {open && (
        <Suspense fallback={null}>
          <RoleEditor roleId={roleId} focusCeiling onClose={() => setOpen(false)} onSaved={onSaved} />
        </Suspense>
      )}
    </>
  );
}
