/**
 * ONE CARD'S TAG, VOTES AND COMMENTS (Rye, 29 Nov 2026: "Anyone who can see those cards can give an up or down vote on
 * it to help prioritize how we go through them. This is simply a sorting mechanism where cards are ranked by vote. and
 * I should be able to add a comment directly on the card there to add a comment box (where again, all comment boxes
 * should have the ability to voice dictate). And these cards can have a tag saying what part of the process they're
 * in"). The contract is shared/gateCards.ts; the routes are server/routes/gateCards.ts.
 *
 *   - THE TAG names the card's step, in the words the path itself uses (`useTrackStageWords`, from `TRACK`).
 *   - THE VOTE is the reader's own: up, down, or pressed again to take it back. It sorts the ranked view and does
 *     nothing else. The totals are drawn only when the server served them (the onboarding team, while Rye's question
 *     is open); everyone else sees the order alone.
 *   - THE COMMENTS are people's notes, in the house growing text box with its voice button, never sent to the applicant.
 */
import "./gate.css";
import { useCallback, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import GrowingTextField from "@/components/form/GrowingTextField";
import { gameFetch } from "@/lib/gameApi";
import { COMMENT_MAX, type CardVotes as Served, type GateComment, type VoteChoice } from "@shared/gateCards";

const base = (ref: string) => `/api/admin/gate-cards/${encodeURIComponent(ref)}`;

async function send(path: string, method: "POST" | "DELETE", body?: unknown): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await gameFetch(path, { method, cache: "no-store", ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, data: null };
  }
}

export default function CardVotes({ cardRef, first, tag, served, totals, onVoted }: { cardRef: string; first: string; tag: string; served: Served | undefined; totals: boolean; onVoted: () => void }) {
  const { t } = useLingui();
  const mine: VoteChoice = served?.mine ?? "none";
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<GateComment[] | null | "failed">(null);
  const [draft, setDraft] = useState("");

  const vote = async (want: "up" | "down") => {
    setBusy(true);
    setSaid("");
    // Pressing your own vote again takes it back.
    const out = await send(`${base(cardRef)}/vote`, "POST", { vote: mine === want ? "none" : want });
    setBusy(false);
    if (!out.ok) setSaid(String(out.data?.message ?? t({ message: "Your vote did not save. Try again.", context: "admin gate card, a vote that did not save" })));
    onVoted();
  };

  const loadComments = useCallback(async () => {
    try {
      const res = await gameFetch(`${base(cardRef)}/comments`, { method: "GET", cache: "no-store" });
      const body = res.ok ? await res.json() : null;
      setComments(Array.isArray(body?.comments) ? (body.comments as GateComment[]) : "failed");
    } catch {
      setComments("failed");
    }
  }, [cardRef]);

  const add = async () => {
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    const out = await send(`${base(cardRef)}/comments`, "POST", { body });
    setBusy(false);
    if (!out.ok) {
      setSaid(String(out.data?.message ?? t({ message: "Your comment did not save. Try again.", context: "admin gate card, a comment that did not save" })));
      return;
    }
    setDraft("");
    setSaid("");
    await loadComments();
    onVoted();
  };

  const remove = async (id: number) => {
    setBusy(true);
    await send(`${base(cardRef)}/comments/${id}`, "DELETE");
    setBusy(false);
    await loadComments();
    onVoted();
  };

  const up = served?.up ?? 0;
  const down = served?.down ?? 0;
  const n = served?.comments ?? 0;
  return (
    <div className="gate-card-votes" data-gate-card-votes={cardRef}>
      <p className="gate-tag" data-gate-tag="">{tag}</p>
      <div className="gate-vote-row" role="group" aria-label={t({ message: `Your vote on ${first}'s card`, context: "admin gate card, the vote buttons' group" })}>
        <button type="button" className="gate-vote" aria-pressed={mine === "up"} disabled={busy} onClick={() => void vote("up")} data-gate-vote="up">
          <span aria-hidden="true">▲</span> <Trans context="admin gate card, vote up: look at this card sooner">Up</Trans>
        </button>
        <button type="button" className="gate-vote" aria-pressed={mine === "down"} disabled={busy} onClick={() => void vote("down")} data-gate-vote="down">
          <span aria-hidden="true">▼</span> <Trans context="admin gate card, vote down: look at this card later">Down</Trans>
        </button>
        {totals && served && (up || down) ? (
          <span className="gate-card-line" data-gate-vote-totals="">{t({ message: `${up} up, ${down} down`, context: "admin gate card, the votes on a card, shown to the onboarding team" })}</span>
        ) : null}
      </div>
      <details
        className="gate-comments"
        onToggle={(e) => {
          const isOpen = (e.currentTarget as HTMLDetailsElement).open;
          setOpen(isOpen);
          if (isOpen && comments === null) void loadComments();
        }}
      >
        <summary className="gate-open" data-gate-comments-open="">
          {n ? t({ message: `Comments (${n})`, context: "admin gate card, open the card's comments, with how many there are" }) : t({ message: "Comment", context: "admin gate card, open the card's comment box" })}
        </summary>
        {open ? (
          <div className="gate-comments-body">
            {comments === "failed" ? (
              <p className="gate-note" role="alert"><Trans context="admin gate card, the comments did not load">The comments did not load.</Trans></p>
            ) : comments === null ? null : comments.length ? (
              <ul className="gate-comment-list">
                {comments.map((c) => (
                  <li key={c.id} className="gate-comment" data-gate-comment={c.id}>
                    <p className="gate-card-line">{c.by}</p>
                    <p className="gate-comment-body">{c.body}</p>
                    {c.mine ? (
                      <button type="button" className="gate-retry" disabled={busy} onClick={() => void remove(c.id)} data-gate-comment-remove="">
                        <Trans context="admin gate card, remove your own comment">Remove</Trans>
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <label className="gate-comment-field">
              <span className="gate-card-line"><Trans context="admin gate card, the comment box's label: people's notes, never sent to the applicant">A note for the people who see this card. {first} never sees it.</Trans></span>
              <GrowingTextField value={draft} maxLength={COMMENT_MAX} onChange={(e) => setDraft(e.target.value)} data-gate-comment-box="" />
            </label>
            <button type="button" className="gate-retry" disabled={busy || !draft.trim()} onClick={() => void add()} data-gate-comment-add="">
              <Trans context="admin gate card, save the comment">Add comment</Trans>
            </button>
          </div>
        ) : null}
      </details>
      <p className="gate-live" role="status" aria-live="polite">{said}</p>
    </div>
  );
}
