/**
 * One member's season plan, as the village reads it (season plans RC1).
 *
 * Drawn on the village page and on a member's profile. It carries what the
 * server sends and nothing else: seat names, where each application stands
 * (linking its own page, where members read its terms), the member's aim, the
 * goals they serve with how each helps, their seasonal goals, this moon's
 * quest pips and their measures in words. No
 * money and no terms ever reach this card.
 */
import type { ReactNode } from "react";
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n as appI18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { useConsentHeadings } from "@/components/roleProposal/consentWords";
import { civilDayWords, questPipsWords } from "@shared/seasonPlans";
import type {
  PlanApplication,
  PlanCard as PlanCardData,
} from "./seasonPlansApi";
import { EYEBROW, TILE } from "@/components/journey/look";
import { live } from "@/components/seasonPlaces/liveWords";

const PLAN_CARD_MSGS = {
  filed: msg({ message: "Filed", context: "season plan card: filed" }),
  notFiled: msg({ message: "Not filed yet", context: "season plan card: not filed" }),
  sent: msg({ message: "Proposal sent", context: "season plan card: no plan filed, and a role asked for" }),
  changed: msg({ message: "Has changes not filed yet", context: "season plan card: changed" }),
  holds: msg({ message: "Holds", context: "season plan card: holds" }),
  handsBack: msg({ message: "Hands back", context: "season plan card: hands back" }),
  applied: msg({ message: "Asked the village", context: "season plan card: applied" }),
  aim: msg({ message: "Aim", context: "season plan card: aim" }),
  serves: msg({ message: "Serves", context: "season plan card: serves" }),
  howItHelps: msg({ message: "How it helps", context: "season plan card: how it helps" }),
  seasonalGoals: msg({ message: "Seasonal goals", context: "season plan card: seasonal goals" }),
  doneWhen: msg({ message: "Done when", context: "season plan card: done when" }),
  thisMoon: msg({ message: "This moon", context: "season plan card: this moon" }),
  measures: msg({ message: "Measures", context: "season plan card: measures" }),
  noRoles: msg({ message: "No roles yet.", context: "season plan card: no roles" }),
};

export const PLAN_CARD_WORDS = live(PLAN_CARD_MSGS, appI18n);

/** Quest pips: filled to the quests done, outlined to the most agreed. */
export function QuestPips({
  done,
  min,
  max,
}: {
  done: number;
  min: number | null;
  max: number | null;
}) {
  const goal = max ?? min ?? 0;
  const count = Math.min(12, Math.max(goal, done));
  if (count === 0)
    return (
      <span className="text-sm text-muted-foreground">
        {questPipsWords(done, min, max)}
      </span>
    );
  return (
    <span
      role="img"
      aria-label={questPipsWords(done, min, max)}
      className="inline-flex flex-wrap items-center gap-1"
    >
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={`inline-block h-3 w-3 rounded-full border-2 ${i < done ? "border-notice bg-notice" : "border-border bg-transparent"}`}
        />
      ))}
    </span>
  );
}

/** An application's chip: its seats and where it stands, linking its page. */
export function ApplicationChip({ app }: { app: PlanApplication }) {
  return (
    <span className="inline-flex flex-col gap-0.5">
      <Link
        href={app.href}
        className="inline-flex min-h-11 items-center rounded-full border border-notice/60 bg-notice/10 px-3 text-sm font-medium text-notice hover:bg-notice/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {app.seats.map(s => s.name).join(", ")}: {app.statusWords}
      </Link>
      {app.consent && app.status === "awaiting-holder" && (
        <ConsentLine consent={app.consent} />
      )}
    </span>
  );
}

/**
 * Where the circle's consent stands on a role proposal, under its chip, so a circle meeting reads which proposals
 * wait and where each stands: the state and the counts, never a name or a reason (next-season proposals, 7 Dec 2026).
 */
function ConsentLine({
  consent,
}: {
  consent: NonNullable<PlanApplication["consent"]>;
}) {
  const { t } = useLingui();
  const headings = useConsentHeadings();
  const asked = consent.asked;
  const consented = consent.consented;
  const objected = consent.objected;
  return (
    <span
      className="px-3 text-xs text-muted-foreground"
      data-consent-line={consent.state}
    >
      {headings.states[consent.state]}
      {asked > 0 &&
        `. ${t({ message: `${consented} of ${asked} consented, ${objected} objected`, context: "season roster, a role proposal's consent counts" })}`}
    </span>
  );
}

function Chip({
  children,
  tone = "stone",
}: {
  children: ReactNode;
  tone?: "stone" | "amber";
}) {
  return (
    <span
      className={`inline-flex min-h-7 items-center rounded-full px-3 text-sm ${tone === "amber" ? "border border-notice/70 bg-notice/10 text-foreground" : "border border-border bg-card text-foreground"}`}
    >
      {children}
    </span>
  );
}

/**
 * The card's own frame. `bare` is for a list of cards inside one panel (the Season tab's everyone's plans): in light
 * mode it drops its frame, so its tiles are not three levels deep, and a rule above it separates one person from the
 * next. Everywhere else (a member's profile) the card keeps its frame in both modes (QA round 3).
 */
const FRAMED =
  "rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5";
const BARE =
  "border-t border-border pt-4 text-card-foreground [[data-mode=dark]_&]:rounded-xl [[data-mode=dark]_&]:border [[data-mode=dark]_&]:bg-card [[data-mode=dark]_&]:p-4";

export default function PlanCard({
  card,
  headingLevel = 3,
  bare = false,
}: {
  card: PlanCardData;
  headingLevel?: 2 | 3;
  bare?: boolean;
}) {
  const H = headingLevel === 2 ? "h2" : "h3";
  // A server before the player card sends only `servesGoal`.
  const served = card.servesGoals?.length
    ? card.servesGoals
    : card.servesGoal
      ? [{ goal: card.servesGoal, howItHelps: null }]
      : [];
  const seasonal = card.seasonalGoals ?? [];
  return (
    <article
      className={bare ? BARE : FRAMED}
      data-plan-card={bare ? "bare" : "framed"}
      aria-labelledby={`plan-${card.userId}`}
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <H
          id={`plan-${card.userId}`}
          className="font-display text-lg font-bold text-foreground"
        >
          {card.handle ? (
            <Link
              href={`/profile/${encodeURIComponent(card.handle)}`}
              className="hover:text-notice hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {card.name}
            </Link>
          ) : (
            card.name
          )}
        </H>
        <span
          className={`text-sm font-semibold ${card.filed || card.sent ? "text-open" : "text-muted-foreground"}`}
        >
          {card.filed
            ? `${PLAN_CARD_WORDS.filed}${card.filedOn ? ` ${civilDayWords(card.filedOn)}` : ""}`
            : card.sent
              ? PLAN_CARD_WORDS.sent
              : PLAN_CARD_WORDS.notFiled}
        </span>
      </header>

      <dl className="mt-3 space-y-3 text-sm">
        <div className={TILE}>
          <dt className={EYEBROW}>{PLAN_CARD_WORDS.holds}</dt>
          <dd className="mt-2 flex flex-wrap gap-1.5">
            {card.seats.length ? (
              card.seats.map(s => <Chip key={s.id}>{s.name}</Chip>)
            ) : (
              <span className="text-muted-foreground">
                {PLAN_CARD_WORDS.noRoles}
              </span>
            )}
          </dd>
        </div>
        {card.handingBack.length > 0 && (
          <div>
            <dt className={EYEBROW}>{PLAN_CARD_WORDS.handsBack}</dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">
              {card.handingBack.map(s => (
                <Chip key={s.id} tone="amber">
                  {s.name}
                </Chip>
              ))}
            </dd>
          </div>
        )}
        {card.applications.length > 0 && (
          <div>
            <dt className={EYEBROW}>{PLAN_CARD_WORDS.applied}</dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">
              {card.applications.map(a => (
                <ApplicationChip key={a.id} app={a} />
              ))}
            </dd>
          </div>
        )}
        {card.aim && (
          <div className={TILE}>
            <dt className={EYEBROW}>{PLAN_CARD_WORDS.aim}</dt>
            <dd className="mt-1 whitespace-pre-wrap font-display text-lg leading-snug text-foreground">
              {card.aim}
            </dd>
          </div>
        )}
        {served.length > 0 && (
          <div className={TILE}>
            <dt className={EYEBROW}>{PLAN_CARD_WORDS.serves}</dt>
            <dd>
              <ul className="mt-1 space-y-1.5" data-testid="plan-serves">
                {served.map(g => (
                  <li key={g.goal}>
                    <p className="text-foreground">{g.goal}</p>
                    {g.howItHelps && (
                      <p className="text-muted-foreground">
                        {PLAN_CARD_WORDS.howItHelps}: {g.howItHelps}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {seasonal.length > 0 && (
          <div>
            <dt className={EYEBROW}>{PLAN_CARD_WORDS.seasonalGoals}</dt>
            <dd>
              <ul
                className="mt-1 list-disc space-y-1 pl-5 text-foreground"
                data-testid="plan-seasonal"
              >
                {seasonal.map((g, i) => (
                  <li key={i}>
                    {g.title}
                    {g.doneWhen ? (
                      <span className="block text-muted-foreground">
                        {PLAN_CARD_WORDS.doneWhen}: {g.doneWhen}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        <div>
          <dt className={EYEBROW}>{PLAN_CARD_WORDS.thisMoon}</dt>
          <dd className="mt-1">
            <QuestPips
              done={card.questsThisMoon.done}
              min={card.questsThisMoon.min}
              max={card.questsThisMoon.max}
            />
          </dd>
        </div>
        {card.measures.length > 0 && (
          <div>
            <dt className={EYEBROW}>{PLAN_CARD_WORDS.measures}</dt>
            <dd>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-foreground">
                {card.measures.map((m, i) => (
                  <li key={i}>
                    {m.measure}
                    {m.target ? (
                      <span className="text-muted-foreground">
                        : {m.target}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
      {card.changedSinceFiling && (
        <p className="mt-3 text-xs text-muted-foreground">
          {PLAN_CARD_WORDS.changed}
        </p>
      )}
    </article>
  );
}
