/**
 * WHO HOLDS THE VOICE: the band under the open votes on /governance (Rye,
 * 2026-10-31: "a graphic on the governance page that shows the distribution of
 * voice holdings and other relevant governance metrics").
 *
 * A vote weighted by Voice gives a big contributor a big say, so the village
 * should be able to see how big. Each bar is one group of voters, the top
 * tenth, quarter and half by Voice, filled to the share of all Voice that
 * group holds. The upright mark on each bar sits where an even share would be: a
 * bar that reaches far past its mark is a group with more say than its size.
 *
 * It names nobody and shows no one's amount. The server sends only groups of
 * three or more with three or more outside them (shared/voiceSpread.ts), and
 * says when a village is too small for any. A stranger gets it only while the
 * village shows its people, and a refusal draws nothing here at all.
 *
 * The heading and the sentence under it are the village's own words (Admin,
 * Pages, How We Govern); every figure is the village's own.
 */
import GlossaryTip, { GlossaryText } from "@/components/GlossaryTip";
import type { GlossarySlot } from "@shared/glossary";
import type React from "react";
import { useEffect, useState } from "react";
import { useModule } from "@/modules/ModuleProvider";
import type { Evenness, VoiceSpreadView } from "@shared/voiceSpread";
import { fetchVoiceSpread } from "./governanceApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";

const EVENNESS_WORDS: Record<Evenness, MessageDescriptor> = {
  even: msg({ message: "Voice is spread fairly evenly: each group's say is close to its size.", context: "Voice spread band, the reading when Voice is even" }),
  leaning: msg({ message: "Voice leans toward the most active: the top groups have more say than their size.", context: "Voice spread band, the reading when Voice leans" }),
  concentrated: msg({ message: "Most of the Voice sits with a few: the top groups have far more say than their size.", context: "Voice spread band, the reading when Voice is concentrated" }),
};

/** The word for Voice in the village's heading, English or Spanish, its first whole-word use. */
const VOICE_WORD = /\b(?:voice|voz)\b/i;

function Tile({ label, value, slot }: { label: string; value: string; slot?: GlossarySlot }) {
  return (
    <div data-spread-tile className="rounded-xl border border-border bg-muted px-4 py-3">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{slot ? <GlossaryTip slot={slot}>{label}</GlossaryTip> : label}</div>
      <div className="mt-1 font-display text-2xl font-bold text-card-foreground">{value}</div>
    </div>
  );
}

export default function VoiceSpreadBand({ heading, intro }: { heading: string; intro: string }) {
  const { t } = useLingui();
  const governance = useModule("governance");
  const [view, setView] = useState<VoiceSpreadView | null>(null);

  useEffect(() => {
    if (!governance) return;
    let alive = true;
    fetchVoiceSpread().then((answer) => {
      if (alive && answer.ok) setView(answer.data);
    });
    return () => {
      alive = false;
    };
  }, [governance]);

  if (!governance || !view) return null;
  const { spread, ballots } = view;

  return (
    <section id="voice" className="scroll-mt-24 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="voice-spread-heading">
      <div className="min-w-0">
        <h2 id="voice-spread-heading" className="font-display text-2xl text-card-foreground break-words">
          {/* The village's own heading: its word for Voice wears the tip, or the whole heading when it has none. */}
          <GlossaryText slot="voice" text={heading} match={VOICE_WORD} whole />
        </h2>
        {intro.trim() !== "" && <p className="mt-2 max-w-3xl text-muted-foreground leading-relaxed break-words">{intro}</p>}
        <p className="mt-3 text-sm font-medium text-foreground">
          {view.weightedByVoice
            ? t({ message: "Votes here are weighted by Voice.", context: "Voice spread band, whether votes are weighted" })
            : t({ message: "Right now every member's vote counts the same, so Voice moves no result yet.", context: "Voice spread band, whether votes are weighted" })}
        </p>

        <div className="mt-6 grid gap-8 md:grid-cols-[3fr_2fr]">
          <div>
            {!spread.anyVoice ? (
              <p className="text-muted-foreground"><Trans context="VoiceSpreadBand, p">Nobody holds any Voice yet.</Trans></p>
            ) : spread.bands.length === 0 ? (
              <p className="text-muted-foreground">
                {t({ message: plural(spread.voters, { one: "With # voter, the village is too small to show how Voice is spread without pointing at someone. It shows once there are more of you.", other: "With # voters, the village is too small to show how Voice is spread without pointing at someone. It shows once there are more of you." }), context: "Voice spread band, shown when the village is too small to show the spread" })}
              </p>
            ) : (
              <>
                <ul className="space-y-4">
                  {spread.bands.map((b) => (
                    <li key={b.topPct}>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-foreground">
                        <span>
                          <Trans context="VoiceSpreadBand, span">The top <strong>{b.topPct}%</strong> of voters hold <strong>{b.sharePct}%</strong> of the Voice
                        </Trans></span>
                      </div>
                      <div className="relative mt-2.5 mb-1 h-4 rounded-full bg-muted" aria-hidden="true">
                        <div data-spread-fill className="h-full rounded-full bg-notice" style={{ width: `${b.sharePct}%` }} />
                        <div data-spread-even className="absolute -top-1.5 h-7 w-1 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card" style={{ left: `${b.topPct}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="inline-block h-4 w-1 rounded-full bg-foreground" aria-hidden="true" />
                  <Trans context="Voice spread band, legend under the bars">The upright mark is where an even share would be.</Trans>
                </p>
                {spread.evenness && <p className="mt-3 text-sm text-foreground">{i18n._(EVENNESS_WORDS[spread.evenness])}</p>}
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 self-start">
            <Tile label={ballots.since ? t({ message: "Votes this season", context: "VoiceSpreadBand, label" }) : t({ message: "Votes so far", context: "VoiceSpreadBand, label" })} value={String(ballots.run)} />
            <Tile label={t({ message: "Carried", context: "VoiceSpreadBand, label" })} value={ballots.closed ? t({ message: `${ballots.passed} of ${ballots.closed}`, context: "Voice spread band, votes carried out of votes closed" }) : t({ message: "None yet", context: "Voice spread band, tile value when no vote has closed" })} />
            <Tile label={t({ message: "Average turnout", context: "VoiceSpreadBand, label" })} value={ballots.turnoutPct === null ? t({ message: "None closed yet", context: "Voice spread band, tile value when no vote has closed" }) : `${ballots.turnoutPct}%`} />
            <Tile label={t({ message: "Quorum", context: "VoiceSpreadBand, label" })} value={`${view.quorumPct}%`} slot="quorum" />
          </div>
        </div>
      </div>
    </section>
  );
}
