/**
 * ONE CARD'S TAG, VOTES AND COMMENTS (Rye, 29 Nov 2026: "Anyone who can see those cards can give an up or down vote on
 * it to help prioritize how we go through them. This is simply a sorting mechanism where cards are ranked by vote. and
 * I should be able to add a comment directly on the card there to add a comment box (where again, all comment boxes
 * should have the ability to voice dictate). And these cards can have a tag saying what part of the process they're
 * in"). The contract is shared/gateCards.ts; the routes are server/routes/gateCards.ts.
 *
 *   - THE TAG names the card's step, in the words the path itself uses (`useTrackStageWords`, from `TRACK`).
 *   - THE VOTE is the reader's own: up, down, or pressed again to take it back. It sorts the ranked view and does
 *     nothing else. The totals are drawn only when the server served them (the onboarding team, Rye's ruling of 30 Nov
 *     2026); everyone else sees the order alone.
 *   - THE COMMENTS are people's notes, never sent to the applicant, each with the step it was written at (CardComments.tsx).
 *   - A VOTE IS FOR ONE ROLE APPLICATION (the lead, 8 Dec 2026): in a role's section the vote is for that role; a card
 *     shown once for several roles (the kanban) has one vote row per role, each named; a card naming no role votes for
 *     the card (role '').
 */
import "./gate.css";
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import { votesForRole, type CardVotes as Served } from "@shared/gateCards";
import CardComments from "./CardComments";
import type { VoteRole } from "./boardModel";

const base = (ref: string) => `/api/admin/gate-cards/${encodeURIComponent(ref)}`;

async function send(path: string, method: "POST" | "DELETE", body?: unknown): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await gameFetch(path, { method, cache: "no-store", ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, data: null };
  }
}

const THE_CARD: readonly VoteRole[] = [{ id: "", name: "" }];

export default function CardVotes({ cardRef, first, tag, served, totals, onVoted, roles = THE_CARD }: { cardRef: string; first: string; tag: string; served: Served | undefined; totals: boolean; onVoted: () => void; /** The role applications this card's votes are for, one row each. Left out: the card itself. */ roles?: readonly VoteRole[] }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const named = roles.length > 1;

  const vote = async (role: VoteRole, want: "up" | "down") => {
    setBusy(true);
    setSaid("");
    // Pressing your own vote again takes it back.
    const mine = votesForRole(served, role.id)?.mine ?? "none";
    const out = await send(`${base(cardRef)}/vote`, "POST", { vote: mine === want ? "none" : want, role: role.id });
    setBusy(false);
    if (!out.ok) setSaid(String(out.data?.message ?? t({ message: "Your vote did not save. Try again.", context: "admin gate card, a vote that did not save" })));
    onVoted();
  };

  return (
    <div className="gate-card-votes" data-gate-card-votes={cardRef}>
      <p className="gate-tag" data-gate-tag="">{tag}</p>
      {roles.map((role) => {
        const v = votesForRole(served, role.id);
        const mine = v?.mine ?? "none";
        const up = v?.up ?? 0;
        const down = v?.down ?? 0;
        const roleName = role.name;
        return (
          <div
            key={role.id}
            className="gate-vote-row"
            role="group"
            data-gate-vote-role={role.id}
            aria-label={named ? t({ message: `Your vote on ${first} for ${roleName}`, context: "admin gate card, the vote buttons' group for one role of several" }) : t({ message: `Your vote on ${first}'s card`, context: "admin gate card, the vote buttons' group" })}
          >
            {named ? <span className="gate-card-line gate-vote-for" data-gate-vote-for="">{roleName}</span> : null}
            <button type="button" className="gate-vote" aria-pressed={mine === "up"} disabled={busy} onClick={() => void vote(role, "up")} data-gate-vote="up">
              <span aria-hidden="true">▲</span> <Trans context="admin gate card, vote up: look at this card sooner">Up</Trans>
            </button>
            <button type="button" className="gate-vote" aria-pressed={mine === "down"} disabled={busy} onClick={() => void vote(role, "down")} data-gate-vote="down">
              <span aria-hidden="true">▼</span> <Trans context="admin gate card, vote down: look at this card later">Down</Trans>
            </button>
            {totals && v && (up || down) ? (
              <span className="gate-card-line" data-gate-vote-totals="">{t({ message: `${up} up, ${down} down`, context: "admin gate card, the votes on a card, shown to the onboarding team" })}</span>
            ) : null}
          </div>
        );
      })}
      <CardComments cardRef={cardRef} first={first} count={served?.comments ?? 0} onChanged={onVoted} />
      <p className="gate-live" role="status" aria-live="polite">{said}</p>
    </div>
  );
}
