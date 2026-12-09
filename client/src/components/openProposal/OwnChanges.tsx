/**
 * CHANGING YOUR APPLICATION, ON YOUR STATUS PAGE (the lead, 8 Dec 2026: "Can we change it that they can edit
 * EVERYTHING and this is accessible in their profile - and that any edits are noted"). The way into the form on
 * your own answers while it may still change (ruling 7: until it goes to the anchor circle), and your own record of
 * what you changed, read from the same door the form opens on (fireflyPath/applyEdit.ts).
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { BTN_NOTICE, TILE } from "@/components/journey/look";
import ProposalEdits from "@/components/openProposal/ProposalEdits";
import { editDoors, editFetch, editPath, ownAnswersOf, type OwnAnswers } from "@/components/fireflyPath/editDoors";

/** `door`: false when the page already draws "Change your application" as a step's button, so it shows once. */
export default function OwnChanges({ applicationRef, token, open, door = true }: { applicationRef: string; token: string; open: boolean; door?: boolean }) {
  const { t } = useLingui();
  const [own, setOwn] = useState<OwnAnswers | null>(null);
  useEffect(() => {
    let live = true;
    // The emailed link's door with its token; without one, the page was opened signed in.
    editFetch(editDoors(applicationRef, token || null, !token).answers, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setOwn(ownAnswersOf(d)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [applicationRef, token]);
  const mayChange = open && (own ? own.open : true);
  if (!mayChange && !own?.edits.length) return null;
  return (
    <section className="grid gap-4" data-own-changes="">
      {mayChange && door && (
        <div className={`${TILE} grid gap-2`}>
          <p className="text-sm text-foreground">
            {t({ message: "Anything on your application can still change: your answers, files, links and voice note. Each change is noted for the people reviewing it.", context: "applicant's status page: change the application" })}
          </p>
          <a className={`${BTN_NOTICE} justify-self-start`} href={editPath(applicationRef, token || null)} data-own-change-door="">
            {t({ message: "Change your application", context: "applicant's status page: change the application" })}
          </a>
        </div>
      )}
      {own && own.edits.length > 0 && <ProposalEdits edits={own.edits} own />}
    </section>
  );
}
