/**
 * THE ROLE'S SUGGESTED WORDING FOR EACH OF THE EIGHT SETTINGS, and the commitment it asks
 * (joining lane PR 3). Sits inside the terms-on-offer editor, so it saves through the same org
 * draft as the rest of the offer. A setting left empty shows the candidate "We'll set this
 * together." The platform ships none: a village writes its own.
 *
 * Light only, like its neighbours: the admin panel is a light workspace.
 */
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLocaleRerender } from "@/components/admin/useLocaleRerender";
import { COMMITMENT_CHOICES, TERM_KEYS, TERM_LABELS, type TermKey } from "@shared/termsWords";

type Offer = Record<string, any>;

export const WORDS_EDITOR = {
  title: msg({ message: "What we suggest, setting by setting", context: "terms words editor, heading" }),
  sub: msg({ message: "Candidates read these and accept each one or ask to talk. Leave a setting empty and they read: We'll set this together.", context: "terms words editor, note under the heading" }),
  commitment: msg({ message: "Commitment this role asks", context: "terms words editor, commitment field" }),
  commitmentNone: msg({ message: "Not set", context: "terms words editor, commitment choice when none is set" }),
  commitmentHint: msg({ message: "A share of energy and attention in a week, never hours. It is a planning signal and no pay is worked out from it.", context: "terms words editor, hint under the commitment field" }),
} as const;

export default function TermsWordsEditor({ value, onChange }: { value: unknown; onChange: (next: Offer) => void }) {
  useLocaleRerender();
  const offer: Offer = value && typeof value === "object" ? (value as Offer) : { v: 1 };
  const words: Partial<Record<TermKey, string>> = offer.words ?? {};
  const pct: number | undefined = offer.clocks?.commitmentPct;
  const setWord = (k: TermKey, text: string) => {
    const next = { ...words, [k]: text };
    if (!text.trim()) delete next[k];
    onChange({ ...offer, v: 1, ...(Object.keys(next).length ? { words: next } : { words: undefined }) });
  };
  const setPct = (raw: string) => {
    const clocks = { ...(offer.clocks ?? {}) };
    if (raw === "") delete clocks.commitmentPct;
    else clocks.commitmentPct = Number(raw);
    onChange({ ...offer, v: 1, clocks: Object.keys(clocks).length ? clocks : undefined });
  };
  return (
    <div className="mb-4 grid gap-3 rounded-lg border border-border p-3" data-terms-words-editor="">
      <div>
        <p className="text-sm font-medium text-foreground">{i18n._(WORDS_EDITOR.title)}</p>
        <p className="text-xs text-muted-foreground">{i18n._(WORDS_EDITOR.sub)}</p>
      </div>
      {TERM_KEYS.map((k) => (
        <label key={k} className="grid gap-1 text-sm text-foreground">
          {TERM_LABELS[k]}
          <textarea rows={2} maxLength={600} value={words[k] ?? ""} onChange={(e) => setWord(k, e.target.value)} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
        </label>
      ))}
      <label className="grid gap-1 text-sm text-foreground">
        {i18n._(WORDS_EDITOR.commitment)}
        <select value={pct === undefined ? "" : String(pct)} onChange={(e) => setPct(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-border px-3 text-sm sm:max-w-xs">
          <option value="">{i18n._(WORDS_EDITOR.commitmentNone)}</option>
          {COMMITMENT_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n}%
            </option>
          ))}
        </select>
        <span className="text-xs text-muted-foreground">{i18n._(WORDS_EDITOR.commitmentHint)}</span>
      </label>
    </div>
  );
}
