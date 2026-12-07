/**
 * THE SMALL WORDS AND MARKS THE FIRE'S BOARD AND ITS OPEN CARD SHARE (FixesView.tsx, FixCard.tsx): the kind as a word,
 * the lane as a word beside a mark whose shape differs too (never colour alone), where accepted work stands, and the one
 * way the board opens another Admin address. In the Fire's own chunk.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import type { JudgeLane } from "@shared/fixDesk";
import type { WatchNote } from "@shared/fixDeskWatch";
import type { FixRow } from "./fixesModel";

/** What a card says after a press: true of the route's answer, kept by the board so it survives the reload. */
export interface Said {
  ok: boolean;
  text: string;
}

/** Open an address inside Admin through Admin's own address handling, as Today does (TodayView.tsx `useOpen`). */
export function openInAdmin(address: string): void {
  window.history.pushState({}, "", address);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** A dial's card in the Greenhouse's dials (`?tab=variables` is served by that view in the garden, and opens the old tab outside it). */
export const DIAL_DOOR = (key: string): string => `/admin?tab=variables&variable=${encodeURIComponent(key)}`;

/**
 * THE WATCH'S WARNING in plain words (docs/FIX_DESK_SPEC.md 7c): the job keeps the page and the two counts as data, and
 * the sentence is made here, in the reader's language.
 */
export function WatchWords({ watch }: { watch: WatchNote }) {
  const page = watch.page;
  const after = watch.after;
  const before = watch.before;
  return (
    <Trans context="the Fire, fixes board: a live fix's page had more errors in people's browsers after it went live, with both counts">
      Since this fix went live, the page {page} has had {after} errors in people's browsers. In the two days before it had {before}. Someone should look.
    </Trans>
  );
}

/** The kind as a word. */
export function KindWord({ kind }: { kind: string }) {
  const { t } = useLingui();
  const word =
    kind === "bug"
      ? t({ message: "Something broke", context: "the Fire, fixes board: the kind of a report, a bug" })
      : kind === "idea"
        ? t({ message: "An idea", context: "the Fire, fixes board: the kind of a report, an idea" })
        : t({ message: "How it felt", context: "the Fire, fixes board: the kind of a report, feedback" });
  return (
    <span className="fx-kind" data-fixes-kind={kind}>
      {word}
    </span>
  );
}

/** The lane as a word beside a mark whose SHAPE differs too (a circle, a diamond, a square), so colour is never alone. */
export function LaneMark({ lane }: { lane: JudgeLane | null }) {
  const { t } = useLingui();
  const word: Record<JudgeLane, string> = {
    green: t({ message: "Green: small and clear", context: "the Fire, fixes board: the green lane" }),
    yellow: t({ message: "Yellow: needs a press", context: "the Fire, fixes board: the yellow lane" }),
    red: t({ message: "Red: a founder decides", context: "the Fire, fixes board: the red lane" }),
  };
  return (
    <span className="fx-lane" data-lane={lane ?? "none"}>
      <span className="fx-lane-mark" aria-hidden="true" />
      {lane ? word[lane] : t({ message: "Not judged", context: "the Fire, fixes board: a report with no lane" })}
    </span>
  );
}

/** Where accepted work stands, in words: queued, taken by a builder, in review with its pull request, came back. */
export function WorkLine({ row }: { row: Pick<FixRow, "workState" | "workRef"> }) {
  const ref = row.workRef ?? "";
  switch (row.workState) {
    case "queued":
      return <span className="fx-face-line"><Trans context="the Fire, fixes board: work state queued">Waiting for a builder</Trans></span>;
    case "claimed":
      return <span className="fx-face-line"><Trans context="the Fire, fixes board: work state claimed">A builder took it</Trans></span>;
    case "in_review":
      return <span className="fx-face-line">{ref ? <Trans context="the Fire, fixes board: work state in review, with the pull request">In review: {ref}</Trans> : <Trans context="the Fire, fixes board: work state in review">In review</Trans>}</span>;
    case "reopened":
      return <span className="fx-face-line fx-face-back"><Trans context="the Fire, fixes board: work state reopened">Came back: the reporter says it is not fixed</Trans></span>;
    case "gave_up":
      return <span className="fx-face-line fx-face-back"><Trans context="the Fire, fixes board: work state gave up">A builder gave it up</Trans></span>;
    case "live":
      return <span className="fx-face-line"><Trans context="the Fire, fixes board: work state live">Live</Trans></span>;
    default:
      return null;
  }
}
