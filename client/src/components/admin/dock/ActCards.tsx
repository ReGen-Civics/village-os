/**
 * THE ACTS SHE PREPARED ON APPLICATIONS (Rye, 11 Dec 2026; shared/guideActs.ts). One card each: what will happen, the
 * words that will go (editable), the applicant's language, and the basis of a decision (the person's own ask, or the
 * member's comment it came from, word for word). Approve, Edit and Skip on each, and "Approve all" when there are
 * several, which still presses each card in turn and shows each one's answer.
 *
 * Nothing goes or moves until Approve. The press sends the ticket the server signed and the person's edits, and the
 * server runs it as them through the application page's own route (server/routes/adminHelper.ts).
 *
 * Tokens only, on the garden's night.
 */
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import type { ReadInPart } from "@shared/adminHelper";
import type { GuideActKind, HelperActCard } from "@shared/guideActs";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { approveAct } from "../adminHelperApi";
import { secondaryBtn } from "../helperPieces";
import { primaryBtn } from "./DockCards";

/** Why a decision card was drawn: the person's own ask, or the member's comment it came from, quoted. */
function BasisLine({ basis }: { basis: NonNullable<HelperActCard["basis"]> }) {
  const { t } = useLingui();
  if (basis.kind === "asked") return <p className="mt-1 text-xs text-muted-foreground">{t({ message: "You asked for this.", context: "guide dock, why a decision card was drawn: the person's own words" })}</p>;
  const who = basis.by || t({ message: "a member", context: "guide dock, the writer of a comment whose name is not known" });
  const day = basis.at.slice(0, 10);
  const quote = basis.text;
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      {day
        ? t({ message: `From ${who}'s comment on ${day}: "${quote}"`, context: "guide dock, why a decision card was drawn: a member's comment, quoted" })
        : t({ message: `From ${who}'s comment: "${quote}"`, context: "guide dock, why a decision card was drawn: a member's comment, quoted" })}
    </p>
  );
}

/**
 * What she had only part of (a whole call can be one note, and twelve applications can carry several): whose, and how
 * much of it. The server counts it (server/lib/guideComments.ts), so it is said whatever her answer remembered to say.
 */
export function InPartLine({ list }: { list: readonly ReadInPart[] }) {
  const { t } = useLingui();
  const each = list.map(({ by, name, read, of }) => t({ message: `${by} on ${name}, about ${read} of ${of} minutes`, context: "guide dock, one long note read in part: who wrote it, on whose application, and how much of it she read" })).join("; ");
  return (
    <p className="mt-1.5 border-t border-border pt-1 text-xs text-muted-foreground" data-testid="guide-in-part">
      {t({ message: `Too long to read whole, so I read the beginning and the end: ${each}.`, context: "guide dock, under her answer: the long notes she read only part of" })}
    </p>
  );
}

type CardState = { state: "idle" } | { state: "editing" } | { state: "sending" } | { state: "done"; message: string } | { state: "failed"; error: string } | { state: "skipped" };

export function ActCards({ acts, refused, password }: { acts: readonly HelperActCard[]; refused: readonly string[]; password: string }) {
  const { t } = useLingui();
  const [states, setStates] = useState<CardState[]>(() => acts.map(() => ({ state: "idle" })));
  const [texts, setTexts] = useState<Array<{ text: string; subject: string }>>(() => acts.map((a) => ({ text: a.text ?? "", subject: a.subject ?? "" })));
  const set = (i: number, s: CardState) => setStates((all) => all.map((x, j) => (j === i ? s : x)));

  const KIND: Record<GuideActKind, string> = {
    invite: t({ message: "Invite", context: "guide dock, an act card's eyebrow: invite an applicant to the conversations" }),
    not_invited: t({ message: "Not invited", context: "guide dock, an act card's eyebrow: the not-invited letter" }),
    decline: t({ message: "Decline", context: "guide dock, an act card's eyebrow: decline an application" }),
    shortlist: t({ message: "Shortlist", context: "guide dock, an act card's eyebrow: move an application on to references" }),
    ask_references: t({ message: "Ask for references", context: "guide dock, an act card's eyebrow" }),
    letter: t({ message: "Letter", context: "guide dock, an act card's eyebrow: a letter to the applicant" }),
    note: t({ message: "Note for the team", context: "guide dock, an act card's eyebrow: a note on the applicant's card" }),
  };
  const LANG: Record<string, string> = {
    en: t({ message: "In English", context: "guide dock, the language a letter goes in" }),
    es: t({ message: "In Spanish", context: "guide dock, the language a letter goes in" }),
  };

  const edits = (i: number, a: HelperActCard) => {
    const now = texts[i];
    if (!now) return undefined;
    const changed = now.text !== (a.text ?? "") || now.subject !== (a.subject ?? "");
    return changed ? { text: now.text, ...(a.subject != null ? { subject: now.subject } : {}) } : undefined;
  };

  const approve = async (i: number) => {
    const a = acts[i];
    if (!a) return;
    set(i, { state: "sending" });
    const out = await approveAct(password, a.ticket, edits(i, a));
    set(i, out.ok ? { state: "done", message: out.message } : { state: "failed", error: out.error });
  };

  const waiting = states.map((s, i) => ({ s, i })).filter(({ s }) => s.state === "idle" || s.state === "editing");
  const approveAll = async () => {
    for (const { i } of waiting) await approve(i);
  };

  if (acts.length === 0 && refused.length === 0) return null;
  return (
    <div className="mt-2 space-y-2" data-testid="guide-acts">
      {acts.map((a, i) => {
        const st = states[i] ?? { state: "idle" };
        if (st.state === "skipped") return <p key={i} className="text-xs text-muted-foreground">{t({ message: `Skipped: ${a.what}`, context: "guide dock, an act card the person skipped" })}</p>;
        const editing = st.state === "editing";
        const words = texts[i] ?? { text: "", subject: "" };
        return (
          <div key={i} data-testid="guide-act" className="rounded-xl border border-border bg-card p-3 text-sm">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              {KIND[a.kind]} · {a.name}
              {a.language ? ` · ${LANG[a.language] ?? a.language}` : ""}
            </p>
            <p className="mt-1 break-words font-semibold text-foreground">{a.what}</p>
            {a.basis && <BasisLine basis={a.basis} />}
            {a.subject != null &&
              (editing ? (
                <label className="mt-2 block text-xs text-muted-foreground">
                  {t({ message: "Subject", context: "guide dock, a letter's subject, being edited" })}
                  <MicInput className="mt-1 w-full rounded-lg border border-border bg-background p-2 text-sm text-foreground" value={words.subject} onChange={(e) => setTexts((all) => all.map((x, j) => (j === i ? { ...x, subject: e.target.value } : x)))} />
                </label>
              ) : (
                <p className="mt-2 font-medium text-foreground">{words.subject}</p>
              ))}
            {(a.text != null || editing) &&
              (editing ? (
                <label className="mt-2 block text-xs text-muted-foreground">
                  {t({ message: "The words", context: "guide dock, an act's words, being edited" })}
                  <GrowingTextField rows={5} className="mt-1 w-full rounded-lg border border-border bg-background p-2 text-sm text-foreground" value={words.text} onChange={(e) => setTexts((all) => all.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                </label>
              ) : words.text ? (
                <p className="mt-2 whitespace-pre-wrap break-words text-foreground">{words.text}</p>
              ) : null)}
            {st.state === "done" ? (
              <p role="status" className="mt-2 flex items-start gap-1 font-medium text-open">
                <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{st.message || t({ message: "Done, by you.", context: "guide dock, an approved act went through" })}</span>
              </p>
            ) : (
              <>
                {st.state === "failed" && <p role="alert" className="mt-2 text-destructive">{st.error}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => void approve(i)} disabled={st.state === "sending"} className={primaryBtn}>
                    {st.state === "sending" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    {t({ message: "Approve", context: "guide dock, run the act she prepared, as you" })}
                  </button>
                  {a.text != null && (
                    <button type="button" onClick={() => set(i, editing ? { state: "idle" } : { state: "editing" })} disabled={st.state === "sending"} className={secondaryBtn}>
                      {editing ? t({ message: "Done editing", context: "guide dock, close the act's editor" }) : t({ message: "Edit", context: "guide dock, change the act's words before approving" })}
                    </button>
                  )}
                  <button type="button" onClick={() => set(i, { state: "skipped" })} disabled={st.state === "sending"} className={secondaryBtn}>
                    {t({ message: "Skip", context: "guide dock, leave the act she prepared undone" })}
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
      {waiting.length > 1 && (
        <button type="button" onClick={() => void approveAll()} className={primaryBtn} data-testid="guide-acts-all">
          {t({ message: `Approve all ${waiting.length}`, context: "guide dock, approve every act card still waiting, each in turn" })}
        </button>
      )}
      {acts.length > 0 && <p className="text-xs text-muted-foreground">{t({ message: "Nothing has gone or moved until you press Approve. Each one is done as you, and the applicant's story says so.", context: "guide dock, under the act cards" })}</p>}
      {refused.map((r, i) => (
        <p key={`r${i}`} className="text-xs text-muted-foreground">
          {r}
        </p>
      ))}
    </div>
  );
}
