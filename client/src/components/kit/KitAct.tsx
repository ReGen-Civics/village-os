/**
 * AN ACT AND WHAT IT DOES (PASS-2, 28 Nov 2026: "What this does" and "Who is told" stay above every act that sends,
 * moves value, lets someone in or cannot be undone, in full. For an everyday act that can be undone, the same facts are
 * one line under the button, with "more" to open the full panel).
 *
 * THE KIND OF ACT DECIDES THE FORM, never the caller's taste:
 * - "sends", "lets-in", "cannot-undo": the full panel above the button, always. These kinds take no one-line summary at
 *   all, so a sending act cannot be given the short form.
 * - "moves-value": what it does in full, then its SLIP, which carries who is told, whether it can be undone and the
 *   press itself (KitSlip.tsx). The type requires the slip, and without one nothing of the act is drawn.
 * - "everyday": the button, one line under it, and "more" to open the full panel.
 *
 * Words and facts come in as props. Nothing is fetched.
 */
import { useId, useState, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitSlip, type KitSlipProps } from "./KitSlip";
import "./kit.css";

/** The kinds of act. */
export const ACT_KINDS = ["sends", "moves-value", "lets-in", "cannot-undo", "everyday"] as const;
export type ActKind = (typeof ACT_KINDS)[number];

/** The acts whose consequences stand in full, above the press. */
export type WeightyKind = Exclude<ActKind, "everyday">;

/** Whether this kind of act shows its consequences in full, above the press. */
export function showsInFull(kind: ActKind): kind is WeightyKind {
  return kind !== "everyday";
}

/** Whether this kind of act must carry a slip. */
export function needsSlip(kind: ActKind): kind is "moves-value" {
  return kind === "moves-value";
}

export interface KitTellsProps {
  /** What this does, said plainly with its consequence. */
  does: ReactNode;
  /** Who is told: a sentence, or one line per person or group. Left out, the panel says only what it does. */
  told?: ReactNode | string[];
  id?: string;
  className?: string;
}

/** The consequence panel: "What this does" and "Who is told", side by side from 40rem. */
export function KitTells({ does, told, id, className = "" }: KitTellsProps) {
  const { t } = useLingui();
  return (
    <dl id={id} data-kit-tells="" data-single={told === undefined ? "" : undefined} className={`kit-tells ${className}`}>
      <div>
        <dt>{t({ message: "What this does", context: "shared kit, the consequence panel" })}</dt>
        <dd>{does}</dd>
      </div>
      {told !== undefined ? (
        <div>
          <dt>{t({ message: "Who is told", context: "shared kit, the consequence panel" })}</dt>
          <dd>
            {Array.isArray(told) ? (
              <ul>
                {told.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : (
              told
            )}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

/** An act that moves value: what it does, and its slip, which holds the press. */
export interface MovesValueAct {
  kind: "moves-value";
  does: ReactNode;
  slip: KitSlipProps;
  className?: string;
}

/** An act that sends, lets someone in or cannot be undone: the full panel, and no one-line form. */
export interface WeightyAct {
  kind: "sends" | "lets-in" | "cannot-undo";
  does: ReactNode;
  told: ReactNode | string[];
  /** The act itself: its button, named for what it does. */
  children: ReactNode;
  className?: string;
}

/** An everyday act that can be undone: one line under the button, "more" opens the full panel. */
export interface EverydayAct {
  kind: "everyday";
  does: ReactNode;
  told: ReactNode | string[];
  /** The same facts in one line. */
  line: ReactNode;
  children: ReactNode;
  className?: string;
}

export type KitActProps = MovesValueAct | WeightyAct | EverydayAct;

export function KitAct(props: KitActProps) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { kind, does, className = "" } = props;

  if (needsSlip(kind)) {
    const slip = (props as Partial<MovesValueAct>).slip;
    // An act that moves value and has no slip is not drawn: no press reaches the page.
    if (!slip) return <div data-kit-act={kind} data-kit-act-held="" hidden />;
    return (
      <div data-kit-act={kind} className={`kit-act ${className}`}>
        <KitTells does={does} />
        <KitSlip {...slip} />
      </div>
    );
  }

  const { told, children } = props as WeightyAct | EverydayAct;
  if (showsInFull(kind)) {
    return (
      <div data-kit-act={kind} className={`kit-act ${className}`}>
        <KitTells does={does} told={told} />
        <div className="kit-acts">{children}</div>
      </div>
    );
  }

  const line = (props as EverydayAct).line;
  return (
    <div data-kit-act={kind} className={`kit-act ${className}`}>
      <div className="kit-acts">{children}</div>
      <p className="kit-oneline">
        {line}{" "}
        <button type="button" onClick={() => setOpen((was) => !was)} aria-expanded={open} aria-controls={panelId} className="kit-more">
          {open
            ? t({ message: "less", context: "shared kit, closes the full consequence panel under an everyday act" })
            : t({ message: "more", context: "shared kit, opens the full consequence panel under an everyday act" })}
        </button>
      </p>
      {open ? <KitTells id={panelId} does={does} told={told} /> : null}
    </div>
  );
}
