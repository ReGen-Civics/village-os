/**
 * "HOW ROLES ARE GOING" ON THE BOARD (the lead, 2 Dec 2026: Role progress folds into the Gate's board, one place to see
 * where role proposals are, with nothing lost). A panel on the Roles tab, closed until a person opens it, never a third
 * view: the board keeps its two (Ranked and Kanban).
 *
 * It reads what the page /admin/role-progress reads, through the same parts (components/roleMeasures/progressParts.tsx):
 * how many stand at each stage right now, the season's key measures, the time at each stage, and each circle with its two
 * chains (applying, and holding the role). Counts only, no names.
 * The board's Circle filter scopes it. A circle no proposal stands in has no place in that filter, so the panel alone is
 * held to it: the one the address named, or one picked in the panel. The measures load only once the panel is open, in
 * a chunk of their own.
 */
import { lazy, Suspense, useEffect, useId, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";

const ProgressBody = lazy(() => import("./ProgressBody"));

export interface ProgressPanelProps {
  /** The board's Circle filter, or null while it shows every circle. */
  circleName: string | null;
  /** The circles with a proposal on the board, by name. */
  circleIds: ReadonlyMap<string, string>;
  /** The circle the address named, by id. */
  asked: string | null;
  /** Set the board's Circle filter; "" shows every circle. */
  onCircle: (name: string) => void;
  defaultOpen: boolean;
}

export default function ProgressPanel({ circleName, circleIds, asked, onCircle, defaultOpen }: ProgressPanelProps) {
  const { t } = useLingui();
  const [quiet, setQuiet] = useState(asked);
  useEffect(() => { if (circleName) setQuiet(null); }, [circleName]);
  const circleId = circleName ? (circleIds.get(circleName) ?? null) : quiet;
  const pick = (id: string | null) => {
    const name = Array.from(circleIds).find(([, at]) => at === id)?.[0] ?? "";
    onCircle(name);
    setQuiet(name ? null : id);
  };
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="gate-band gate-progress" data-gate-progress={open ? "open" : "closed"} aria-label={t({ message: "How roles are going", context: "admin gate board, the panel of role measures" })}>
      <button type="button" className="gate-retry" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} data-gate-progress-toggle="">
        {open ? (
          <Trans context="admin gate board, closes the panel of role measures">Hide how roles are going</Trans>
        ) : (
          <Trans context="admin gate board, opens the panel of role measures">How roles are going</Trans>
        )}
      </button>
      {open ? (
        <div id={id} className="mt-3 grid gap-4" data-gate-progress-body="">
          <Suspense fallback={<p className="gate-note">{t({ message: "Reading the measures.", context: "admin gate board, the panel loading" })}</p>}>
            <ProgressBody circleId={circleId} circleName={circleName} onCircle={pick} />
          </Suspense>
        </div>
      ) : null}
    </section>
  );
}
