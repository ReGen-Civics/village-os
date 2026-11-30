/**
 * THE STORY PAGES' MASTER SWITCH, said first (design STAGE.md 2.5; fixes C5 in the Stage).
 *
 * Off: "Show the story pages" opens the ask, which lists exactly what the server will start serving (whatWouldShow.ts)
 * and for whom. Only "Yes, show them to everyone" sends. This is the one press the Stage adds to an old path, on
 * purpose: one press makes up to sixteen pages public.
 * On: "Hide the story pages" runs at once, because it makes nothing public, with its consequence said beside it first.
 *
 * Scarlet never presses it (Q13): it is a person's alone, and nothing here is reachable by a key.
 */
import { useState } from "react";
import { KitAct } from "@/components/kit/KitAct";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/journey/look";
import ShowAsk from "./ShowAsk";
import StoryLine from "./StoryLine";
import { servedPages, shownOnTheirOwn } from "./storyState";
import type { StorySwitches } from "./useStorySwitches";
import { whatWouldShow } from "./whatWouldShow";
import type { StageWords } from "./stageWords";

export interface StorySwitchProps {
  words: StageWords;
  switches: StorySwitches;
  /** The investor page's gate, when known: the ask says what a visitor meets there. */
  gate: boolean | null;
}

export default function StorySwitch({ words, switches, gate }: StorySwitchProps) {
  const w = words.story;
  const [asking, setAsking] = useState(false);
  const { state, busy, error, saved, send } = switches;
  const on = state?.enabled ?? false;

  const show = async () => {
    if (await send("all", { enabled: true })) setAsking(false);
  };

  // Showing asks first (below); hiding is small and undone by showing again, so it runs at once with its one line.
  const action = state && !on ? (
    <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setAsking(true)} data-stage-switch="show">
      {w.show}
    </button>
  ) : null;
  const own = state && on ? shownOnTheirOwn(state).map((p) => words.pageName(p)).join(", ") : "";
  const hide = state && on ? (
    <KitAct kind="everyday" does={own ? w.hideLineOwn(own) : w.hideLine} told={[w.hideTold]} line={own ? w.hideOneLineOwn(own) : w.hideOneLine}>
      <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void send("all", { enabled: false })} data-stage-switch="hide">
        {w.hide}
      </button>
    </KitAct>
  ) : null;

  const ask = state && asking ? (() => {
    const will = whatWouldShow(state, { enabled: true });
    const pages = will.appear.filter((p) => p !== "/project-history");
    const stayHidden = state.hidden.map((p) => words.pageName(p));
    const lines = [
      ...(will.frontDoor === "home" ? [w.ask.home] : []),
      ...pages.map((p) => words.pageName(p)),
      ...(will.appear.includes("/project-history") ? [w.ask.board] : []),
    ];
    return (
      <ShowAsk
        title={w.ask.title}
        lead={w.ask.lead}
        lines={lines}
        told={w.ask.told}
        after={
          <div className="flex flex-col gap-1">
            <p>{w.ask.menus}</p>
            {gate === true && pages.includes("/investor") ? <p>{w.ask.gate}</p> : null}
            {stayHidden.length > 0 ? <p>{w.ask.stayHidden(stayHidden.length, stayHidden.join(", "))}</p> : null}
            {error?.at === "all" ? <p role="alert" className="text-destructive">{w.refused(error.text)}</p> : null}
          </div>
        }
        yes={w.ask.yes}
        no={w.ask.no}
        busy={busy}
        onYes={() => void show()}
        onNo={() => setAsking(false)}
      />
    );
  })() : null;

  return (
    <div className="flex min-w-0 flex-col gap-2" data-stage-story-switch="">
      <StoryLine words={words} action={action} />
      {hide}
      {saved?.at === "all" ? (
        <p role="status" className="text-base text-foreground">{saved.state.enabled ? w.shown(servedPages(saved.state).length) : w.hidden}</p>
      ) : null}
      {error?.at === "all" && !asking ? <p role="alert" className="text-base text-destructive">{w.refused(error.text)}</p> : null}
      {ask}
    </div>
  );
}
