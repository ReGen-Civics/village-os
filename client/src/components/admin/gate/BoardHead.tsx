/**
 * THE HEAD OF THE BOARD, split from Board.tsx, which is full: "12 in review · 3 your move · 4 decided".
 *
 * "Your move" is counted only when what is due from the reader loaded (shared/myNextStep.ts `waitingOf`). When it did not,
 * the line leaves it out and says so with Try again: a quiet zero would read as nothing to do.
 */
import "./gate.css";
import { Trans, useLingui } from "@lingui/react/macro";

export function CountLine({ counts, desk, stepsRead, decidedRead, onRetry }: {
  counts: { review: number; yours: number; decided: number };
  /** The tabs that hold applications (Roles and Ventures); the others count nothing here. */
  desk: boolean;
  /** Whether what is due from the reader, and the decided proposals, loaded. */
  stepsRead: boolean;
  decidedRead: boolean;
  onRetry: () => void;
}) {
  const { t } = useLingui();
  return (
    <>
      {desk ? (
        <p className="gate-count-line" data-gate-count-line="">
          <span data-gate-count-review={counts.review}>{t({ message: `${counts.review} in review`, context: "admin gate board, the count line: cards still in review" })}</span>
          {stepsRead ? (
            <>
              {" · "}
              <span data-gate-count-yours={counts.yours}>{t({ message: `${counts.yours} your move`, context: "admin gate board, the count line: cards whose next act is the reader's" })}</span>
            </>
          ) : null}
          {decidedRead ? (
            <>
              {" · "}
              <span data-gate-count-decided={counts.decided}>{t({ message: `${counts.decided} decided`, context: "admin gate board, the count line: decided cards still on the board" })}</span>
            </>
          ) : null}
        </p>
      ) : null}
      {stepsRead ? null : (
        <p className="gate-note" role="alert" data-gate-steps-failed="">
          <Trans context="admin gate board, what is due from the reader did not load">What waits on you did not load, so no card here says it is your move.</Trans>{" "}
          <button type="button" className="gate-retry" onClick={onRetry}><Trans context="admin gate board, retry">Try again</Trans></button>
        </p>
      )}
    </>
  );
}
