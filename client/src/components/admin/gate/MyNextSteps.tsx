/**
 * MY NEXT STEPS (the steward for people and onboarding, 14 Dec 2026: "another screen built that's showing all the next
 * steps for me to do for all open candidates for me to work through"). Two lists, earliest step first in each: what is due
 * from this reader NOW, the same applications the board counts as "your move", then the ones where somebody else moves
 * first, saying who, with what the reader does after. Each act links straight to where it is done on that page.
 *
 * It reads one door (`GET /api/governance/applications/next-steps`, server/lib/applicantOnboarding.ts `nextStepsFor`),
 * which asks each application's own walkthrough rules and marks nothing read. A first name, the roles and the step: never
 * a note, a score or a contact.
 */
import "./gate.css";
import { useCallback, useEffect, useState, type MouseEvent } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { TRACK, type TrackStage } from "@shared/applicantOnboarding";
import { MY_ACT_ANCHOR, WAITING_ACT_ANCHOR } from "@shared/myNextStep";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { gameFetch } from "@/lib/gameApi";
import { myStepWords } from "@/components/openProposal/myStepWords";
import { shortRole } from "./CompactCard";
import { myRowOf, type MyRow } from "./MoveOn";
import { waitingWords } from "./waitingWords";

export interface NextStepsRow extends MyRow {
  ref: string;
  firstName: string;
  roles: string[];
  stage: TrackStage;
}

/** The served rows, keeping only well-formed ones. PURE. */
export function rowsOf(body: unknown): NextStepsRow[] | null {
  const rows = (body as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(rows)) return null;
  return rows.flatMap((r: any) => {
    const mine = myRowOf(r);
    return mine && typeof r.ref === "string" && (TRACK as readonly unknown[]).includes(r.stage)
      ? [{ ...mine, ref: r.ref, firstName: String(r.firstName ?? ""), roles: Array.isArray(r.roles) ? r.roles.map(String) : [], stage: r.stage as TrackStage }]
      : [];
  });
}

export default function MyNextSteps({ onOpenView }: { onOpenView?: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const { t } = useLingui();
  const stageWords = useTrackStageWords();
  const [rows, setRows] = useState<NextStepsRow[] | null | "failed">(null);
  const load = useCallback(async () => {
    try {
      const res = await gameFetch("/api/governance/applications/next-steps", { cache: "no-store" });
      setRows(res.ok ? (rowsOf(await res.json().catch(() => null)) ?? "failed") : "failed");
    } catch {
      setRows("failed");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  /** The application's page at the act: opened in place, or in a new tab with a modifier, as a card's door does. */
  const doorTo = (ref: string, anchor: string) => ({
    href: `${viewAddress("gate", "application", { id: ref })}#${anchor}`,
    onClick: (e: MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenView || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      onOpenView("application", { id: ref });
      // The page draws, then the act's place is brought into view.
      window.setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ block: "start" }), 600);
    },
  });

  const nameOf = (r: NextStepsRow) => r.firstName || t({ message: "An applicant", context: "admin gate, my next steps: an applicant with no name given" });
  /** Who moves first on a row with nothing due from this reader. */
  const firstMover = (r: NextStepsRow): string => {
    const first = nameOf(r);
    if (r.acts.includes("send_to_circle")) return t({ message: `${first} sends it on when they are ready, or you can for them:`, context: "admin gate, my next steps: the applicant sends their proposal to the circle, and the reader may do it for them, before that act" });
    if (r.waits === "day" && r.turn !== "ahead") return t({ message: "This role's review has not opened yet. Then:", context: "admin gate, my next steps: why nothing is due yet, before what the reader does after" });
    if (r.waits === "day") return t({ message: "The call is booked and still to come. Then:", context: "admin gate, my next steps: why nothing is due yet, before what the reader does after" });
    if (r.waits === "circle") return t({ message: "The circle is reading it. Then:", context: "admin gate, my next steps: why nothing is due yet, before what the reader does after" });
    if (r.waits === "applicant")
      return r.turn === "books"
        ? t({ message: `${first} books a time to talk first. Then:`, context: "admin gate, my next steps: why nothing is due yet, before what the reader does after" })
        : t({ message: `${first} moves first. Then:`, context: "admin gate, my next steps: why nothing is due yet, before what the reader does after" });
    return t({ message: "Somebody else on the team moves first. Then:", context: "admin gate, my next steps: why nothing is due yet, before what the reader does after" });
  };
  const listOf = (list: NextStepsRow[], due: boolean) => (
    <ol className="gate-my-steps" data-gate-my-steps-list={due ? "due" : "later"}>
      {list.map((r) => (
        <li key={r.ref} className="gate-card" data-gate-my-steps-row={r.ref}>
          <p className="gate-card-line">
            <strong className="gate-card-name">{nameOf(r)}</strong>
            {" · "}
            {stageWords[r.stage]}
            {r.roles.length ? ` · ${r.roles.map(shortRole).join(", ")}` : ""}
          </p>
          {due ? null : <p className="gate-card-line" data-gate-my-steps-first={r.waits}>{firstMover(r)}</p>}
          <ul className="gate-my-steps-acts">
            {due
              ? r.waiting.map((a) => (
                  <li key={a} className="gate-card-line gate-your-step" data-gate-my-step={a}>
                    <a className="gate-open" {...doorTo(r.ref, WAITING_ACT_ANCHOR[a])}>{waitingWords(a, r.scoreRole)}</a>
                  </li>
                ))
              : r.acts.map((a) => (
                  <li key={a} className="gate-card-line" data-gate-my-step={a}>
                    <a className="gate-open" {...doorTo(r.ref, MY_ACT_ANCHOR[a])}>{myStepWords(a, r.scoreRole)}</a>
                  </li>
                ))}
          </ul>
        </li>
      ))}
    </ol>
  );
  const ready = Array.isArray(rows) ? rows : [];
  const due = ready.filter((r) => r.waiting.length > 0);
  const later = ready.filter((r) => r.waiting.length === 0);

  return (
    // A plain column: the kanban's own grid stood here, and drew the heading, the words and the list side by side.
    <section className="gate-path" aria-labelledby="gate-my-steps-title" data-gate-my-steps="">
      <h3 id="gate-my-steps-title" className="gate-role">{t({ message: "My next steps", context: "admin gate, the screen of every act waiting on you across open applications" })}</h3>
      <p className="gate-lede">
        {t({ message: "What waits on you now, earliest step first. Each line opens the application where it is done.", context: "admin gate, my next steps: what the screen holds" })}
      </p>
      {rows === null ? (
        <p className="gate-note" role="status"><Trans context="admin gate, my next steps loading">Reading what waits on you…</Trans></p>
      ) : rows === "failed" ? (
        <p className="gate-note" role="alert">
          <Trans context="admin gate, my next steps did not load">Your next steps did not load.</Trans>{" "}
          <button type="button" className="gate-retry" onClick={() => void load()}><Trans context="admin gate, try loading again">Try again</Trans></button>
        </p>
      ) : (
        <>
          {due.length ? listOf(due, true) : <p className="gate-note" data-gate-my-steps-empty=""><Trans context="admin gate, my next steps: nothing waits on you">Nothing waits on you now.</Trans></p>}
          {later.length ? (
            <>
              <h4 className="gate-role gate-my-steps-later">{t({ message: "Somebody else moves first", context: "admin gate, my next steps: the heading over the applications where the reader's own step comes later" })}</h4>
              {listOf(later, false)}
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
