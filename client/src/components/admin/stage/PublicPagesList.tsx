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
import { SWITCHABLE_PAGES, brochurePathServed, isMemberDoor } from "@shared/brochure";
import { BTN_SECONDARY, EYEBROW, HINT, TILE } from "@/components/journey/look";
import ShowAsk from "./ShowAsk";
import type { StorySwitches } from "./useStorySwitches";
import type { StageWords } from "./stageWords";

export interface PublicPagesListProps {
  words: StageWords;
  switches: StorySwitches;
  onOpenTab: (tab: string) => void;
}

type Asking = { path: string; kind: "page" | "letter" } | null;

export default function PublicPagesList({ words, switches, onOpenTab }: PublicPagesListProps) {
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

      <div className={`${TILE} flex flex-col gap-2`} data-stage-front-door={state.enabled ? "home" : "welcome"}>
        <p className="text-sm font-semibold text-foreground">{w.frontDoor}</p>
        <p className={HINT}>{state.enabled ? w.arriveHome : w.arriveWelcome}</p>
        <div>
          <button type="button" className={BTN_SECONDARY} onClick={() => onOpenTab("pages")}>{w.library}</button>
        </div>
      </div>

      <ul className="flex flex-col gap-2">
        {SWITCHABLE_PAGES.map((path) => {
          const served = brochurePathServed(state, path);
          const ownOff = state.hidden.includes(path);
          const door = isMemberDoor(path);
          const opened = door && (state.open ?? []).includes(path);
          const word = served ? w.showing : ownOff ? w.hidden : w.offRest;
          const line = served ? (door && !state.enabled ? w.letterOpenLine : w.openLine) : ownOff ? w.hiddenLine : w.offLine;
          const name = words.pageName(path);
          return (
            <li key={path} className={`${TILE} flex flex-col gap-2`} data-stage-page={path} data-stage-page-state={served ? "showing" : ownOff ? "hidden" : "off"}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 text-base font-semibold text-foreground">
                  {name} <span className="text-sm font-normal text-muted-foreground">{word}</span>
                </p>
                {ownOff ? (
                  <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => (state.enabled ? setAsking({ path, kind: "page" }) : void send(path, { pages: { [path]: true } }))}>
                    {w.showPage}
                  </button>
                ) : (
                  <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void send(path, { pages: { [path]: false } })}>
                    {w.hidePage}
                  </button>
                )}
              </div>
              <p className={HINT}>{line}</p>
              {!ownOff && served && state.enabled ? <p className={HINT}>{w.hidePageLine}</p> : null}
              {door && !ownOff && !state.enabled ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className={HINT}>{w.letterQuestion}</p>
                  {opened ? (
                    <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void send(path, { open: { [path]: false } })}>{w.letterClose}</button>
                  ) : (
                    <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => setAsking({ path, kind: "letter" })}>{w.letterShow}</button>
                  )}
                </div>
              ) : null}
              {saved?.at === path ? <p role="status" className="text-sm text-foreground">{brochurePathServed(saved.state, path) ? w.nowShowing(name) : w.nowHidden(name)}</p> : null}
              {error?.at === path && !asking ? <p role="alert" className="text-sm text-destructive">{words.story.refused(error.text)}</p> : null}
            </li>
          );
        })}
      </ul>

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
