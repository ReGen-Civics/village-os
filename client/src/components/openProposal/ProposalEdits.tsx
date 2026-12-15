/**
 * THE APPLICANT'S EDITS ON THE TEAM'S WALKTHROUGH (shared/proposalEdits.ts; the lead, 8 Dec 2026: "they can edit
 * EVERYTHING ... and that any edits are noted"). Two parts: a short line near the top naming what changed since this
 * reader last read the application, and the whole record further down, newest first, with what each answer said
 * before where it reads as words. Nothing is compared, scored or read by an AI.
 */
import { useLingui } from "@lingui/react/macro";
import { EYEBROW, H2, HINT, LABEL, TILE } from "@/components/journey/look";
import type { EditKey, ProposalEdit } from "@shared/proposalEdits";
import { useWhenWords } from "@/components/openProposal/ProposalVersions";

/**
 * What each answer is called, in the reader's language. Keyed by the union, so a new answer cannot go unnamed.
 * `own`: the applicant reading their own record says "you" ("Your photo", "What you bring to each role"); the people
 * reviewing it keep the third person (the lead, 14 Dec 2026). An answer that names nobody ("Files") reads the same in both.
 */
export function useEditKeyWords(own = false): Record<EditKey, string> {
  const { t } = useLingui();
  if (own) {
    return {
      name: t({ message: "Your name", context: "proposal edits: an answer's name, the applicant's own" }),
      kind: t({ message: "The full proposal", context: "proposal edits: an answer's name" }),
      appliedFor: t({ message: "The roles you applied for", context: "proposal edits: an answer's name, the applicant's own" }),
      roles: t({ message: "What you bring to each role", context: "proposal edits: an answer's name, the applicant's own" }),
      why: t({ message: "Why you", context: "proposal edits: an answer's name, the applicant's own" }),
      aim: t({ message: "Your aim in the role", context: "proposal edits: an answer's name, the applicant's own" }),
      card: t({ message: "Your role card", context: "proposal edits: an answer's name, the applicant's own" }),
      knowUs: t({ message: "How you got to know us", context: "proposal edits: an answer's name, the applicant's own" }),
      about: t({ message: "About you", context: "proposal edits: an answer's name, the applicant's own" }),
      references: t({ message: "References", context: "proposal edits: an answer's name" }),
      backgroundCheck: t({ message: "Background check", context: "proposal edits: an answer's name" }),
      selfKnowledge: t({ message: "Human Design or Gene Keys", context: "proposal edits: an answer's name" }),
      pieceSuggestions: t({ message: "Suggestions on the role card", context: "proposal edits: an answer's name" }),
      links: t({ message: "Links to your work", context: "proposal edits: an answer's name, the applicant's own" }),
      socials: t({ message: "Your social links", context: "proposal edits: an answer's name, the applicant's own" }),
      photo: t({ message: "Your photo", context: "proposal edits: an answer's name, the applicant's own" }),
      files: t({ message: "Files", context: "proposal edits: an answer's name" }),
      voice: t({ message: "Voice note", context: "proposal edits: an answer's name" }),
      payAsk: t({ message: "Pay ask", context: "proposal edits: an answer's name" }),
      paySplit: t({ message: "Pay split", context: "proposal edits: an answer's name" }),
      rampUp: t({ message: "Ramp-up", context: "proposal edits: an answer's name" }),
    };
  }
  return {
    name: t({ message: "Their name", context: "proposal edits: an answer's name" }),
    kind: t({ message: "The full proposal", context: "proposal edits: an answer's name" }),
    appliedFor: t({ message: "The roles applied for", context: "proposal edits: an answer's name" }),
    roles: t({ message: "What they bring to each role", context: "proposal edits: an answer's name" }),
    why: t({ message: "Why them", context: "proposal edits: an answer's name" }),
    aim: t({ message: "Their aim in the role", context: "proposal edits: an answer's name" }),
    card: t({ message: "Their role card", context: "proposal edits: an answer's name" }),
    knowUs: t({ message: "How they got to know us", context: "proposal edits: an answer's name" }),
    about: t({ message: "About them", context: "proposal edits: an answer's name" }),
    references: t({ message: "References", context: "proposal edits: an answer's name" }),
    backgroundCheck: t({ message: "Background check", context: "proposal edits: an answer's name" }),
    selfKnowledge: t({ message: "Human Design or Gene Keys", context: "proposal edits: an answer's name" }),
    pieceSuggestions: t({ message: "Suggestions on the role card", context: "proposal edits: an answer's name" }),
    links: t({ message: "Links to their work", context: "proposal edits: an answer's name" }),
    socials: t({ message: "Their social links", context: "proposal edits: an answer's name" }),
    photo: t({ message: "Their photo", context: "proposal edits: an answer's name" }),
    files: t({ message: "Files", context: "proposal edits: an answer's name" }),
    voice: t({ message: "Voice note", context: "proposal edits: an answer's name" }),
    payAsk: t({ message: "Pay ask", context: "proposal edits: an answer's name" }),
    paySplit: t({ message: "Pay split", context: "proposal edits: an answer's name" }),
    rampUp: t({ message: "Ramp-up", context: "proposal edits: an answer's name" }),
  };
}

/** The answers changed since this reader last read the application, said once near the top. Nothing when none. */
export function ChangedSinceRead({ keys }: { keys: readonly EditKey[] }) {
  const { t } = useLingui();
  const words = useEditKeyWords();
  if (!keys.length) return null;
  const named = keys.map((k) => words[k]).join(", ");
  return (
    <div className={`mt-4 ${TILE}`} role="status" data-walk-changed-since={keys.join(" ")}>
      <p className={LABEL}>{t({ message: "Changed since you last read it", context: "proposal edits: the notice near the top" })}</p>
      <p className="mt-1 break-words text-foreground">{named}</p>
      <a className="mt-1 inline-block text-sm underline underline-offset-4" href="#proposal-edits">
        {t({ message: "See what changed", context: "proposal edits: the link to the record" })}
      </a>
    </div>
  );
}

/** What an answer said before, where it reads as words; null where the record keeps no words for it. */
function beforeWords(key: EditKey, value: unknown, voiceWords: string, longWords: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "object" && !Array.isArray(value) && (value as { long?: boolean }).long === true) return longWords;
  if (typeof value === "string") return value;
  if (key === "voice") return voiceWords;
  if (key === "files" && Array.isArray(value)) return value.map((f: any) => String(f?.name ?? "")).filter(Boolean).join(", ");
  if (key === "links" && Array.isArray(value)) return value.map((l: any) => [l?.label, l?.url].filter(Boolean).join(": ")).join("\n");
  // The roles before, kept by name (shared/proposalEdits.ts `editEntry`).
  if (key === "appliedFor" && Array.isArray(value)) return value.map(String).filter(Boolean).join(", ");
  if (key === "roles" && Array.isArray(value)) return value.map((r: any) => String(r?.note ?? "")).filter(Boolean).join("\n\n");
  if (key === "about" && typeof value === "object") return Object.values(value as Record<string, unknown>).filter((v) => typeof v === "string" && v).join("\n");
  if (key === "knowUs" && Array.isArray(value)) return value.map(String).join(", ");
  return null;
}

/** `own`: the applicant reading their own record, on their status page (C2), in their own words. */
export default function ProposalEdits({ edits, own = false }: { edits: readonly ProposalEdit[]; own?: boolean }) {
  const { t } = useLingui();
  const when = useWhenWords(edits.map((e) => e.at));
  const words = useEditKeyWords(own);
  if (!edits.length) return null;
  const voiceWords = t({ message: "A voice note, since replaced or taken off", context: "proposal edits: an earlier voice note" });
  const longWords = t({ message: "Too long to keep here", context: "proposal edits: an earlier answer too long to keep" });
  return (
    <section id="proposal-edits" className="mt-6 min-w-0 scroll-mt-24" aria-labelledby="proposal-edits-heading" data-walk-proposal-edits="">
      <p className={EYEBROW}>{t({ message: "The application", context: "proposal edits: the kicker" })}</p>
      <h3 id="proposal-edits-heading" className={`mt-1 ${H2}`}>
        {own ? t({ message: "Your changes", context: "proposal edits: the heading, the applicant's own" }) : t({ message: "What the applicant changed", context: "proposal edits: the heading" })}
      </h3>
      <p className={`mt-1 ${HINT}`}>
        {own
          ? t({ message: "Every save that changed something, newest first, with what each answer said before. The people reviewing your application see this too.", context: "proposal edits: what this is, the applicant's own" })
          : t({ message: "Every save that changed something, newest first, with what each answer said before. Their answers now are on the application itself.", context: "proposal edits: what this is" })}
      </p>
      <ol className="mt-3 grid grid-cols-[minmax(0,1fr)] divide-y divide-border">
        {[...edits].reverse().map((e, i) => (
          <li key={`${e.at}-${i}`} className="min-w-0 py-4" data-proposal-edit={e.at}>
            <p className={LABEL}>{when(e.at)}</p>
            <p className="mt-1 break-words text-foreground">{e.keys.map((k) => words[k]).join(", ")}</p>
            {e.keys.map((k) => {
              const before = beforeWords(k, e.before[k], voiceWords, longWords);
              if (!before) return null;
              return (
                <div key={k} className="mt-2 min-w-0">
                  <p className="text-sm text-muted-foreground">{t({ message: `${words[k]}, before:`, context: "proposal edits: what one answer said before" })}</p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-muted-foreground">{before}</p>
                </div>
              );
            })}
          </li>
        ))}
      </ol>
    </section>
  );
}
