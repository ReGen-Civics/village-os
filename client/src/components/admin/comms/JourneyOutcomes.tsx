/**
 * WHAT EACH STEP OF A JOURNEY DID (the comms build spec 5.12, outcomes), on
 * one journey's page: for every email, how many were sent, delivered and
 * bounced, how many said no after it, and what people did in the 7 days that
 * followed: said yes to a gathering, came to one, reached the journey's goal.
 * For a path or welcome journey it also says how many of the people an email
 * reached have taken the path's first step by now.
 *
 * Reads `GET /api/admin/comms/outcomes/:journeyKey`
 * (server/routes/commsLetters.ts). Opens are not tracked, so none are shown.
 * Light-only, like every admin surface: fixed grays on fixed white.
 */
import { useEffect, useState } from "react";
import { STOP_LABELS } from "@shared/comms/journeySteps";
import { fetchOutcomes, type OutcomesAnswer } from "./lettersApi";
import { Trans, useLingui } from "@lingui/react/macro";

export default function JourneyOutcomes({ password, journeyKey, labels = {} }: { password: string; journeyKey: string; labels?: Record<string, string> }) {
  const { t } = useLingui();
  const [data, setData] = useState<OutcomesAnswer | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    fetchOutcomes(password, journeyKey)
      .then((answer) => {
        if (!live) return;
        if (answer.ok) setData(answer.body);
        else setError(answer.error);
      })
      .catch(() => {
        if (live) setError(t({ message: "The numbers could not be read just now.", context: "journey outcomes, when the numbers cannot be read" }));
      });
    return () => {
      live = false;
    };
  }, [password, journeyKey, t]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!data) return null;
  const any = data.steps.some((s) => s.sent > 0);
  const showNext = data.nextStepRule !== null;
  const showGoal = data.goals.length > 0;
  const windowDays = data.windowDays;
  const goalWords = data.goals.map((g) => STOP_LABELS[g].toLowerCase()).join(", or ");

  return (
    <section aria-label={t({ message: "What each email did", context: "JourneyOutcomes, aria-label" })}>
      <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500"><Trans context="JourneyOutcomes, h4">What each email did</Trans></h4>
      {!any ? (
        <p className="text-sm text-gray-500"><Trans context="JourneyOutcomes, p">Nothing from this journey has been sent yet.</Trans></p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="w-full min-w-[36rem] text-left text-sm text-gray-700">
            <thead className="bg-gray-50 text-xs text-gray-500">
              <tr>
                <th className="px-3 py-2 font-medium"><Trans context="JourneyOutcomes, th">Email</Trans></th>
                <th className="px-3 py-2 font-medium"><Trans context="JourneyOutcomes, th">Sent</Trans></th>
                <th className="px-3 py-2 font-medium"><Trans context="JourneyOutcomes, th">Delivered</Trans></th>
                <th className="px-3 py-2 font-medium"><Trans context="JourneyOutcomes, th">Bounced</Trans></th>
                <th className="px-3 py-2 font-medium"><Trans context="JourneyOutcomes, th">Said no after</Trans></th>
                <th className="px-3 py-2 font-medium"><Trans context="JourneyOutcomes, th">Said yes to a gathering</Trans></th>
                <th className="px-3 py-2 font-medium"><Trans context="JourneyOutcomes, th">Came</Trans></th>
                {showNext && <th className="px-3 py-2 font-medium"><Trans context="JourneyOutcomes, th">Took the first step</Trans></th>}
                {showGoal && <th className="px-3 py-2 font-medium"><Trans context="JourneyOutcomes, th">Reached the goal</Trans></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.steps.map((s) => (
                <tr key={s.stepKey}>
                  <td className="px-3 py-2 font-medium text-gray-900">{labels[s.stepKey] ?? s.stepKey}</td>
                  <td className="px-3 py-2">{s.sent}</td>
                  <td className="px-3 py-2">{s.delivered}</td>
                  <td className="px-3 py-2">{s.bounced}</td>
                  <td className="px-3 py-2">{s.unsubscribed}</td>
                  <td className="px-3 py-2">{s.rsvpd}</td>
                  <td className="px-3 py-2">{s.came}</td>
                  {showNext && <td className="px-3 py-2">{s.tookNextStep === null ? (s.sent ? t({ message: "Not measured", context: "journey outcomes, table cell: the first step cannot be measured for this email" }) : "0") : s.tookNextStep}</td>}
                  {showGoal && <td className="px-3 py-2">{s.reachedGoal}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-gray-500">
        {[
          t({ message: `Counted over the ${windowDays} days after each email.`, context: "journey outcomes, footnote: the counting window" }),
          showGoal ? t({ message: `The goal: ${goalWords}.`, context: "journey outcomes, footnote: what counts as reaching the goal" }) : "",
          showNext ? t({ message: "The first step is counted as it stands today.", context: "journey outcomes, footnote: how the first step is counted" }) : "",
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
    </section>
  );
}
