/**
 * THE VILLAGE'S COUNTDOWN, on a decision that carried and has not taken effect.
 *
 * Rye, 2026-09-14: "a member can see a countdown timer until it passes", and on
 * the design, "It's also the villages countdown (they share it)". So this is one
 * clock for everybody, and the sentence under it says which of three things the
 * member is looking at: a steward can still stop it, nobody can, or every
 * steward already said yes. The sentence comes from the server
 * (`countdownSentence` in shared/governanceKinds.ts), read off the lock frozen at
 * the close, so this page cannot promise a door the veto route refuses.
 *
 * Built on the vote clock's arithmetic and its tick rule, for the reasons
 * VoteClock gives: seconds only when seconds could matter, and the accessible
 * name in words while the digits stay hidden from a screen reader.
 */
import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { countdown, tickMsFor } from "./voteBars";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n as coreI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export function landingReading(
  landsAtIso: string,
  nowMs: number,
  // The component's own instance, so a language change reaches the words; the app's otherwise.
  say: Pick<I18n, "_"> = coreI18n,
): { ended: boolean; remainingMs: number; text: string; reading: string } {
  const c = countdown(landsAtIso, nowMs);
  // One message for the sighted line and the screen-reader reading, so the tail is translated too.
  const until = (left: string) => say._(msg({ message: `${left} until it takes effect`, context: "decision page, the countdown to a decision taking effect, under the clock, with the time left" }));
  if (c.ended) {
    return { ended: true, remainingMs: 0, text: say._(msg({ message: "Taking effect now", context: "decision page, the countdown to a decision taking effect, the digits' place when it is time" })), reading: say._(msg({ message: "This decision is taking effect now", context: "decision page, the countdown to a decision taking effect, read aloud when it is time" })) };
  }
  return {
    ended: false,
    remainingMs: c.remainingMs,
    text: until(c.text),
    reading: until(c.span),
  };
}

export default function LandingClock({ landsAt, sentence }: { landsAt: string; sentence: string }) {
  const { i18n } = useLingui();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const { remainingMs } = countdown(landsAt, Date.now());
      timer = setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, tickMsFor(remainingMs));
    };
    schedule();
    return () => clearTimeout(timer);
  }, [landsAt]);

  const r = landingReading(landsAt, now, i18n);
  const on = new Date(landsAt).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <div className="mt-3 rounded-lg border border-border bg-card/70 px-3 py-2">
      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <Clock className="w-4 h-4" aria-hidden="true" />
        <span className="sr-only">{r.reading}</span>
        <span aria-hidden="true" className="tabular-nums">
          {r.text}
        </span>
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        <Trans context="LandingClock, p">{sentence} It takes effect {on}.
      </Trans></p>
    </div>
  );
}
