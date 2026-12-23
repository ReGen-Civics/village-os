/**
 * THE HEAD OF THE BOARD, split from Board.tsx, which is full. It is short, because the people are what the page is for
 * (the coordinator, 23 Dec 2026, on a founder's desktop with four people in the Gate and none of them on the screen):
 *
 *   - the title and the total, then "12 in review · 3 your move · 4 decided";
 *   - ONE row of tools: My next steps, How the board works as a quiet word, and the download in a small menu at its end;
 *   - the explanation, closed until somebody presses for it and then as they left it, on this device.
 *
 * "Your move" is counted only when what is due from the reader loaded (shared/myNextStep.ts `waitingOf`). When it did not,
 * the line leaves it out and says so with Try again: a quiet zero would read as nothing to do.
 */
import "./gate.css";
import { useId, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { storedText, writeStored } from "@/lib/safeStorage";
import ApplicantsDownload from "./ApplicantsDownload";
import type { Door } from "./cardDoor";

/** Whether this reader left the explanation open, on this device. */
const HOW_KEY = "gate-board-how";

export default function BoardHead({ total, counts, desk, stepsRead, decidedRead, onRetry, nextSteps, token }: {
  total: number;
  counts: { review: number; yours: number; decided: number };
  /** The tabs that hold applications (Roles and Ventures); the others count nothing here. */
  desk: boolean;
  /** Whether what is due from the reader, and the decided proposals, loaded. */
  stepsRead: boolean;
  decidedRead: boolean;
  onRetry: () => void;
  nextSteps: Door;
  token: string;
}) {
  const { t } = useLingui();
  const [how, setHow] = useState(() => storedText("local", HOW_KEY) === "1");
  const id = useId();
  const turn = () => {
    writeStored("local", HOW_KEY, how ? "0" : "1");
    setHow(!how);
  };
  return (
    <>
      <div className="gate-head">
        <h3 id="gate-board-title" className="gate-title">
          <Trans context="admin gate board, the title">Everyone proposing</Trans>{" "}
          <span className="gate-total" data-gate-total={total}>{t({ message: `${total} in all`, context: "admin gate board, the total of applicants beside the title" })}</span>
        </h3>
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
        <div className="gate-tools" data-gate-tools="">
          <a className="gate-open" {...nextSteps} data-gate-my-steps-link="">{t({ message: "My next steps", context: "admin gate, the screen of every act waiting on you across open applications" })}</a>
          <button type="button" className="gate-quiet" aria-expanded={how} aria-controls={id} onClick={turn} data-gate-how="">
            <Trans context="admin gate board, the folded explanation's summary">How the board works</Trans>
          </button>
          <ApplicantsDownload token={token} />
        </div>
      </div>
      {how ? (
        <div id={id} className="gate-how" data-gate-explain="">
          <p className="gate-lede"><Trans context="admin gate board, the lede: the order is people's votes, and no software scores anyone">Cards are ordered by people's votes: anyone who sees them can vote a card up or down, so the team knows which to look at first. A vote only sorts; it moves nobody and sends nothing. Cards with the same votes stand in the order they arrived. No software scores, ranks or votes on anyone.</Trans></p>
          <p className="gate-lede"><Trans context="admin gate board, the second lede: how to move a card, with the offline move">The kanban shows every card in the column of its step. Drag a card to the next step, or straight to Agreement when the steps before were done offline, or use its Move to menu. Every move asks once before anything happens, and dragging never changes a card's place in the votes' order.</Trans></p>
        </div>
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
