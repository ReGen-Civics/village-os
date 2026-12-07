/**
 * WHAT A VISITOR CAN OPEN: every story page in the menu's order, with where it stands and its own switch, each saying
 * before the press what it changes and for whom (design STAGE.md 2.3 and 2.5; fixes D6 in the Stage: read from the
 * config every page reads).
 *
 *   Showing, story pages on    "Hide this page" runs at once; its line says what goes.
 *   Hidden by its own switch   "Show this page" asks once, because it makes the page public.
 *   Off with the rest          the page's own switch still works and asks nothing: nothing changes for visitors now.
 *   The Love Letter            members always read it; showing it to visitors while the rest are off asks once.
 *
 * The front door is the first row: which page a visitor arrives at now, and a door to its words in the Library.
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { ChevronDown } from "lucide-react";
import { SWITCHABLE_PAGES, brochurePathServed, isMemberDoor } from "@shared/brochure";
import { BTN_SECONDARY, EYEBROW, HINT } from "@/components/journey/look";
import ShowAsk from "./ShowAsk";
import { shownOnTheirOwn } from "./storyState";
import type { StorySwitches } from "./useStorySwitches";
import type { StageWords } from "./stageWords";

export interface PublicPagesListProps {
  words: StageWords;
  switches: StorySwitches;
  onOpenTab: (tab: string) => void;
}

type Asking = { path: string; kind: "page" | "letter" } | null;

export default function PublicPagesList({ words, switches, onOpenTab }: PublicPagesListProps) {
  const { t } = useLingui();
  const w = words.list;
  const { state, busy, error, saved, send } = switches;
  const [asking, setAsking] = useState<Asking>(null);
  if (!state) return null;

  const yes = async () => {
    if (!asking) return;
    const ok = asking.kind === "page" ? await send(asking.path, { pages: { [asking.path]: true } }) : await send(asking.path, { open: { [asking.path]: true } });
    if (ok) setAsking(null);
  };

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:p-6" aria-labelledby="stage-public-pages" data-stage-public-pages="">
      <p className={EYEBROW}>{w.eyebrow}</p>
      <h4 id="stage-public-pages" className="text-base font-semibold text-foreground">{w.heading}</h4>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3" data-stage-front-door={state.enabled ? "home" : "welcome"}>
        <p className="min-w-0 text-base text-foreground">
          <span className="font-semibold">{w.frontDoor}</span> <span className="text-sm text-muted-foreground">{state.enabled ? w.arriveHome : w.arriveWelcome}</span>
        </p>
        <button type="button" className={BTN_SECONDARY} onClick={() => onOpenTab("pages")}>{w.library}</button>
      </div>

      {/* What the states and the acts mean, said once for every row. */}
      <p className={HINT} data-stage-list-meaning="">{state.enabled ? w.meaningOn : shownOnTheirOwn(state).length > 0 ? w.meaningOffOwn : w.meaningOff}</p>

      {/*
        WHILE THE STORY PAGES ARE OFF THE LIST FOLDS (admin phone pass, 7 Dec 2026): every row then read "Off with the
        rest" over the same button, eighteen times. Its switches still work inside; with the story pages on it stays
        open, where each row says something different.
      */}
      <details key={state.enabled ? "on" : "off"} open={state.enabled} className="group" data-stage-pages-fold="">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
          {t({ message: "Each page on its own", context: "stage, the fold holding every story page's own switch" })}
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
      <ul className="flex flex-col">
        {SWITCHABLE_PAGES.map((path) => {
          const served = brochurePathServed(state, path);
          const ownOff = state.hidden.includes(path);
          const door = isMemberDoor(path);
          const opened = door && (state.open ?? []).includes(path);
          const word = served ? (door && !state.enabled ? w.showingVisitors : w.showing) : ownOff ? w.hidden : w.offRest;
          const name = words.pageName(path);
          // With the story pages off a page's own switch changes only what will show when they come on, and says so.
          const act = ownOff
            ? { label: state.enabled ? w.showPage : w.includeLater, press: () => (state.enabled ? setAsking({ path, kind: "page" }) : void send(path, { pages: { [path]: true } })) }
            : { label: state.enabled ? w.hidePage : w.leaveOutLater, press: () => void send(path, { pages: { [path]: false } }) };
          return (
            <li key={path} className="flex flex-col gap-1 border-b border-border py-2" data-stage-page={path} data-stage-page-state={served ? "showing" : ownOff ? "hidden" : "off"}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 text-base text-foreground">
                  <span className="font-semibold">{name}</span> <span className="text-sm text-muted-foreground" data-stage-page-word="">{word}</span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {door && !ownOff && !state.enabled ? (
                    opened ? (
                      <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void send(path, { open: { [path]: false } })}>{w.letterClose}</button>
                    ) : (
                      <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => setAsking({ path, kind: "letter" })}>{w.letterShow}</button>
                    )
                  ) : null}
                  <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={act.press} data-stage-page-act="">{act.label}</button>
                </div>
              </div>
              {door && !ownOff && !state.enabled ? <p className={HINT}>{w.letterQuestion}</p> : null}
              {saved?.at === path ? <p role="status" className="text-sm text-foreground">{brochurePathServed(saved.state, path) ? w.nowShowing(name) : saved.state.hidden.includes(path) ? w.nowHidden(name) : w.nowLater(name)}</p> : null}
              {error?.at === path && !asking ? <p role="alert" className="text-sm text-destructive">{words.story.refused(error.text)}</p> : null}
            </li>
          );
        })}
      </ul>
      </details>

      {asking ? (
        <ShowAsk
          title={asking.kind === "page" ? w.ask.page(words.pageName(asking.path)) : w.ask.letter(words.pageName(asking.path))}
          lines={[asking.kind === "page" ? w.ask.pageLine : w.ask.letterLine]}
          told={asking.kind === "page" ? words.story.ask.told : w.ask.letterTold}
          after={error?.at === asking.path ? <p role="alert" className="text-destructive">{words.story.refused(error.text)}</p> : undefined}
          yes={w.ask.yes}
          no={w.ask.no}
          busy={busy}
          onYes={() => void yes()}
          onNo={() => setAsking(null)}
        />
      ) : null}
    </section>
  );
}
