/**
 * ASKED FOR AGAIN: from which day to which, and that nothing changes until the vote carries (the lead, 24 Dec 2026).
 *
 * A vote can seat somebody who sits there already, or did until their place ended. The one thing a tired reader has to
 * see is which days it is about, so those stand large, and one card says it on the form and on the ballot.
 *
 * The days are the server's (server/lib/seatDays.ts), read by the same function that opens the vote. The page works none
 * of them out.
 */
import { UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { civilDayWords } from "@shared/civilDay";
import type { SeatAgain } from "@shared/seatAgain";
import { fetchSeatAsked, type SeatAskedSaid } from "./governanceApi";

/**
 * What the server says about the person and the role that are picked, asked again when the end date changes. While the
 * answer for another date is on its way the last one stays, so the card does not blink; another person or role clears it.
 */
export function useSeatAsked(on: boolean, answers: Record<string, unknown>): SeatAskedSaid | null {
  const [userId, roleId, endsOn] = [answers.userId, answers.roleId, answers.termEndsOn].map((v) => String(v ?? "").trim());
  const seat = on && userId && roleId ? `${userId}@${roleId}` : "";
  const [said, setSaid] = useState<{ seat: string; answer: SeatAskedSaid | null }>({ seat: "", answer: null });
  useEffect(() => {
    if (!seat) return;
    let alive = true;
    void fetchSeatAsked({ userId, roleId, termEndsOn: endsOn }).then((r) => {
      if (alive) setSaid({ seat, answer: r });
    });
    return () => {
      alive = false;
    };
  }, [seat, userId, roleId, endsOn]);
  return seat && said.seat === seat ? said.answer : null;
}

export default function SeatAgainCard({ again, running = true, underWay = null, problem = null }: {
  again: SeatAgain | null;
  /** False once the vote has carried: what is left then is the day it takes effect, which the page says beside this. */
  running?: boolean;
  /** On the form: the ballot about this very place that is there already, and why the village cannot be asked now. */
  underWay?: string | null;
  problem?: string | null;
}) {
  const { t, i18n } = useLingui();
  const day = (d: string | null) => (d ? civilDayWords(d, i18n.locale) : "");
  if (!again && !underWay && !problem) return null;
  const { name, roleName } = again ?? { name: "", roleName: "" };
  const [from, until, sitsUntil, endedOn] = [again?.from, again?.until, again?.sitsUntil, again?.endedOn].map((d) => day(d ?? null));
  return (
    <section className="rounded-xl border-2 border-notice bg-notice/10 p-4 text-foreground" data-seat-again="">
      {again && (
        <>
          <p className="flex items-center gap-2 text-sm font-bold">
            <UserCheck className="h-4 w-4 shrink-0 text-notice" aria-hidden="true" />
            <Trans context="a vote to seat somebody again, heading">Asked for again</Trans>
          </p>
          {until && <p className="mt-1 text-lg font-bold leading-snug">{t({ message: `From ${from} until ${until}`, context: "a vote to seat somebody again, the days it is about" })}</p>}
          <p className="mt-1.5 text-sm leading-relaxed">
            {endedOn
              ? t({ message: `${name} sat in ${roleName} until ${endedOn}.`, context: "a vote to seat somebody again, their place has ended" })
              : t({ message: `${name} sits in ${roleName} now, until ${sitsUntil}.`, context: "a vote to seat somebody again, their place still runs" })}{" "}
            {endedOn || problem
              ? null
              : again.gap
                ? t({ message: `From then until ${from} nobody holds this place, because a vote needs time to take effect.`, context: "a vote to seat somebody again, after the day their place ends" })
                : t({ message: "This vote is about the time after that.", context: "a vote to seat somebody again, after the day their place ends" })}
          </p>
          {running && !problem && <p className="mt-1.5 text-sm font-semibold leading-relaxed"><Trans context="a vote to seat somebody again">Nothing changes until the vote carries.</Trans></p>}
        </>
      )}
      {problem && <p className={`${again ? "mt-1.5 " : ""}text-sm font-semibold leading-relaxed`}>{problem}</p>}
      {underWay && (
        <div className={`${again ? "mt-3 border-t border-notice/40 pt-3 " : ""}text-sm leading-relaxed`}>
          <p><Trans context="the form for a vote to seat somebody, a vote about this place is there already">The village has been asked about this already.</Trans></p>
          <Link href={`/governance/decisions/${encodeURIComponent(underWay)}`} className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Trans context="the form for a vote to seat somebody, link to the vote that is there already">See that vote</Trans>
          </Link>
        </div>
      )}
    </section>
  );
}
