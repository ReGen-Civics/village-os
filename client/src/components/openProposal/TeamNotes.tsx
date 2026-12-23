/**
 * ONE APPLICATION'S TEAM NOTES: the Gate card's comments, people's notes never sent to the applicant (Rye, 29 Nov 2026),
 * in the house growing text box with its voice button. The routes are server/routes/gateCards.ts. It lives here, beside
 * the deciders' page, because that page is a member route and never imports the Gate; the Gate's card draws it through
 * admin/gate/CardComments.tsx with its own classes, and the page with the member look's (`cls`).
 *
 * 4b (the lead's upgrade of 30 Nov 2026): each note says the step it was written at ("at Our review"), read by the
 * server from the stamps already kept, so a note exists at every step, Our review included, even when the role has no
 * conversation to hang one on. The same box sits on the card and on the one-proposal page, for the same readers: on the
 * page, a reader the cards refuse sees nothing at all (`quietWhenRefused`).
 *
 * A COMMENT HOLDS A WHOLE CALL (the lead, 23 Dec 2026). The box, its limit and how a long comment is read back are
 * WholeCall.tsx. What is written and not saved stays in this tab for each card, the same words on the card and on the
 * page, and a folded card says that they are there. Once drawn, the box stays drawn inside the fold, with its words.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import type { GateComment } from "@shared/gateCards";
import { useDayWords } from "@/components/openProposal/dayWords";
import { AskOnce, LOOK, WholeCallView, WholeCallWriter, useHowLong, useNotSaved, useWaiting, type SaveAnswer, type WholeCallLook } from "@/components/openProposal/WholeCall";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";

const base = (ref: string) => `/api/admin/gate-cards/${encodeURIComponent(ref)}`;

/** The class each part wears: the Gate's own (gate.css) on the card, the member look's on the page. */
export interface TeamNotesClasses {
  details: string;
  summary: string;
  body: string;
  list: string;
  item: string;
  line: string;
  text: string;
  field: string;
  button: string;
  alert: string;
  live: string;
  /** The box's and a long comment's own parts (WholeCall.tsx), where they are not the member look. */
  stack?: string;
  over?: string;
  row?: string;
}

export interface TeamNotesProps {
  cardRef: string;
  /** The applicant's first name, for "{first} never sees it". */
  first: string;
  /** How many there are, when the caller already knows (the card); absent on the page, which reads them at once. */
  count?: number;
  onChanged?: () => void;
  /** The one-proposal page: opened from the start, and nothing drawn for a reader the cards refuse. */
  quietWhenRefused?: boolean;
  /** Drawn above the box, only when the box itself is: the page's heading, which a refused reader never sees. */
  title?: ReactNode;
  /** Drawn first inside the opened box, above the comments: the factual note (FactualNote.tsx), where it is on. */
  lead?: ReactNode;
  cls: TeamNotesClasses;
}

export default function TeamNotes({ cardRef, first, count, onChanged, quietWhenRefused = false, title, lead, cls }: TeamNotesProps) {
  const { t } = useLingui();
  const stageWords = useTrackStageWords();
  const howLong = useHowLong();
  const day = useDayWords();
  const notSaved = useNotSaved();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [open, setOpen] = useState(quietWhenRefused);
  const [comments, setComments] = useState<GateComment[] | null | "failed" | "refused">(null);
  const place = `gate-comment:${cardRef}`;
  const { box, waiting } = useWaiting(place, open);
  const look: WholeCallLook = { ...LOOK, box: "", label: cls.line, ...cls, alert: cls.over ?? LOOK.alert };

  const loadComments = useCallback(async () => {
    try {
      const res = await gameFetch(`${base(cardRef)}/comments`, { method: "GET", cache: "no-store" });
      if (res.status === 401 || res.status === 403 || res.status === 404) return setComments("refused");
      const body = res.ok ? await res.json() : null;
      setComments(Array.isArray(body?.comments) ? (body.comments as GateComment[]) : "failed");
    } catch {
      setComments("failed");
    }
  }, [cardRef]);

  useEffect(() => {
    if (quietWhenRefused) void loadComments();
  }, [quietWhenRefused, loadComments]);

  const add = async (words: string): Promise<SaveAnswer> => {
    const res = await gameFetch(`${base(cardRef)}/comments`, { method: "POST", cache: "no-store", body: JSON.stringify({ body: words }) }).catch(() => null);
    if (!res?.ok) return notSaved(res);
    await loadComments();
    onChanged?.();
    return { ok: true, words: t({ message: "Saved.", context: "admin gate card, a comment was saved" }) };
  };

  const remove = async (id: number) => {
    setBusy(true);
    setSaid("");
    const res = await gameFetch(`${base(cardRef)}/comments/${id}`, { method: "DELETE", cache: "no-store" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) setSaid(t({ message: "The comment was not removed. Try again.", context: "admin gate card, removing your own comment did not go through" }));
    await loadComments();
    onChanged?.();
  };

  /** Who wrote it and at which step; a long one says its day and its length too, since only its opening is drawn. */
  const writerOf = (c: GateComment): string => {
    const who = c.stage ? t({ message: `${c.by}, at ${stageWords[c.stage]}`, context: "admin gate card, a comment's writer and the step it was written at" }) : c.by;
    return c.rest ? `${who} · ${day(c.at, true)}${howLong(c.rest)}` : who;
  };

  if (quietWhenRefused && (comments === null || comments === "refused")) return null;
  const n = count ?? (Array.isArray(comments) ? comments.length : 0);
  const summary = n ? t({ message: `Comments (${n})`, context: "admin gate card, open the card's comments, with how many there are" }) : t({ message: "Comment", context: "admin gate card, open the card's comment box" });
  return (
    <>
      {title}
      <details
        className={cls.details}
        open={quietWhenRefused || undefined}
        data-gate-comments={cardRef}
        onToggle={(e) => {
          const isOpen = (e.currentTarget as HTMLDetailsElement).open;
          setOpen(isOpen);
          if (isOpen && comments === null) void loadComments();
        }}
      >
        <summary className={cls.summary} data-gate-comments-open="">
          {waiting && !open ? t({ message: `${summary} · your draft`, context: "admin gate card, folded: Comment, or Comments (2), and the reader's own words wait there, not saved" }) : summary}
        </summary>
        {open || box.current ? (
          <div className={cls.body}>
            {lead}
            {comments === "failed" || comments === "refused" ? (
              <p className={cls.alert} role="alert"><Trans context="admin gate card, the comments did not load">The comments did not load.</Trans></p>
            ) : comments === null ? null : comments.length ? (
              <ul className={cls.list}>
                {comments.map((c) => (
                  <li key={c.id} className={cls.item} data-gate-comment={c.id}>
                    <p className={cls.line}>{writerOf(c)}</p>
                    <WholeCallView body={c.body} rest={c.rest} name={writerOf(c)} cls={look} />
                    {c.mine ? <AskOnce label={<Trans context="admin gate card, remove your own comment">Remove</Trans>} busy={busy} onYes={() => void remove(c.id)} cls={look} /> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <WholeCallWriter
              place={place}
              box={box}
              label={<Trans context="admin gate card, the comment box's label: people's notes, never sent to the applicant">A note for the people who see this card. {first} never sees it.</Trans>}
              boxMark={{ "data-gate-comment-box": "" }}
              saveMark={{ "data-gate-comment-add": "" }}
              saveLabel={t({ message: "Add comment", context: "admin gate card, save the comment" })}
              onSave={add}
              wayOut={t({ message: "Put the rest in a second comment.", context: "admin gate card, what to do with a comment past the limit" })}
              cls={look}
            />
          </div>
        ) : null}
      </details>
      {said ? <p className={cls.live} role="status" aria-live="polite">{said}</p> : null}
    </>
  );
}
