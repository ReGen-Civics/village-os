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
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import GrowingTextField from "@/components/form/GrowingTextField";
import { gameFetch } from "@/lib/gameApi";
import { COMMENT_MAX, type GateComment } from "@shared/gateCards";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";

const base = (ref: string) => `/api/admin/gate-cards/${encodeURIComponent(ref)}`;

async function send(path: string, method: "POST" | "DELETE", body?: unknown): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await gameFetch(path, { method, cache: "no-store", ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, data: null };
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
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [open, setOpen] = useState(quietWhenRefused);
  const [comments, setComments] = useState<GateComment[] | null | "failed" | "refused">(null);
  const [draft, setDraft] = useState("");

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
    onChanged?.();
  };

  const remove = async (id: number) => {
    setBusy(true);
    await send(`${base(cardRef)}/comments/${id}`, "DELETE");
    setBusy(false);
    await loadComments();
    onChanged?.();
  };

  if (quietWhenRefused && (comments === null || comments === "refused")) return null;
  const n = count ?? (Array.isArray(comments) ? comments.length : 0);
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
          {n ? t({ message: `Comments (${n})`, context: "admin gate card, open the card's comments, with how many there are" }) : t({ message: "Comment", context: "admin gate card, open the card's comment box" })}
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
                    <p className={cls.line}>
                      {c.stage
                        ? t({ message: `${c.by}, at ${stageWords[c.stage]}`, context: "admin gate card, a comment's writer and the step it was written at" })
                        : c.by}
                    </p>
                    <p className={cls.text}>{c.body}</p>
                    {c.mine ? (
                      <button type="button" className={cls.button} disabled={busy} onClick={() => void remove(c.id)} data-gate-comment-remove="">
                        <Trans context="admin gate card, remove your own comment">Remove</Trans>
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <label className={cls.field}>
              <span className={cls.line}><Trans context="admin gate card, the comment box's label: people's notes, never sent to the applicant">A note for the people who see this card. {first} never sees it.</Trans></span>
              <GrowingTextField value={draft} maxLength={COMMENT_MAX} onChange={(e) => setDraft(e.target.value)} data-gate-comment-box="" />
            </label>
            <button type="button" className={cls.button} disabled={busy || !draft.trim()} onClick={() => void add()} data-gate-comment-add="">
              <Trans context="admin gate card, save the comment">Add comment</Trans>
            </button>
          </div>
        ) : null}
      </details>
      {said ? <p className={cls.live} role="status" aria-live="polite">{said}</p> : null}
    </>
  );
}
