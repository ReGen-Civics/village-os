/**
 * EVERYONE'S PLAN FOR THE SEASON, on the Season tab of `/season` (season plans
 * RC1). It was the page `/season-plans` until the season fold (27 Nov 2026).
 *
 * Members only. The read behind it answers 401 to a signed-in guest (terms.read
 * opens at the member rung), and this panel says so in a sentence.
 *
 *   HOW MANY       how many have filed, and the planning window
 *   ONE CARD EACH  every present member, ordered by name and never by progress
 *                  (PlanCard)
 *   (The "Waiting on the village" filter left with the season fold: each card
 *   already names where its applications stand, and an application that waits
 *   reaches the people who answer it on its own: in the holder's "Waiting on
 *   you" on the profile and the Today strip, and as a ballot when it goes to a
 *   vote.)
 *   NOT PROPOSED   the members who hold a role now and have not proposed for
 *                  the season yet, by name with their roles (next-season
 *                  proposals, 7 Dec 2026)
 *   NOT FILED YET  the members who have not filed, by name (Rye, 2026-10-09)
 *
 * No terms and no money reach this panel. An application's terms are read on
 * its own page, which every chip links.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { CalendarDays } from "lucide-react";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { BreathingLoader } from "@/components/natural";
import ReadFailed from "./ReadFailed";
import PlanCard from "@/components/seasonPlans/PlanCard";
import {
  fetchVillage,
  type VillagePayload,
} from "@/components/seasonPlans/seasonPlansApi";
import {
  CARD,
  CHIP_SOFT,
  EYEBROW,
  H2,
  HINT,
  LINK_DOOR,
  TILE,
} from "@/components/journey/look";
import { civilDayWords } from "@shared/seasonPlans";

export const SEASON_PLANS_WORDS = {
  eyebrow: msg({ message: "Everyone's plans", context: "season, everyone's plans panel: small heading above the title" }),
  title: msg({ message: "The village's season", context: "season, everyone's plans panel: title" }),
  membersOnly: msg({ message: "Members read the village's season plans.", context: "season, everyone's plans panel: shown to a guest" }),
  membersOnlyLine: msg({
    message: "Each plan names the roles people hold and ask for, so this opens at the member rung.",
    context: "season, everyone's plans panel: why it is for members, shown to a guest",
  }),
  noSeason: msg({ message: "There is no season to plan yet.", context: "season, everyone's plans panel: no season is open" }),
  noSeasonLine: msg({ message: "Planning opens one moon before the next season starts.", context: "season, everyone's plans panel: when planning opens" }),
  filed: (n: number, of: number) => msg({ message: `${n} of ${of} have filed`, context: "season, everyone's plans panel: how many have filed their season" }),
  window: (opens: string, closes: string) => {
    const from = civilDayWords(opens);
    const to = civilDayWords(closes);
    return msg({ message: `Planning runs from ${from} to ${to}.`, context: "season, everyone's plans panel: the planning window, two dates" });
  },
  notFiled: msg({ message: "Not filed yet", context: "season, everyone's plans panel: heading over the members who have not filed" }),
  allFiled: msg({ message: "Everyone has filed.", context: "season, everyone's plans panel: when nobody is left" }),
};

export default function VillagePlans() {
  const { t } = useLingui();
  const [data, setData] = useState<VillagePayload | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "members" | "error">(
    "loading"
  );
  const [error, setError] = useState("");

  const [tries, setTries] = useState(0);
  useEffect(() => {
    let alive = true;
    void fetchVillage().then(answer => {
      if (!alive) return;
      if (answer.ok) {
        setData(answer.data);
        setState("ready");
      } else if (answer.status === 401) setState("members");
      else {
        setError(answer.error);
        setState("error");
      }
    });
    return () => {
      alive = false;
    };
  }, [tries]);

  const head = (
    <>
      <p className={EYEBROW}>{i18n._(SEASON_PLANS_WORDS.eyebrow)}</p>
      <h2 id="everyone-h" className={`${H2} mt-1`}>
        {i18n._(SEASON_PLANS_WORDS.title)}
      </h2>
    </>
  );

  // Loading, a guest (401) and no season to plan all draw the panel's head and one line under it.
  const quiet = (line: ReactNode) => (
    <section aria-labelledby="everyone-h" className={CARD}>
      {head}
      {line}
    </section>
  );
  if (state === "loading")
    return quiet(
      <div className="flex justify-center py-10">
        <BreathingLoader
          label={t({
            message: "Reading the village's plans",
            context: "SeasonPlans, label",
          })}
        />
      </div>
    );
  if (state === "members")
    return quiet(
      <p className="mt-2 font-semibold text-foreground">
        {i18n._(SEASON_PLANS_WORDS.membersOnly)}{" "}
        <span className="font-normal text-muted-foreground">
          {i18n._(SEASON_PLANS_WORDS.membersOnlyLine)}
        </span>
      </p>
    );
  if (state === "error" || !data) {
    return (
      <ReadFailed
        message={error}
        onRetry={() => {
          setState("loading");
          setTries(n => n + 1);
        }}
      />
    );
  }
  if (!data.season)
    return quiet(
      <p className="mt-2 font-semibold text-foreground">
        {i18n._(SEASON_PLANS_WORDS.noSeason)}{" "}
        <span className="font-normal text-muted-foreground">
          {i18n._(SEASON_PLANS_WORDS.noSeasonLine)}
        </span>
      </p>
    );

  const people = data.people ?? [];
  const holderCount = data.holderCount ?? 0;
  const proposedCount = data.proposedCount ?? 0;
  const notProposed = data.notProposed ?? [];
  return (
    <section aria-labelledby="everyone-h" className={`${CARD} space-y-5`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>{head}</div>
        <span className={CHIP_SOFT} data-plans-filed="">
          {i18n._(SEASON_PLANS_WORDS.filed(data.filedCount, data.memberCount))}
        </span>
      </div>
      {data.window && (
        <p className={`${HINT} inline-flex items-center gap-1.5`}>
          <CalendarDays className="size-4" aria-hidden="true" />
          {i18n._(SEASON_PLANS_WORDS.window(data.window.opensOn, data.window.closesOn))}
        </p>
      )}

      {people.length > 0 && (
        <ul className="grid gap-4 lg:grid-cols-2">
          {people.map(card => (
            <li key={card.userId}>
              <PlanCard card={card} headingLevel={3} bare />
            </li>
          ))}
        </ul>
      )}

      {holderCount > 0 && (
        <div
          aria-labelledby="sp-not-proposed"
          role="group"
          className={TILE}
          data-plans-proposed=""
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="sp-not-proposed" className="font-semibold text-foreground">
              {t({
                message: "Holds a role, has not proposed yet",
                context:
                  "SeasonPlans, heading of the role holders who have not proposed",
              })}
            </h3>
            <span className={CHIP_SOFT}>
              {t({
                message: `${proposedCount} of ${holderCount} role holders have proposed for this season`,
                context: "SeasonPlans, count of role holders who have proposed",
              })}
            </span>
          </div>
          <p className={`${HINT} mt-1`}>
            {t({
              message:
                "A role proposal for this season, or a filed plan handing every role back, counts as an answer.",
              context: "SeasonPlans, what counts as having proposed",
            })}
          </p>
          {notProposed.length === 0 ? (
            <p className={`${HINT} mt-1`}>
              {t({
                message: "Every role holder has proposed.",
                context: "SeasonPlans, when every role holder has proposed",
              })}
            </p>
          ) : (
            <ul className="mt-2 text-foreground">
              {notProposed.map(p => (
                <li key={p.userId}>
                  {p.handle ? (
                    <Link
                      href={`/profile/${encodeURIComponent(p.handle)}`}
                      className={LINK_DOOR}
                    >
                      {p.name}
                    </Link>
                  ) : (
                    p.name
                  )}
                  {p.roles.length > 0 && (
                    <span className="text-muted-foreground">
                      {": "}
                      {p.roles.join(", ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div aria-labelledby="sp-not-filed" role="group" className={TILE}>
        <h3 id="sp-not-filed" className="font-semibold text-foreground">
          {i18n._(SEASON_PLANS_WORDS.notFiled)}
        </h3>
        {data.notFiled.length === 0 ? (
          <p className={`${HINT} mt-1`}>{i18n._(SEASON_PLANS_WORDS.allFiled)}</p>
        ) : (
          <ul className="mt-2 flex flex-wrap items-center gap-x-4 text-foreground">
            {data.notFiled.map(p => (
              <li key={p.userId}>
                {p.handle ? (
                  <Link
                    href={`/profile/${encodeURIComponent(p.handle)}`}
                    className={LINK_DOOR}
                  >
                    {p.name}
                  </Link>
                ) : (
                  p.name
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
