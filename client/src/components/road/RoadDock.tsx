/**
 * THE GUIDE'S SLOT ON THE ROAD: the one thing to do now, and the door to her.
 *
 * The frame lane's guide dock takes this slot when it lands, and reads the same
 * one thing (`oneThing`). Until then this holds it: the stone to stand on and
 * what holds the vote back there, said in the sheet's voice, with the launch
 * guide a press away. It names facts the road read and nothing else, and it
 * claims no act a person has to press.
 */
import { lazy, Suspense, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_SECONDARY, HINT, LINK } from "@/components/journey/look";
import { roadStonePath } from "@shared/roadStones";
import type { RoadView } from "@shared/roadView";
import type { RoadWords } from "./roadWords";

const LaunchGuide = lazy(() => import("@/components/journey/LaunchGuide").then((m) => ({ default: m.LaunchGuide })));

export default function RoadDock({ view, words }: { view: RoadView | null; words: RoadWords }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  return (
    <aside className="flex flex-col gap-3 p-4" aria-label={t({ message: "Your guide", context: "road to launch, the guide's slot" })} data-road-dock="">
      {view ? (
        <>
          <p className="m-0 text-base text-foreground" data-road-one-thing="">
            {words.oneThing(view)}
          </p>
          {view.current ? (
            <Link href={roadStonePath(view.current)} className={LINK}>
              {t({ message: `Open ${words.name(view.current)}`, context: "road to launch, the guide's door to the stone to stand on" })}
            </Link>
          ) : null}
        </>
      ) : (
        <p className={HINT}>
          <Trans context="road to launch, the guide's slot while the road is read">Reading the road.</Trans>
        </p>
      )}
      <button type="button" className={BTN_SECONDARY} onClick={() => setOpen(true)} data-road-guide="">
        <Trans context="road to launch, open the launch guide">Ask the guide</Trans>
      </button>
      {open ? (
        <Suspense fallback={null}>
          <LaunchGuide open={open} onClose={() => setOpen(false)} launched={!!view?.vote.carried} />
        </Suspense>
      ) : null}
    </aside>
  );
}
