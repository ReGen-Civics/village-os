/**
 * SENT: what this member has written to others, with where each one stands
 * and when it arrives. Anything not yet delivered can be withdrawn.
 *
 * The batch goes out on Monday at 09:00 VILLAGE time, so the arrival is
 * printed in the village's zone, named, and the reader's own clock is a second
 * line only when it reads differently. Printed in the reader's zone alone, a
 * member eleven hours behind the village read "Monday batch, arrives Sunday".
 * Until the village's zone is known, the line makes no weekday claim at all.
 */
import { useEffect, useState } from "react";
import type { FeedbackSent, FeedbackStatus } from "@shared/journal";
import { useSeason } from "@/lib/gameApi";
import { problemText, sentFeedback, withdrawFeedback } from "@/lib/journalApi";
import { villageClock, villageDay, viewerZone } from "@/components/calendar/calendarTime";
import { BTN_SECONDARY, CARD, HINT, dayLabel, timeLabel } from "./ui";
// A value import of the runtime, so the build compiles this file's messages (client/src/config/navWords.ts says why).
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

const STATUS_TEXT: Record<FeedbackStatus, MessageDescriptor> = {
  draft: msg({ message: "Not queued", context: "sent feedback, where a message stands: not queued" }),
  queued: msg({ message: "Waiting for the Monday batch", context: "sent feedback, where a message stands: queued" }),
  withdrawn: msg({ message: "Withdrawn", context: "sent feedback, where a message stands: withdrawn" }),
};

/**
 * Where one message stands. `local` is the reader's own clock for the same
 * instant, present only when it reads differently from the village's.
 * `zone` is the village's IANA zone, or null while it is not known.
 */
export function statusLine(s: FeedbackSent, zone: string | null): { main: string; local: string | null } {
  if (s.status === "queued" && s.delivered) return { main: i18n._(msg({ message: "Delivered", context: "sent feedback, where a message stands: delivered" })), local: null };
  // Held: they said no to feedback before it reached them. It waits, and the
  // author may still withdraw it. Never a Monday that has already gone by.
  if (s.status === "queued" && s.held) {
    return { main: i18n._(msg({ message: "They are not taking feedback right now, so this waits until they are.", context: "sent feedback, a queued message the person is not taking right now" })), local: null };
  }
  if (s.status === "queued" && s.deliverAfter) {
    const at = new Date(s.deliverAfter);
    if (Number.isNaN(at.getTime())) return { main: i18n._(STATUS_TEXT.queued), local: null };
    if (!zone) {
      const day = dayLabel(s.deliverAfter);
      const time = timeLabel(s.deliverAfter);
      return { main: i18n._(msg({ message: `Queued, arrives ${day} at ${time} where you are`, context: "sent feedback, a queued message, arrival in the reader's own clock" })), local: null };
    }
    const dayIn = (z: string) => {
      const day = villageDay(at, z);
      const clock = villageClock(at, z);
      return i18n._(msg({ message: `${day} at ${clock}`, context: "sent feedback, a day and a time of day, as in 'Monday at 9:00'" }));
    };
    const village = dayIn(zone);
    const mine = viewerZone();
    const yours = dayIn(mine);
    return {
      main: i18n._(msg({ message: `Waiting for the Monday batch, arrives ${village}, village time`, context: "sent feedback, a queued message, arrival in village time" })),
      local: mine !== zone && yours !== village ? i18n._(msg({ message: `${yours} where you are`, context: "sent feedback, the same arrival on the reader's own clock" })) : null,
    };
  }
  const word = STATUS_TEXT[s.status];
  return { main: word ? i18n._(word) : s.status, local: null };
}

export default function FeedbackSentList({ refreshKey = 0 }: { refreshKey?: number }) {
  const { t } = useLingui(); // also redraws the status lines when the language changes
  // The server queues against the same zone (`seasonState().timezone`, "UTC" when unset).
  const season = useSeason();
  const zone = season ? season.timezone || "UTC" : null;
  const [sent, setSent] = useState<FeedbackSent[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    sentFeedback()
      .then((s) => live && setSent(s))
      .catch((err) => {
        if (!live) return;
        setSent([]);
        setProblem(problemText(err, t({ message: "What you have sent could not be read just now.", context: "sent feedback, the sent list failed to load" })));
      });
    return () => {
      live = false;
    };
  }, [refreshKey]);

  const withdraw = async (id: string) => {
    setBusy(id);
    setProblem(null);
    try {
      await withdrawFeedback(id);
      setSent((was) => (was ?? []).map((s) => (s.id === id ? { ...s, status: "withdrawn" } : s)));
    } catch (err) {
      setProblem(problemText(err, t({ message: "It could not be withdrawn. It may already have been delivered.", context: "sent feedback, withdrawing failed" })));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="fb-sent" className="space-y-3">
      <h2 id="fb-sent" className="font-display text-xl font-bold text-foreground">
        <Trans context="FeedbackSentList, h2">Sent
      </Trans></h2>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {sent !== null && sent.length === 0 && !problem && <p className={HINT}><Trans context="FeedbackSentList, p">Nothing sent yet.</Trans></p>}
      <ul className="space-y-3">
        {(sent ?? []).map((s) => {
          const status = statusLine(s, zone);
          return (
            <li key={s.id} className={CARD}>
              <p className="text-sm font-semibold text-foreground"><Trans context="FeedbackSentList, p">To {s.recipientName}</Trans></p>
              <p className="mt-1 whitespace-pre-wrap text-foreground">{s.message}</p>
              <p className="mt-2 text-xs text-muted-foreground">{status.main}</p>
              {status.local && <p className="text-xs text-muted-foreground">{status.local}</p>}
              {s.status === "queued" && !s.delivered && (
                <button
                  type="button"
                  className={`${BTN_SECONDARY} mt-3`}
                  onClick={() => void withdraw(s.id)}
                  disabled={busy === s.id}
                >
                  {busy === s.id ? t({ message: "Withdrawing...", context: "sent feedback, withdraw button while it works" }) : t({ message: "Withdraw", context: "sent feedback, button that withdraws a queued message" })}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
