/**
 * THE SLIP: the receipt drawn with every act that moves value (PASS-2; the Store's needs, 28 Nov 2026).
 *
 * It says, plainly and exactly, before the press:
 *   1. what moves: each line an exact amount with its unit, and a total per currency or token (never one sum across
 *      them), or the "no value moves" form for an act that only promises or sets;
 *   2. from where to where, per line: a person (face or initials), an account by its name, or a place outside the app
 *      (a bank transfer the app only records);
 *   3. who is told: each person by name and face, the notice's own words, how many notices; or nobody;
 *   4. whether it can be undone: yes, no, or corrected only by a new line. When it cannot, the press opens a second,
 *      named confirmation, and Escape or Back cancels it;
 *   5. the power used, and any second signer;
 *   6. its inputs: a reason through the kit's text box (voice on) only where the route keeps one, plain fields with no
 *      voice for a reference, a date, a figure or a key. The press waits for the required ones and names the act with
 *      its figure ("Record CHF 1,240.00 paid to Ada");
 * and after the press:
 *   7. the record read back from the caller (`readBack`), never "done" from the press alone. A refusal shows the
 *      server's own words and keeps the slip open with its inputs; a failed read-back says so, with Read again;
 *   8. "Asked for by {source}, {date}", only when the server's answer carries that record;
 *   9. on a phone the press sits in the thumb dock above the panel's foot bar (inside a KitPage).
 *
 * The figures come in as minor units with their unit and are written with the app's own formatters. It imports
 * nothing under components/admin/, so a member page may use it. Nothing is fetched: the caller hands in `onAct` and
 * `readBack`.
 */
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatMoneyMinor } from "@/i18n/format";
import { formatTokenGrouped } from "@/lib/tokenAmount";
import { KitFace } from "./KitPieces";
import { useKitDock, useWide } from "./KitPage";
import { KitTextBox } from "./textBox";
import "./kit.css";

/** What an amount is counted in. */
export type SlipUnit = { kind: "money"; currency: string } | { kind: "token"; name: string; decimals: number };

/** Who or what holds value at one end of a line. */
export type SlipHolder =
  | { kind: "person"; name: string; src?: string | null }
  /** An account by its name: "The village treasury", "Ada's role account", "Minted new". */
  | { kind: "account"; name: string }
  /** Outside the app: a bank transfer the app only records ("Ada's bank account"). */
  | { kind: "outside"; name: string };

export interface SlipMove {
  from: SlipHolder;
  to: SlipHolder;
  /** In minor units (cents, or the token's smallest unit). */
  amount: number;
  unit: SlipUnit;
  /** What the line is for ("The garden Quest's reward"). */
  what?: ReactNode;
}

/** The lines that move, or the plain words of an act that moves none ("No value moves. This sets the price."). */
export type SlipMoves = { lines: SlipMove[] } | { none: ReactNode };

export interface SlipPerson {
  name: string;
  src?: string | null;
}

/** Who is told: the people, the notice's exact words as the route sends them, and how many notices. Or nobody. */
export type SlipTold = { people: SlipPerson[]; notice: { title: string; body: string }; count: ReactNode } | { nobody: true };

/** Whether it can be undone. "no" carries the words of the second confirmation ("Record this transfer. It cannot be undone."). */
export type SlipUndo = { kind: "yes"; how?: ReactNode } | { kind: "no"; confirm: string } | { kind: "new-line" };

/** The power used ("As holder of role.pay"), a second signer ("A second Treasurer or a steward signs, or the village decides"), and what waits. */
export interface SlipPower {
  power: ReactNode;
  second?: ReactNode;
  waiting?: ReactNode;
}

/** An input inside the slip. A reason only where the route keeps one; plain fields never take voice. */
export type SlipField =
  | { kind: "reason"; key: string; label: string; required?: boolean }
  | { kind: "plain"; key: string; label: string; type?: "text" | "date" | "number"; inputMode?: "text" | "numeric" | "decimal"; required?: boolean };

export interface SlipRecordRow {
  /** The ledger's transaction id, where the row has one. */
  id?: string;
  label: ReactNode;
  amount?: ReactNode;
}

/** What was written, read back from the server. */
export interface SlipRecord {
  rows: SlipRecordRow[];
  note?: ReactNode;
  /** Present only when the server's answer carries who asked for it. */
  askedFor?: { source: ReactNode; date: ReactNode };
}

/** The server's answer to the press: a refusal carries its own words. */
export type SlipActResult = { ok: true } | { ok: false; said: string };

export interface KitSlipProps {
  /** The slip's heading ("Paying Ada for the kitchen moon"). */
  title: ReactNode;
  moves: SlipMoves;
  told: SlipTold;
  undo: SlipUndo;
  power?: SlipPower;
  fields?: SlipField[];
  /** The press, naming the act with its figure. A function gets the inputs as typed. */
  actLabel: string | ((values: Record<string, string>) => string);
  /** Makes the act. A refusal returns the server's words. */
  onAct: (values: Record<string, string>) => Promise<SlipActResult>;
  /** Reads back what was written. */
  readBack: () => Promise<SlipRecord>;
  /** Who asked for it, when the server's answer already carries it before the press. */
  askedFor?: { source: ReactNode; date: ReactNode };
  /** Given, the slip draws a Close button in its head, and Escape at the ready stage calls it. */
  onClose?: () => void;
  className?: string;
}

/** An amount written with its unit, by the app's own formatters. */
export function slipFigure(amount: number, unit: SlipUnit): string {
  return unit.kind === "money" ? formatMoneyMinor(amount, unit.currency) : `${formatTokenGrouped(amount, unit.decimals)} ${unit.name}`;
}

/** One total per currency or token, in the order each first appears. Never one sum across units. */
export function slipTotals(lines: SlipMove[]): Array<{ unit: SlipUnit; amount: number }> {
  const byUnit = new Map<string, { unit: SlipUnit; amount: number }>();
  for (const line of lines) {
    const key = line.unit.kind === "money" ? `money:${line.unit.currency.toUpperCase()}` : `token:${line.unit.name}`;
    const was = byUnit.get(key);
    if (was) was.amount += line.amount;
    else byUnit.set(key, { unit: line.unit, amount: line.amount });
  }
  return Array.from(byUnit.values());
}

function Holder({ holder }: { holder: SlipHolder }) {
  const { t } = useLingui();
  if (holder.kind === "person")
    return (
      <span className="kit-slip-holder">
        <KitFace name={holder.name} src={holder.src} size={22} />
        {holder.name}
      </span>
    );
  if (holder.kind === "outside") {
    const name = holder.name;
    return (
      <span className="kit-slip-holder" data-outside="">
        {t({ message: `${name}, outside the app`, context: "shared kit, the slip: a holder outside the app, such as a bank account the app only records" })}
      </span>
    );
  }
  return <span className="kit-slip-holder">{holder.name}</span>;
}

type Stage = { at: "ready" } | { at: "confirming" } | { at: "sending" } | { at: "refused"; said: string } | { at: "reading" } | { at: "unread" } | { at: "written"; record: SlipRecord };

export function KitSlip({ title, moves, told, undo, power, fields = [], actLabel, onAct, readBack, askedFor, onClose, className = "" }: KitSlipProps) {
  const { t } = useLingui();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, ""])));
  const [stage, setStage] = useState<Stage>({ at: "ready" });
  const dock = useKitDock();
  const wide = useWide();

  const filled = fields.every((f) => !f.required || (values[f.key] ?? "").trim().length > 0);
  const label = typeof actLabel === "function" ? actLabel(values) : actLabel;
  const busy = stage.at === "sending" || stage.at === "reading";
  const done = stage.at === "written" || stage.at === "unread";

  const read = async () => {
    setStage({ at: "reading" });
    try {
      setStage({ at: "written", record: await readBack() });
    } catch {
      setStage({ at: "unread" });
    }
  };

  const act = async () => {
    setStage({ at: "sending" });
    let answer: SlipActResult;
    try {
      answer = await onAct(values);
    } catch {
      answer = { ok: false, said: t({ message: "This didn't go through. Try again.", context: "shared kit, the slip: the press failed with no words from the server" }) };
    }
    if (!answer.ok) {
      setStage({ at: "refused", said: answer.said });
      return;
    }
    await read();
  };

  const press = () => {
    if (!filled || busy || done) return;
    if (undo.kind === "no") setStage({ at: "confirming" });
    else void act();
  };

  // Escape: it cancels the second confirmation first, and only the next Escape (at the ready stage) closes the slip.
  useEffect(() => {
    const confirming = stage.at === "confirming";
    if (!confirming && !(stage.at === "ready" && onClose)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (confirming) setStage({ at: "ready" });
      else onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage.at, onClose]);

  const shownAskedFor = stage.at === "written" ? (stage.record.askedFor ?? askedFor) : askedFor;
  const asker = shownAskedFor?.source;
  const askedOn = shownAskedFor?.date;

  const undoLine =
    undo.kind === "yes"
      ? (undo.how ?? t({ message: "Yes, this can be undone.", context: "shared kit, the slip: can it be undone" }))
      : undo.kind === "no"
        ? t({ message: "No. This cannot be undone.", context: "shared kit, the slip: can it be undone" })
        : t({ message: "It is corrected only by a new line.", context: "shared kit, the slip: can it be undone" });

  const pressArea = done ? null : stage.at === "confirming" && undo.kind === "no" ? (
    <div className="kit-slip-confirm" role="group" aria-label={undo.confirm} data-kit-slip-confirm="">
      <p className="kit-text">{undo.confirm}</p>
      <div className="kit-acts">
        <button type="button" className="kit-press" data-tone="danger" onClick={() => void act()}>
          {undo.confirm}
        </button>
        <button type="button" className="kit-control" onClick={() => setStage({ at: "ready" })}>
          {t({ message: "Back", context: "shared kit, the slip: cancels the second confirmation" })}
        </button>
      </div>
    </div>
  ) : (
    <div className="kit-acts">
      <button type="button" className="kit-press" disabled={!filled || busy} aria-busy={busy || undefined} onClick={press} data-kit-slip-press="">
        {label}
      </button>
    </div>
  );

  return (
    <section data-kit-slip="" aria-label={typeof title === "string" ? title : undefined} className={`kit-slip ${className}`}>
      {onClose ? (
        <div className="kit-slip-top">
          <p className="kit-slip-head">{title}</p>
          <button type="button" className="kit-control" onClick={onClose} data-kit-slip-close="">
            {t({ message: "Close", context: "shared kit, the slip: closes the slip" })}
          </button>
        </div>
      ) : (
        <p className="kit-slip-head">{title}</p>
      )}

      <div className="kit-slip-part" data-kit-slip-part="moves">
        <span className="kit-slip-label">{t({ message: "What moves", context: "shared kit, the slip" })}</span>
        {"none" in moves ? (
          <p className="kit-text" data-kit-slip-none="">
            {moves.none}
          </p>
        ) : (
          <>
            {moves.lines.map((line, i) => (
              <div key={i} className="kit-slip-line" data-kit-slip-line="">
                <span className="kit-slip-way">
                  {line.what ? <span className="kit-slip-holder">{line.what}</span> : null}
                  <Holder holder={line.from} />
                  <span>{t({ message: "to", context: "shared kit, the slip: between where a line comes from and where it goes" })}</span>
                  <Holder holder={line.to} />
                </span>
                <span className="kit-slip-figure">{slipFigure(line.amount, line.unit)}</span>
              </div>
            ))}
            {slipTotals(moves.lines).map((total, i) => (
              <div key={`total-${i}`} className="kit-slip-total" data-kit-slip-total="">
                <span>{t({ message: "In all", context: "shared kit, the slip: the total for one currency or token" })}</span>
                <span>{slipFigure(total.amount, total.unit)}</span>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="kit-slip-part" data-kit-slip-part="told">
        <span className="kit-slip-label">{t({ message: "Who is told", context: "shared kit, the consequence panel" })}</span>
        {"nobody" in told ? (
          <p className="kit-text">{t({ message: "Nobody is told.", context: "shared kit, the slip" })}</p>
        ) : (
          <>
            <div className="kit-acts">
              {told.people.map((person) => (
                <span key={person.name} className="kit-slip-holder">
                  <KitFace name={person.name} src={person.src} size={22} />
                  {person.name}
                </span>
              ))}
            </div>
            <p className="kit-slip-notice" data-kit-slip-notice="">
              <strong>{told.notice.title}</strong>
              {told.notice.body}
            </p>
            <p className="kit-quiet">{told.count}</p>
          </>
        )}
      </div>

      <div className="kit-slip-part" data-kit-slip-part="undo">
        <span className="kit-slip-label">{t({ message: "Can it be undone", context: "shared kit, the slip" })}</span>
        <p className="kit-text">{undoLine}</p>
      </div>

      {power ? (
        <div className="kit-slip-part" data-kit-slip-part="power">
          <span className="kit-slip-label">{t({ message: "The power used", context: "shared kit, the slip" })}</span>
          <p className="kit-text">{power.power}</p>
          {power.second ? <p className="kit-quiet">{power.second}</p> : null}
          {power.waiting ? <p className="kit-quiet">{power.waiting}</p> : null}
        </div>
      ) : null}

      {shownAskedFor ? (
        <p className="kit-quiet" data-kit-slip-asked="">
          <Trans context="shared kit, the slip: who asked for this and when">
            Asked for by {asker}, {askedOn}
          </Trans>
        </p>
      ) : null}

      {fields.length && !done ? (
        <div className="kit-slip-part kit-slip-fields" data-kit-slip-part="fields">
          {fields.map((field) => {
            const id = `kit-slip-${field.key}`;
            const set = (v: string) => setValues((was) => ({ ...was, [field.key]: v }));
            return (
              <div key={field.key}>
                <label htmlFor={id} className="kit-label">
                  {field.label}
                </label>
                {field.kind === "reason" ? (
                  <KitTextBox id={id} value={values[field.key]} onChange={(e) => set(e.target.value)} required={field.required} disabled={busy} data-kit-reason="" />
                ) : (
                  <input /* textbox-ok: a slip's plain field takes no voice by the Store's rule (a bank reference, a date, a figure, a key) */
                    id={id}
                    type={field.type ?? "text"}
                    inputMode={field.inputMode}
                    autoComplete="off"
                    value={values[field.key]}
                    onChange={(e) => set(e.target.value)}
                    required={field.required}
                    disabled={busy}
                    data-kit-plain=""
                    className="kit-field"
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {stage.at === "refused" ? (
        <p className="kit-slip-said" role="alert" data-kit-slip-refused="">
          {stage.said}
        </p>
      ) : null}

      {stage.at === "written" ? (
        <div className="kit-slip-part" data-kit-slip-part="record" role="status">
          <span className="kit-slip-label">{t({ message: "Written", context: "shared kit, the slip: what the server wrote, read back" })}</span>
          <ul className="kit-slip-record">
            {stage.record.rows.map((row, i) => (
              <li key={row.id ?? i}>
                <span>{row.label}</span>
                {row.amount ? <span className="kit-slip-figure">{row.amount}</span> : null}
                {row.id ? <code>{row.id}</code> : null}
              </li>
            ))}
          </ul>
          {stage.record.note ? <p className="kit-quiet">{stage.record.note}</p> : null}
        </div>
      ) : null}

      {stage.at === "unread" ? (
        <div className="kit-slip-part" role="status" data-kit-slip-unread="">
          <p className="kit-text">{t({ message: "Sent. Its record could not be read back yet.", context: "shared kit, the slip: the act went through, the read-back failed" })}</p>
          <div className="kit-acts">
            <button type="button" className="kit-control" onClick={() => void read()}>
              {t({ message: "Read again", context: "shared kit, the slip: reads the record back again" })}
            </button>
          </div>
        </div>
      ) : null}

      {/* On a phone inside a KitPage, the press sits in the thumb dock above the panel's bar. */}
      {pressArea ? (dock && !wide ? createPortal(pressArea, dock) : pressArea) : null}
    </section>
  );
}
