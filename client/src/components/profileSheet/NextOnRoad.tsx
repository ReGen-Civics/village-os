/**
 * YOUR NEXT STEP, ON TODAY (the journey pass, 8 Dec 2026). With the tabs at the top, the path's one next step lived on
 * the Road tab only, so a member with nothing waiting opened Today and read "Nothing waits on you" with no step at all.
 * The house rule is one next step, always visible: this is that step, said once, in the path's own words
 * (shared/yourPath.ts `sayPath`), with the path's own button and a door to the Road for the rest of it.
 *
 * ON A PHONE IT STANDS ABOVE THE PLATE (the lead, 9 Dec 2026, Q73: the step first on a phone). The page draws it twice:
 * `place="phone"` above the plate, below the two-column width, and `place="wide"` beside it in the quest log from `lg`
 * up. Only one shows at a time, and each carries its own heading id.
 *
 * It draws only when the step is the reader's own to take, or one of ours in their first days: on the day somebody is
 * welcomed, the welcome is what the day holds. An applicant's step is their application's, which the card above it
 * (ApplicationNextCard) already says with its own buttons, so a step into /application-status draws nothing.
 */
import { useLingui } from "@lingui/react/macro";
import { ArrowRight } from "lucide-react";
import NextAct from "@/components/path/NextAct";
import { sayPath } from "@shared/yourPath";
import type { PathView } from "@/lib/usePath";
import { EYEBROW } from "@/components/journey/look";
import { LINK } from "@/components/profileDash/dashUi";

/** Whether Today says this step. The quest log under it asks too: with a step above, nothing ELSE waits. */
export const saysNextStep = (path: PathView | null): path is PathView =>
  !!path?.step.href && (path.whose === "yours" || path.state === "first-days") && !path.step.href.startsWith("/application-status");

export default function NextOnRoad({ path, onRoad, place = "wide" }: { path: PathView | null; onRoad: () => void; place?: "phone" | "wide" }) {
  const { t, i18n } = useLingui();
  if (!saysNextStep(path)) return null;
  const said = sayPath(path, i18n.locale);
  const heading = place === "phone" ? "next-on-road-phone-h" : "next-on-road-h";
  return (
    <section aria-labelledby={heading} className={`${place === "phone" ? "mt-6 lg:hidden" : "hidden lg:block"} rounded-2xl border border-dash-edge bg-card p-5 shadow-sm sm:p-6`} data-next-on-road={path.state} data-place={place}>
      <p className={EYEBROW}>{path.whose === "yours" ? t({ message: "Your next step", context: "profile Today: the path's one next step, above the quest log" }) : said.whose}</p>
      <h2 id={heading} className="mt-1 font-display text-xl text-foreground sm:text-2xl">
        {said.step}
      </h2>
      {said.after ? <p className="mt-2 text-muted-foreground" data-path-after="">{said.after}</p> : null}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <NextAct state={path.state} href={path.step.href} />
        <button type="button" onClick={onRoad} className={`${LINK} inline-flex min-h-11 items-center gap-1.5`}>
          {t({ message: "See your road", context: "profile Today: the door from the next step to the Road tab" })}
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
