/**
 * MY NEXT STEPS (the steward for people and onboarding, 14 Dec 2026: "another screen built that's showing all the next
 * steps for me to do for all open candidates for me to work through"). Every open application with an act waiting on
 * this reader, earliest step first, each act a link straight to where it is done on that application's page.
 *
 * It reads one door (`GET /api/governance/applications/next-steps`, server/lib/applicantOnboarding.ts `nextStepsFor`),
 * which asks each application's own walkthrough rules and marks nothing read. A first name, the roles and the step: never
 * a note, a score or a contact.
 */
import "./gate.css";
import { useCallback, useEffect, useState, type MouseEvent } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { TRACK, type TrackStage } from "@shared/applicantOnboarding";
import { MY_ACT_ANCHOR, type MyAct } from "@shared/myNextStep";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { gameFetch } from "@/lib/gameApi";
import { myStepWords } from "@/components/openProposal/myStepWords";
import { shortRole } from "./CompactCard";

export interface NextStepsRow {
  ref: string;
  firstName: string;
  roles: string[];
  stage: TrackStage;
  acts: MyAct[];
  scoreRole: string | null;
}

/** The served rows, keeping only well-formed ones. PURE. */
export function rowsOf(body: unknown): NextStepsRow[] | null {
  const rows = (body as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(rows)) return null;
  return rows.flatMap((r: any) =>
    r && typeof r.ref === "string" && Array.isArray(r.acts) && (TRACK as readonly unknown[]).includes(r.stage)
      ? [{ ref: r.ref, firstName: String(r.firstName ?? ""), roles: Array.isArray(r.roles) ? r.roles.map(String) : [], stage: r.stage as TrackStage, acts: r.acts as MyAct[], scoreRole: typeof r.scoreRole === "string" ? r.scoreRole : null }]
      : [],
  );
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
  const doorTo = (ref: string, act: MyAct) => ({
    href: `${viewAddress("gate", "application", { id: ref })}#${MY_ACT_ANCHOR[act]}`,
    onClick: (e: MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenView || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      onOpenView("application", { id: ref });
      // The page draws, then the act's place is brought into view.
      window.setTimeout(() => document.getElementById(MY_ACT_ANCHOR[act])?.scrollIntoView({ block: "start" }), 600);
    },
  });

  return (
    <section className="flex flex-col gap-3" aria-labelledby="gate-my-steps-title" data-gate-my-steps="">
      <h3 id="gate-my-steps-title" className="gate-role">{t({ message: "My next steps", context: "admin gate, the screen of every act waiting on you across open applications" })}</h3>
      <p className="gate-lede">
        {t({ message: "Every open application with something waiting on you, earliest step first. Each line opens the application where it is done.", context: "admin gate, my next steps: what the screen holds" })}
      </p>
      {rows === null ? (
        <p className="gate-note" role="status"><Trans context="admin gate, my next steps loading">Reading what waits on you…</Trans></p>
      ) : rows === "failed" ? (
        <p className="gate-note" role="alert">
          <Trans context="admin gate, my next steps did not load">Your next steps did not load.</Trans>{" "}
          <button type="button" className="gate-retry" onClick={() => void load()}><Trans context="admin gate, try loading again">Try again</Trans></button>
        </p>
      ) : rows.length === 0 ? (
        <p className="gate-note" data-gate-my-steps-empty=""><Trans context="admin gate, my next steps: nothing waits on you">Nothing waits on you now.</Trans></p>
      ) : (
        <ol className="gate-my-steps">
          {rows.map((r) => (
            <li key={r.ref} className="gate-card" data-gate-my-steps-row={r.ref}>
              <p className="gate-card-line">
                <strong className="gate-card-name">{r.firstName || t({ message: "An applicant", context: "admin gate, my next steps: an applicant with no name given" })}</strong>
                {" · "}
                {stageWords[r.stage]}
                {r.roles.length ? ` · ${r.roles.map(shortRole).join(", ")}` : ""}
              </p>
              <ul className="gate-my-steps-acts">
                {r.acts.map((a) => (
                  <li key={a} className="gate-card-line gate-your-step" data-gate-my-step={a}>
                    <a className="gate-open" {...doorTo(r.ref, a)}>{myStepWords(a, r.scoreRole)}</a>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
