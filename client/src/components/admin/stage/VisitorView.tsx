/**
 * SEE IT AS A VISITOR (design STAGE.md 2.4, step 4 of 5.3), as far as it can be had honestly today.
 *
 * A true signed-out drawing of a page needs the app to stop sending this person's sign-in from inside a frame, and the
 * one reader of that sign-in (`authToken`, client/src/lib/gameApi.ts) is in the file every visitor downloads first. That
 * is a change to every member's download, so it is not made here, and nothing here draws a page with the admin's own
 * session and calls it a visitor's view.
 *
 * What it gives instead is exact: for each address, what a reader who is not signed in gets now, by the shared rule
 * the server serves with (`brochurePathServed`), with each address as a link. The link opens as you, signed in, and the
 * page says so.
 */
import { SWITCHABLE_PAGES, brochurePathServed } from "@shared/brochure";
import { useLingui } from "@lingui/react/macro";
import { EYEBROW, HINT, LINK_DOOR } from "@/components/journey/look";
import type { StorySwitches } from "./useStorySwitches";
import type { StageWords } from "./stageWords";

export interface VisitorViewProps {
  words: StageWords;
  switches: StorySwitches;
  /** The investor page's gate, when known. */
  gate: boolean | null;
}

export default function VisitorView({ words, switches, gate }: VisitorViewProps) {
  const { t } = useLingui();
  const w = words.visitor;
  const { state } = switches;
  if (!state) return null;
  /*
   * WHY A PAGE IS NOT THERE, in the words the switches use (admin phone pass, 7 Dec 2026). Every closed row said
   * "not found", which read like a fault. A visitor does meet the not-found page there; the row says what put it
   * there: the page's own switch, or the story pages being off.
   */
  const closed = (path: string) =>
    state.hidden.includes(path)
      ? t({ message: "hidden by its own switch", context: "stage, the visitor view: a page a visitor cannot open because its own switch is off" })
      : t({ message: "hidden with the story pages", context: "stage, the visitor view: a page a visitor cannot open because the story pages are off" });
  const rows: { path: string; name: string; gets: string; open: boolean }[] = [
    { path: "/", name: w.frontDoor, gets: state.enabled ? w.home : w.welcome, open: true },
    ...SWITCHABLE_PAGES.map((path) => {
      const open = brochurePathServed(state, path);
      const gets = !open ? closed(path) : path === "/investor" && gate === true ? w.investorGated : w.opens;
      return { path, name: words.pageName(path), gets, open };
    }),
    { path: "/project-history", name: words.board.name, gets: brochurePathServed(state, "/project-history") ? w.boardDoor : closed("/project-history"), open: brochurePathServed(state, "/project-history") },
  ];
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:p-6" data-stage-visitor="">
      <p className={EYEBROW}>{w.eyebrow}</p>
      <h3 className="font-display text-2xl leading-tight text-foreground">{w.heading}</h3>
      <p className="text-base leading-relaxed text-muted-foreground">{w.lede}</p>
      <p className={HINT}>{w.notAFrame}</p>
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.path} className="flex flex-col gap-0.5 border-b border-border py-2" data-stage-visitor-row={r.path} data-stage-visitor-gets={r.open ? "opens" : "not-found"}>
            <p className="min-w-0 text-base text-foreground">
              <span className="font-semibold">{r.name}</span> <span className="text-sm text-muted-foreground">{r.gets}</span>
            </p>
            <a href={r.path} target="_blank" rel="noopener noreferrer" className={`${LINK_DOOR} self-start text-sm`} aria-label={w.openNamed(r.name)}>{w.openAsYou}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}
