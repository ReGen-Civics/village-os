/**
 * THE SEASON SUMMARY CARD, as the member reads it on their own profile (idea 4).
 *
 * The member's screen shows everything, cash included, because it is theirs.
 * A section the member has left out of the shared picture says so beside its
 * heading, so what they see and what they post are never confused.
 *
 * Drawn in the profile's night world (`.sheet-night` in index.css): every
 * colour is a token, so a village's own gold reaches it. The faces are the
 * approved design's, Cormorant Garamond over Jost (both already shipped by
 * main.tsx), set as two properties the shared picture reads back.
 */
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatMoney } from "@shared/money";
import { CONTRIBUTION_WORDS, type SeasonSummary, type ShareChoices } from "@shared/seasonSummary";
import { amountText, firstName, seasonSpan, termText } from "@/lib/seasonCard";
import { useTokenName } from "@/hooks/useTokenNames";
import type { CSSProperties } from "react";

const FACES = {
  "--card-display": "'Cormorant Garamond', Georgia, serif",
  "--card-body": "Jost, system-ui, sans-serif", // i18n-ok: a CSS font stack, not words
  fontFamily: "var(--card-body)",
} as CSSProperties;
const DISPLAY = { fontFamily: "var(--card-display)" };

function Heading({ children, shared }: { children: string; shared: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <h4 className="text-xs font-semibold uppercase tracking-widest text-notice">{children}</h4>
      {!shared && <span className="text-xs text-muted-foreground"><Trans context="season summary card: beside a heading the member left out of the shared picture">Only you see this</Trans></span>}
    </div>
  );
}

export default function SeasonSummaryCard({ summary, choices }: { summary: SeasonSummary; choices: ShareChoices }) {
  const s = summary;
  const { t } = useLingui();
  const thanks = useTokenName();
  const who = firstName(s.member.name);
  const { sentNotes, receivedNotes, people } = s.gratitude;
  const earned = [...s.tokens, ...s.voice];
  const nothingYet =
    earned.length === 0 && s.cash.length === 0 && s.top.length === 0 && s.badges.length === 0 &&
    s.gratitude.sentNotes === 0 && s.gratitude.receivedNotes === 0;

  return (
    <article
      aria-labelledby="season-summary-title"
      style={FACES}
      className="relative overflow-hidden rounded-2xl border border-notice bg-card p-6 text-card-foreground shadow-sm sm:p-8 space-y-6"
    >
      <header className="text-center space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-notice">
          {s.season.name} · {seasonSpan(s.season)}
        </p>
        <h3 id="season-summary-title" style={DISPLAY} className="text-4xl font-semibold sm:text-5xl">
          {who ? t({ message: `${who}'s season`, context: "season summary card: title, the member's first name" }) : t({ message: "Your season", context: "season summary card: title, when the member has no name" })}
        </h3>
        {!s.season.closed && <p className="text-sm text-muted-foreground"><Trans context="season summary card: under the title while the season is open">This season is still running. The summary so far.</Trans></p>}
      </header>

      {nothingYet && (
        <p className="text-center text-sm text-muted-foreground">
          <Trans context="season summary card: when nothing was recorded for the member">Nothing was recorded for you in this season. The next one is yours to fill.</Trans>
        </p>
      )}

      {earned.length > 0 && (
        <section className="space-y-2">
          <Heading shared={choices.earnings}>{t({ message: "What you earned", context: "season summary card: heading over the tokens earned" })}</Heading>
          <ul className="flex flex-wrap gap-2">
            {earned.map((tk) => (
              <li key={tk.token} className="rounded-full border border-border px-4 py-1.5 text-sm">
                <span className="font-semibold">{amountText(tk.amount)}</span> {tk.name}
              </li>
            ))}
          </ul>
        </section>
      )}

      {s.cash.length > 0 && (
        <section className="space-y-2">
          <Heading shared={choices.cash}>{t({ message: "Cash", context: "season summary card: heading over the money earned and paid" })}</Heading>
          <ul className="space-y-1 text-sm">
            {s.cash.map((c) => {
              const earnedAmount = formatMoney(c.earnedMinor, c.currency);
              const paidAmount = formatMoney(c.paidMinor, c.currency);
              return (
                <li key={c.currency}>
                  <Trans context="season summary card: cash, an amount earned and an amount paid so far"><span className="font-semibold">{earnedAmount}</span> earned, {paidAmount} paid so far</Trans>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(s.gratitude.sentNotes > 0 || s.gratitude.receivedNotes > 0) && (
        <section className="space-y-2">
          <Heading shared={choices.gratitude}>{thanks}</Heading>
          <p className="text-sm">
            {s.gratitude.people > 0
              ? t({
                  message: `You sent ${plural(sentNotes, { one: "# note", other: "# notes" })} to ${plural(people, { one: "# person", other: "# people" })}, and received ${receivedNotes}.`,
                  context: "season summary card: thanks notes sent to some people, and the number received",
                })
              : t({
                  message: `You sent ${plural(sentNotes, { one: "# note", other: "# notes" })}, and received ${receivedNotes}.`,
                  context: "season summary card: thanks notes sent, and the number received",
                })}
          </p>
        </section>
      )}

      {s.top.length > 0 && (
        <section className="space-y-2">
          <Heading shared>{t({ message: "What you carried", context: "season summary card: heading over the roles and work the member carried" })}</Heading>
          <ol className="space-y-2">
            {s.top.map((c) => (
              <li key={`${c.kind}:${c.id}`} className="rounded-xl border border-border bg-muted p-4">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">{CONTRIBUTION_WORDS[c.kind]}</p>
                <p className="font-semibold">{c.title}</p>
                {c.kind === "role" && c.term && <p className="text-sm text-muted-foreground">{termText(c.term)}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {s.badges.length > 0 && (
        <section className="space-y-2">
          <Heading shared>{t({ message: "Badges", context: "season summary card: heading over the badges" })}</Heading>
          <ul className="flex flex-wrap gap-2">
            {s.badges.map((b) => (
              <li key={b.id} className="rounded-full border border-notice px-4 py-1.5 text-sm text-notice">
                {b.name}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p style={DISPLAY} className="text-center text-2xl italic text-notice"><Trans context="season summary card: closing line">Thank you for the season</Trans></p>
    </article>
  );
}
