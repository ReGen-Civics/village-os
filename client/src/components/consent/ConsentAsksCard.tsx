/**
 * THE PROFILE'S DOOR TO CONSENT BETWEEN MEETINGS (the lead, 30 Nov 2026: "a
 * place in the profile to have a 'Send for anchor consent'"). The proposals
 * waiting on the member's answer, each a door to its page, and the button that
 * opens the form, named with the circle's own name. The asks are also tasks in
 * the member's own list and notices in the bell; this card is where they meet.
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Trans } from "@lingui/react/macro";
import type { ProposalCard } from "@shared/circleConsent";
import { BTN_SECONDARY, CARD, EYEBROW, H2, HINT } from "@/components/journey/look";
import { ConsentRow } from "./ConsentSection";
import { fetchMine, fetchStart } from "./consentClient";
import { useMemberReads } from "@/lib/memberReads";

export default function ConsentAsksCard() {
  const [asks, setAsks] = useState<ProposalCard[] | null>(null);
  const [circle, setCircle] = useState<string | null>(null);
  const [mayPropose, setMayPropose] = useState(false);

  // The circle's consent asks a member: not asked of an account the village has not admitted (rehearsal finding 14).
  const member = useMemberReads();
  useEffect(() => {
    if (!member) return;
    void fetchMine().then((r) => setAsks(r.ok ? r.data.asks : []));
    void fetchStart().then((r) => {
      if (!r.ok) return;
      setCircle(r.data.circle?.name ?? null);
      setMayPropose(!!r.data.circle && r.data.seats.length > 0 && r.data.askedCount > 0);
    });
  }, [member]);

  // Nothing to answer and nothing this member can send: the card stays out of the way.
  if (asks === null || (asks.length === 0 && !mayPropose)) return null;

  return (
    <section className={`${CARD} space-y-4`} aria-labelledby="consent-card" data-testid="consent-asks-card">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={EYEBROW}>
            <Trans context="profile: the consent card, eyebrow">Between meetings</Trans>
          </p>
          <h2 id="consent-card" className={`${H2} mt-1`}>
            <Trans context="profile: the consent card">Asked for your consent</Trans>
          </h2>
        </div>
        {mayPropose ? (
          <Link href="/governance/consent/new" className={BTN_SECONDARY}>
            {circle ? (
              <Trans context="profile: the consent card, the door to the form, with the circle's name">Send for {circle} consent</Trans>
            ) : (
              <Trans context="profile: the consent card, the door to the form">Send for consent</Trans>
            )}
          </Link>
        ) : null}
      </div>
      {asks.length === 0 ? (
        <p className={HINT}>
          <Trans context="profile: the consent card">Nothing is waiting on your answer.</Trans>
        </p>
      ) : (
        <ul className="space-y-2">{asks.map((c) => <ConsentRow key={c.id} c={c} />)}</ul>
      )}
    </section>
  );
}
