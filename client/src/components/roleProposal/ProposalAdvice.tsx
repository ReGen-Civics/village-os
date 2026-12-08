/**
 * ADVICE ON A ROLE PROPOSAL (shared/proposalAskedRoles.ts, the lead, 7 Dec 2026).
 *
 * A village can name roles that advise on members' role proposals. Their holders are sent the proposal and leave
 * advice here, at `POST /api/governance/role-applications/:id/advice`. Advice is a comment: it is never an answer,
 * never counts toward consent and never blocks. The circle's consent stays in CircleConsent beside it.
 *
 *   the list   every piece of advice, oldest first, each signed with its author's advising roles, never a name;
 *              for the people the server gives it to (the candidate, the people asked, the deciders, advisers)
 *   the box    only while the server says `mayAdvise`
 *
 * Draws nothing when there is no advice and the reader may not advise.
 */
import { useId, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { ADVICE_MAX } from "@shared/proposalAskedRoles";
import { civilDayWords } from "@shared/seasonPlans";
import GrowingTextField from "@/components/form/GrowingTextField";
import { giveAdvice, type AdviceOut } from "./proposalApi";
import { H2, INPUT, LEDE, PANEL, SECONDARY } from "./parts";

export default function ProposalAdvice({
  applicationId,
  advice,
  mayAdvise,
  onAdvised,
}: {
  applicationId: string;
  advice: AdviceOut[] | null | undefined;
  mayAdvise: boolean;
  onAdvised?: () => void;
}) {
  const { t } = useLingui();
  const [list, setList] = useState<AdviceOut[]>(advice ?? []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const boxId = useId();
  const helpId = useId();
  const errorId = useId();
  if (!mayAdvise && list.length === 0) return null;

  const send = async () => {
    if (!text.trim()) {
      setError(t({ message: "Write your advice first.", context: "role proposal advice, empty box" }));
      return;
    }
    setBusy(true);
    setError("");
    const r = await giveAdvice(applicationId, text);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setList(r.data.advice);
    setText("");
    onAdvised?.();
  };

  return (
    <section className={PANEL} aria-labelledby={`${boxId}-h`} data-proposal-advice="">
      <h2 id={`${boxId}-h`} className={H2}>
        {t({ message: "Advice", context: "role proposal advice, heading" })}
      </h2>
      <p className={LEDE}>
        {t({
          message: "Advice is read by the circle and the member. It does not count toward consent.",
          context: "role proposal advice, what advice is",
        })}
      </p>
      {list.length > 0 && (
        <ul className="mt-3 space-y-3">
          {list.map((a, i) => {
            const roles = a.roles.join(", ");
            const day = civilDayWords(a.on);
            return (
              <li key={`${a.on}-${i}`} className="rounded-xl border border-border bg-muted p-3">
                <p className="whitespace-pre-wrap text-foreground">{a.text}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {roles ? t({ message: `${roles}, ${day}`, context: "role proposal advice, who advised by role and the day" }) : day}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {mayAdvise && (
        <div className="mt-4 space-y-2">
          <label htmlFor={boxId} className="font-semibold text-foreground">
            {t({ message: "Your advice", context: "role proposal advice, the box's label" })}
          </label>
          <GrowingTextField
            id={boxId}
            rows={3}
            maxLength={ADVICE_MAX}
            aria-describedby={`${helpId}${error ? ` ${errorId}` : ""}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className={INPUT}
          />
          <p id={helpId} className={LEDE}>
            {t({
              message: "Your role is sent this proposal to advise on. You do not consent or object.",
              context: "role proposal advice, the box's help",
            })}
          </p>
          {error && (
            <p id={errorId} role="alert" className="text-sm font-semibold text-destructive">
              {error}
            </p>
          )}
          <button type="button" className={SECONDARY} onClick={() => void send()} disabled={busy}>
            {t({ message: "Send advice", context: "role proposal advice, the button" })}
          </button>
        </div>
      )}
    </section>
  );
}
