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
 *   - HARD TO MIS-TAP (the lead, 8 Dec 2026: a founder's vote registered the wrong way): each vote row stands on its own
 *     line, Up and Down are large and set apart, a vote given is filled and ticked, and after every press one plain line
 *     says what was recorded with an Undo that puts back exactly the vote from before. Votes stay anonymous: nothing here
 *     names who voted.
 *   - A VOTE IS FOR ONE ROLE APPLICATION (the lead, 8 Dec 2026): in a role's section the vote is for that role; a card
 *     shown once for several roles (the kanban) has one vote row per role, each named; a card naming no role votes for
 *     the card (role '').
 */
import "./gate.css";
import { useState, type ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import { votesForRole, type CardVotes as Served, type VoteChoice } from "@shared/gateCards";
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

export default function CardVotes({ cardRef, first, tag, served, totals, onVoted, roles = THE_CARD, note = null }: { cardRef: string; first: string; tag: string; served: Served | undefined; totals: boolean; onVoted: () => void; /** The role applications this card's votes are for, one row each. Left out: the card itself. */ roles?: readonly VoteRole[]; /** The factual note (CardNote.tsx), drawn first inside the comments where it is on for this reader. */ note?: ReactNode }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  // The last vote this reader gave here, so its line can say what was recorded and Undo can put back the one before.
  const [last, setLast] = useState<{ role: VoteRole; before: VoteChoice; now: VoteChoice } | null>(null);
  const named = roles.length > 1;

  const put = async (role: VoteRole, next: VoteChoice, before: VoteChoice, undoing: boolean) => {
    setBusy(true);
    setSaid("");
    const out = await send(`${base(cardRef)}/vote`, "POST", { vote: next, role: role.id });
    setBusy(false);
    if (!out.ok) {
      setSaid(String(out.data?.message ?? t({ message: "Your vote did not save. Try again.", context: "admin gate card, a vote that did not save" })));
    } else {
      setLast(undoing ? null : { role, before, now: next });
      if (undoing) setSaid(t({ message: "Undone. Your vote is as it was.", context: "admin gate card, said after Undo on a vote" }));
    }
    onVoted();
  };
  const vote = (role: VoteRole, want: "up" | "down") => {
    // Pressing your own vote again takes it back.
    const mine = votesForRole(served, role.id)?.mine ?? "none";
    void put(role, mine === want ? "none" : want, mine, false);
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
            <button type="button" className="gate-vote" aria-pressed={mine === "up"} disabled={busy} onClick={() => vote(role, "up")} data-gate-vote="up">
              <span aria-hidden="true">{mine === "up" ? "✓" : "▲"}</span> <Trans context="admin gate card, vote up: look at this card sooner">Up</Trans>
            </button>
            <button type="button" className="gate-vote" aria-pressed={mine === "down"} disabled={busy} onClick={() => vote(role, "down")} data-gate-vote="down">
              <span aria-hidden="true">{mine === "down" ? "✓" : "▼"}</span> <Trans context="admin gate card, vote down: look at this card later">Down</Trans>
            </button>
            {totals && v && (up || down) ? (
              <span className="gate-card-line" data-gate-vote-totals="">{t({ message: `${up} up, ${down} down`, context: "admin gate card, the votes on a card, shown to the onboarding team" })}</span>
            ) : null}
          </div>
        );
      })}
      {last ? (
        <p className="gate-card-line gate-vote-said" role="status" data-gate-vote-said={last.now}>
          {last.now === "up"
            ? t({ message: "Your vote: Up.", context: "admin gate card, what was recorded after a vote up" })
            : last.now === "down"
              ? t({ message: "Your vote: Down.", context: "admin gate card, what was recorded after a vote down" })
              : t({ message: "Your vote is taken back.", context: "admin gate card, what was recorded after taking a vote back" })}
          {named ? <> ({last.role.name})</> : null}{" "}
          <button type="button" className="gate-open" disabled={busy} onClick={() => void put(last.role, last.before, last.now, true)} data-gate-vote-undo="">
            <Trans context="admin gate card, undo the vote just given">Undo</Trans>
          </button>
        </p>
      ) : null}
      <CardComments cardRef={cardRef} first={first} count={served?.comments ?? 0} onChanged={onVoted} lead={note} />
      <p className="gate-live" role="status" aria-live="polite">{said}</p>
    </div>
  );
}
