/**
 * WHERE A SUBMITTED PROPOSAL STANDS (role proposals PR C), from part B's
 * consent state, in plain words: waiting on the circle with the window's last
 * day, an objection taken to the circle's next meeting, consented by the
 * circle and waiting for a holder of the power to record it, or adopted with
 * the decision record (which names a role, never a person). The server's own
 * sentence for the state is drawn under its heading, and the reasons for an
 * objection are listed as sent: they name nobody. Under it, the tally (PR D):
 * how many holders were asked, consented and objected, with their roles'
 * titles, never their names.
 *
 * THE MOMENT AFTER THE LAST PRESS (23 Dec 2026). This takes the place of the
 * steps, and it was drawn at the top of a page that stayed where it was: on a
 * phone it stood more than a screen above what the person saw, and the focus
 * fell to the page, so nobody saw or heard that it had worked. So when they
 * have just sent it, a heading says what happened and who reads it next, in
 * words that stand alone; it comes into view and takes the focus.
 */
import { useEffect, useRef } from "react";
import { i18n } from "@lingui/core";
import { Link } from "wouter";
import { civilDayWords } from "@shared/seasonPlans";
import type { ProposalOut } from "./proposalApi";
import { ConsentTally } from "./CircleConsent";
import { stateLine, useConsentHeadings, useConsentWords } from "./consentWords";
import { LEDE, PANEL, QUIET, SECONDARY } from "./parts";
import { NEXT_SEASON_HREF } from "@shared/roleProposals";
import { useProposalWords, type ProposalWords } from "@/components/roleProposal/proposalWordsMirror";

/** What the heading says right after it is sent, and what they will hear. Only what this village's round really does. */
function sentWords(consent: ProposalOut["consent"], RW: ProposalWords): { heading: string; hear: string | null } {
  if (!consent) return { heading: RW.sentPlain, hear: null };
  if (consent.state === "no-other-holders") return { heading: RW.sentPower, hear: RW.hearPower };
  // Under a village's minimum of yeses the round has no last day to name.
  return { heading: consent.closesOn ? RW.sentCircle(civilDayWords(consent.closesOn, i18n.locale)) : RW.sentCircleNoDay, hear: RW.hearCircle };
}

/**
 * `justSent`: they pressed "Yes, submit it" a moment ago, so the eye and the focus come here.
 * `others`: the roles they hold that are on no proposal yet. One proposal is about one agreement, so this is the way to the next.
 */
export default function ProposalState({ proposal, justSent = false, others = [] }: { proposal: ProposalOut; justSent?: boolean; others?: readonly string[] }) {
  const sentHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!justSent) return;
    sentHeading.current?.focus({ preventScroll: true });
    // At once, never a glide: the page has already changed under them.
    sentHeading.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
  }, [justSent]);
  const RW = useProposalWords();
  const H = useConsentHeadings();
  const { words: CW } = useConsentWords();
  const consent = proposal.consent;
  const adopted = !!proposal.decided;
  const heading = adopted ? H.adopted : consent ? H.states[consent.state] : null;
  const sent = justSent ? sentWords(consent, RW) : null;
  return (
    <>
    {sent && (
      <div className="grid gap-1" data-just-sent="">
        <h1 ref={sentHeading} tabIndex={-1} className="scroll-mt-44 font-display text-3xl font-bold text-foreground outline-none">
          {sent.heading}
        </h1>
        {sent.hear && <p className={LEDE}>{sent.hear}</p>}
      </div>
    )}
    <section aria-labelledby="rp-state" className={`${PANEL} grid gap-2`} data-proposal-state={adopted ? "adopted" : consent?.state ?? "submitted"}>
      <h2 id="rp-state" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {RW.stateHeading}
      </h2>
      {heading && <p className="font-display text-2xl font-bold text-foreground">{heading}</p>}
      {adopted ? (
        <p className="text-foreground">{proposal.decided}</p>
      ) : consent ? (
        <>
          {/* The heading has just said it, with the same day. */}
          {!sent && <p className="text-foreground">{stateLine(consent.state, consent.closesOn, CW, consent.needs)}</p>}
          {/* Who was asked, who consented, who objected: counts and role titles, never a name (PR D). */}
          <ConsentTally consent={consent} />
          {consent.objections.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {consent.objections.map((o, i) => (
                <li key={i} className="break-words">
                  {o}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
      {proposal.submittedOn && <p className={LEDE}>{RW.submittedOn(civilDayWords(proposal.submittedOn, i18n.locale))}</p>}
      {proposal.application && (
        <Link href={proposal.application.href} className={`${QUIET} -ml-3 w-fit`}>
          {RW.seeApplication}
        </Link>
      )}
      {/* The share link outlives the draft: the owner can still open what readers see. */}
      {proposal.share?.on && proposal.share.token && (
        <Link href={`/role-proposals/shared/${encodeURIComponent(proposal.share.token)}`} className={`${QUIET} -ml-3 w-fit`}>
          {RW.openShared}
        </Link>
      )}
    </section>
    {others.length > 0 && (
      <section className={`${PANEL} grid gap-2`} data-others="">
        <p className="text-foreground">{RW.alsoHeld(others.join(", "))}</p>
        <Link href={NEXT_SEASON_HREF} className={`${SECONDARY} w-fit`}>
          {RW.startNext}
        </Link>
      </section>
    )}
    </>
  );
}
