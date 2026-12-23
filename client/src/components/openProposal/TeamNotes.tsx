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
 * page, and a folded card says that they are there.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import type { GateComment } from "@shared/gateCards";
import { useDayOf } from "@/components/openProposal/dayWords";
import { WholeCallView, WholeCallWriter, useHeldWords, useNotSaved, useTalk, type WholeCallClasses, type SaveAnswer } from "@/components/openProposal/WholeCall";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";

const base = (ref: string) => `/api/admin/gate-cards/${encodeURIComponent(ref)}`;

async function send(path: string, method: "POST" | "DELETE", body?: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const res = await gameFetch(path, { method, cache: "no-store", ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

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
  /** The long comment's own parts (WholeCall.tsx), where they differ from the member look below. */
  long?: Partial<WholeCallClasses>;
}

/** The long comment's parts in the member look, for whatever a host does not name. */
const LONG = {
  stack: "grid grid-cols-[minmax(0,1fr)] gap-2",
  over: "border-l-4 border-destructive pl-3 font-semibold text-foreground",
  alert: "text-sm text-destructive",
  row: "flex flex-wrap items-center gap-2",
};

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
  const talk = useTalk();
  const dayOf = useDayOf();
  const notSaved = useNotSaved();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [open, setOpen] = useState(quietWhenRefused);
  const [comments, setComments] = useState<GateComment[] | null | "failed" | "refused">(null);
  const draftKey = `gate-comment:${cardRef}`;
  const { held, waiting, setWaiting } = useHeldWords(draftKey);
  const long = useMemo<WholeCallClasses>(() => ({ ...LONG, text: cls.text, line: cls.line, button: cls.button, gold: cls.button, ...cls.long }), [cls]);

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
    const out = await send(`${base(cardRef)}/comments`, "POST", { body: words });
    if (!out.ok) return { ok: false, words: notSaved(out.status, out.data?.error) };
    await loadComments();
    onChanged?.();
    return { ok: true, words: t({ message: "Saved.", context: "admin gate card, a comment was saved" }) };
  };

  const remove = async (id: number) => {
    setBusy(true);
    setSaid("");
    const out = await send(`${base(cardRef)}/comments/${id}`, "DELETE");
    setBusy(false);
    if (!out.ok) setSaid(t({ message: "The comment was not removed. Try again.", context: "admin gate card, removing your own comment did not go through" }));
    await loadComments();
    onChanged?.();
  };

  /** Who wrote it and at which step; a long one says its day and its length too, since only its opening is drawn. */
  const writerOf = (c: GateComment): string => {
    const who = c.stage ? t({ message: `${c.by}, at ${stageWords[c.stage]}`, context: "admin gate card, a comment's writer and the step it was written at" }) : c.by;
    if (!c.rest) return who;
    const length = talk(c.rest.chars);
    return `${who} · ${dayOf(c.at)} · ${t({ message: `about ${length} of talk`, context: "how long a long note or comment is, after its writer and day" })}`;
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
        {open ? (
          <div className={cls.body}>
            {lead}
            {comments === "failed" || comments === "refused" ? (
              <p className={cls.alert} role="alert"><Trans context="admin gate card, the comments did not load">The comments did not load.</Trans></p>
            ) : comments === null ? null : comments.length ? (
              <ul className={cls.list}>
                {comments.map((c) => (
                  <li key={c.id} className={cls.item} data-gate-comment={c.id}>
                    <p className={cls.line}>{writerOf(c)}</p>
                    <WholeCallView body={c.body} rest={c.rest} name={writerOf(c)} cls={long} />
                    {c.mine ? <Remove busy={busy} onRemove={() => void remove(c.id)} cls={long} /> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <WholeCallWriter
              held={held}
              draftKey={draftKey}
              label={<Trans context="admin gate card, the comment box's label: people's notes, never sent to the applicant">A note for the people who see this card. {first} never sees it.</Trans>}
              labelClass={cls.line}
              fieldClass={cls.field}
              boxMark={{ "data-gate-comment-box": "" }}
              saveMark={{ "data-gate-comment-add": "" }}
              saveLabel={t({ message: "Add comment", context: "admin gate card, save the comment" })}
              onSave={add}
              wayOut={t({ message: "Put the rest in a second comment.", context: "admin gate card, what to do with a comment past the limit" })}
              onWaiting={setWaiting}
              busy={busy}
              cls={long}
            />
          </div>
        ) : null}
      </details>
      {said ? <p className={cls.live} role="status" aria-live="polite">{said}</p> : null}
    </>
  );
}

/** Your own comment comes off for good, so it is asked once, as a conversation's note is: one may hold a whole call. */
function Remove({ busy, onRemove, cls }: { busy: boolean; onRemove: () => void; cls: WholeCallClasses }) {
  const { t } = useLingui();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <div className={cls.row}>
        <button type="button" className={cls.button} disabled={busy} onClick={() => setAsking(true)} data-gate-comment-remove="">
          <Trans context="admin gate card, remove your own comment">Remove</Trans>
        </button>
      </div>
    );
  }
  return (
    <div className={cls.row} role="group" data-gate-comment-ask="">
      <span className={cls.line}>{t({ message: "Remove this comment for good?", context: "admin gate card, asked before your own comment goes" })}</span>
      <button type="button" className={cls.button} disabled={busy} onClick={onRemove} data-gate-comment-remove-yes="">
        {t({ message: "Yes, remove it", context: "admin gate card, your own comment goes" })}
      </button>
      <button type="button" className={cls.button} onClick={() => setAsking(false)}>
        {t({ message: "Keep it", context: "admin gate card, your own comment stays" })}
      </button>
    </div>
  );
}
