/**
 * THE CROWDPOOL ROOM: MONEY IN'S STEWARD ACTS (lane ECON; `server/routes/crowdpoolMoneyIn.ts`).
 *
 * Cash and goods reach the ledger through money in: each such delivery carries its record (`moneyInId`). On a record:
 *   - DECLINE, before it is signed off: the second key's no (K42), beside the second key on the delivery, with a reason
 *     the person reads (`DeclineMoneyIn`);
 *   - REVERSE, when the money never arrived (K17), with a reason; it needs the power to pay out cash too;
 *   - RESTATE its Voice basis (K25, cash only): two different stewards at the SAME value; a different value replaces
 *     the first press.
 * A reversal that could not take back every unit leaves a DEBT (K17); two stewards write it off with a note (K24): the
 * first press needs the note, a second steward's may be blank and the first note stands.
 *
 * A first press waiting for its second is read back: the debts list carries `writeOffFirstBy`, and a delivery's record
 * is read when its acts are opened (`GET /admin/crowdpool/money-in/:id`), never before. Nobody acts on their own
 * record; ECON refuses it again.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitAct } from "@/components/kit/KitAct";
import { KitTextBox } from "@/components/kit/textBox";
import { BTN_SECONDARY, CARD, FIELD, HINT, LABEL } from "@/components/journey/look";
import { CROWDPOOL_ROUTES, getJson, isMoneyInDebts, isMoneyInRecord, MONEY_IN_CODES, pressMoneyIn, type BoardRead, type DeliveryRow, type Got, type MoneyInCode, type MoneyInDebt, type MoneyInPress, type MoneyInRecordSeen } from "./CrowdpoolApi";
import { toMinor } from "./CrowdpoolSetup";
import { roomMoney, type CrowdpoolWords } from "./CrowdpoolWords";

type Said = { text: string; alert?: boolean } | null;
const SaidLine = ({ said }: { said: Said }) =>
  said ? (
    <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>
      {said.text}
    </p>
  ) : null;

/** A money-in refusal in the room's words: ECON's code when known, else the room's general reading. */
function refusedWords(w: CrowdpoolWords, code: string | null, message: string | null): string {
  return code && (MONEY_IN_CODES as readonly string[]).includes(code) ? w.moneyIn[code as MoneyInCode] : w.pressRefused(code, message);
}

/** One press with its own words box and answer. PURE of the record: the caller says what it does. */
function usePress(token: string, recordId: string, w: CrowdpoolWords, reload: () => void) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const [record, setRecord] = useState<MoneyInRecordSeen | null>(null);
  const press = async (p: MoneyInPress, doneWords: (stage: "first" | "done" | undefined, duplicate: boolean) => string) => {
    setBusy(true);
    setSaid(null);
    const r = await pressMoneyIn(token, recordId, p);
    setBusy(false);
    if (r.ok) {
      setRecord(r.body.record ?? null);
      setSaid({ text: doneWords(r.body.stage, r.body.duplicate) });
      reload();
      return true;
    }
    setSaid({ text: refusedWords(w, r.code, r.message), alert: true });
    return false;
  };
  return { busy, said, record, press };
}

/** The acts on one delivery's money-in record. Drawn only for a delivery that has one. */
/**
 * K42 (the coordinator, 14 Dec 2026): declining a money-in record is the second key's "no". It sits beside the second
 * key, offered to exactly whoever may give it (`cash.pay`, never the one who recorded it, never anyone the offer names),
 * with a reason the person reads. ECON refuses anyone else again.
 */
export function DeclineMoneyIn({ token, recordId, w, reload }: { token: string; recordId: string; w: CrowdpoolWords; reload: () => void }) {
  const { t } = useLingui();
  const [reason, setReason] = useState("");
  const decline = usePress(token, recordId, w, reload);
  const told = t({ message: "Money in keeps the record of this press; the room tells nobody.", context: "the Store, Crowdpool: who a money-in press tells (ECON)" });
  return (
    <div className="space-y-2" data-crowdpool-money-in-decline-box={recordId}>
      <label className="block space-y-1">
        <span className={LABEL}>{t({ message: "Your reason, which the person reads", context: "the Store, Crowdpool: the reason for a money-in act (ECON)" })}</span>
        <KitTextBox className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} data-crowdpool-money-in-decline-reason={recordId} />
      </label>
      <KitAct
        kind="cannot-undo"
        does={t({ message: "Declines this money before it is signed off: nothing issues for it, and your reason is kept with the record.", context: "the Store, Crowdpool: what declining money in does (ECON)" })}
        told={[told]}
      >
        <button type="button" className={BTN_SECONDARY} disabled={decline.busy || reason.trim() === ""} onClick={() => void decline.press({ act: "decline", reason }, (_s, dup) => (dup ? t({ message: "It was already declined. Nothing changed.", context: "the Store, Crowdpool: a decline already on record (ECON)" }) : t({ message: "Declined.", context: "the Store, Crowdpool: money in declined (ECON)" })))} data-crowdpool-money-in-decline={recordId}>
          {t({ message: "Decline it", context: "the Store, Crowdpool: a button (ECON)" })}
        </button>
      </KitAct>
      {reason.trim() === "" ? <p className={HINT}>{t({ message: "Declining needs a reason first.", context: "the Store, Crowdpool: a decline waiting for its reason (K42)" })}</p> : null}
      <SaidLine said={decline.said} />
    </div>
  );
}

export function MoneyInActs({ token, board, w, row, reload }: { token: string; board: BoardRead; w: CrowdpoolWords; row: DeliveryRow; reload: () => void }) {
  const { t } = useLingui();
  const recordId = row.moneyInId!;
  const [reason, setReason] = useState("");
  const [basis, setBasis] = useState("");
  const reverse = usePress(token, recordId, w, reload);
  const restate = usePress(token, recordId, w, reload);
  // The record as its stewards see it, read when the acts are opened: a waiting restatement and its Voice currency.
  const [open, setOpen] = useState(false);
  const [served, setServed] = useState<MoneyInRecordSeen | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void getJson(CROWDPOOL_ROUTES.moneyInOne(recordId), token, isMoneyInRecord).then((g) => {
      if (live && g.phase === "ready") setServed(g.body.record);
    });
    return () => {
      live = false;
    };
  }, [open, token, recordId, restate.record]);
  const seen = restate.record ?? served;
  const voiceCurrency = seen?.voiceCurrency ?? board.settings.currency;
  const inVoice = (minor: number) => roomMoney(minor, voiceCurrency, w.locale);
  const basisMinor = toMinor(basis, voiceCurrency);
  const basisOk = basisMinor !== null && Number.isFinite(basisMinor) && basisMinor > 0;
  const restateWaiting = seen?.restateFirstBy ? seen : null;
  const told = t({ message: "Money in keeps the record of this press; the room tells nobody.", context: "the Store, Crowdpool: who a money-in press tells (ECON)" });
  return (
    <details className="space-y-2" data-crowdpool-money-in={recordId} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-sm font-semibold text-foreground">{t({ message: "Its money-in record", context: "the Store, Crowdpool: the money-in acts on a delivery (ECON)" })}</summary>
      <label className="block space-y-1">
        <span className={LABEL}>{t({ message: "Your reason, which the person reads", context: "the Store, Crowdpool: the reason for a money-in act (ECON)" })}</span>
        <KitTextBox className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} data-crowdpool-money-in-reason={recordId} />
      </label>
      <div className="flex flex-wrap items-start gap-2">
        <KitAct
          kind="cannot-undo"
          does={t({ message: "Reverses this money in: the money never arrived. What it issued comes back; any units the person no longer holds stand as a debt.", context: "the Store, Crowdpool: what reversing money in does (ECON, K17)" })}
          told={[told]}
        >
          <button type="button" className={BTN_SECONDARY} disabled={reverse.busy || reason.trim() === ""} onClick={() => void reverse.press({ act: "reverse", reason }, (_s, dup) => (dup ? t({ message: "It was already reversed. Nothing changed.", context: "the Store, Crowdpool: a reversal already on record (ECON)" }) : t({ message: "Reversed.", context: "the Store, Crowdpool: money in reversed (ECON)" })))} data-crowdpool-money-in-reverse={recordId}>
            {t({ message: "Reverse it: the money never arrived", context: "the Store, Crowdpool: a button (ECON)" })}
          </button>
        </KitAct>
      </div>
      {reason.trim() === "" ? <p className={HINT}>{t({ message: "Reversing needs a reason first.", context: "the Store, Crowdpool: a reversal waiting for its reason (K42)" })}</p> : null}
      <SaidLine said={reverse.said} />
      {row.kind === "cash" ? (
        <div className="space-y-2 border-t border-border pt-2" data-crowdpool-restate={recordId}>
          <p className={HINT}>
            {t({ message: "Restating its Voice basis takes two different stewards at the same value; a different value replaces the first press.", context: "the Store, Crowdpool: under the Voice restatement (ECON, K25)" })}
          </p>
          {restateWaiting ? (
            <p className="text-sm text-foreground" data-crowdpool-restate-waiting={restateWaiting.restateFirstBasisMinor ?? ""} data-by={restateWaiting.restateFirstBy === board.you.id ? "you" : "other"}>
              {restateWaiting.restateFirstBy === board.you.id
                ? t({ message: `Your press is in at ${inVoice(restateWaiting.restateFirstBasisMinor ?? 0)}. Another steward restates it at the same value.`, context: "the Store, Crowdpool: your restatement waiting for a second press (ECON, K25)" })
                : t({ message: `Another steward pressed ${inVoice(restateWaiting.restateFirstBasisMinor ?? 0)} first. A press at the same value restates it; a different value replaces theirs.`, context: "the Store, Crowdpool: another steward's restatement waiting (ECON, K25)" })}
            </p>
          ) : null}
          <div className="flex flex-wrap items-end gap-2">
            <label className="block min-w-40 space-y-1">
              <span className={LABEL}>{t({ message: `Its Voice basis, in ${voiceCurrency}`, context: "the Store, Crowdpool: the restated Voice basis (ECON, K25)" })}</span>
              <input className={FIELD} inputMode="decimal" value={basis} onChange={(e) => setBasis(e.target.value)} data-crowdpool-restate-basis={recordId} />
            </label>
            <KitAct
              kind="everyday"
              does={t({ message: "Presses the restatement at this value: the first press waits for a second steward at the same value, and the second restates it.", context: "the Store, Crowdpool: what a restatement press does (ECON, K25)" })}
              told={told}
              line={t({ message: "Presses the restatement. The room tells nobody.", context: "the Store, Crowdpool: a restatement press, one line (ECON, K25)" })}
            >
              <button type="button" className={BTN_SECONDARY} disabled={restate.busy || !basisOk} onClick={() => basisOk && void restate.press({ act: "restate-voice", basisMinor: basisMinor! }, (stage) => (stage === "done" ? t({ message: "Restated, by two stewards.", context: "the Store, Crowdpool: a restatement done (ECON, K25)" }) : t({ message: "Your press is in. A second steward restates it at the same value.", context: "the Store, Crowdpool: a restatement's first press (ECON, K25)" })))} data-crowdpool-restate-press={recordId}>
                {t({ message: "Restate it", context: "the Store, Crowdpool: a button (ECON, K25)" })}
              </button>
            </KitAct>
          </div>
          <SaidLine said={restate.said} />
        </div>
      ) : null}
    </details>
  );
}

/** Reversed records still owing (K17), each written off by two stewards with a note (K24). */
export function DebtsCard({ token, board, w }: { token: string; board: BoardRead; w: CrowdpoolWords }) {
  const { t } = useLingui();
  const [got, setGot] = useState<Got<{ debts: MoneyInDebt[] }>>({ phase: "loading" });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    void getJson(CROWDPOOL_ROUTES.moneyInDebts, token, isMoneyInDebts).then((g) => {
      if (live) setGot(g);
    });
    return () => {
      live = false;
    };
  }, [token, again]);
  if (got.phase === "loading") return null;
  const debts = got.phase === "ready" ? got.body.debts : null;
  return (
    <div className={`${CARD} space-y-3`} data-crowdpool-debts={debts ? debts.length : got.phase}>
      <h4 className="font-semibold text-foreground">{t({ message: "Debts after a reversal", context: "the Store, Crowdpool: a group (ECON, K17)" })}</h4>
      <p className={HINT}>
        {t({ message: "When money in is reversed and the person no longer holds every unit it issued, the rest stands as a debt. Two stewards may write one off with a note.", context: "the Store, Crowdpool: under the debts (ECON, K17, K24)" })}
      </p>
      {debts === null ? (
        <p className="text-sm text-foreground" data-crowdpool-debts-unread="">{t({ message: "The debts could not be read here.", context: "the Store, Crowdpool: debts not read (ECON)" })}</p>
      ) : debts.length === 0 ? (
        <p className="text-sm text-foreground" data-crowdpool-debts-none="">{t({ message: "No reversed money in is owing.", context: "the Store, Crowdpool: no debts (ECON)" })}</p>
      ) : (
        <ul className="space-y-3">
          {debts.map((d) => (
            <li key={d.recordId}>
              <DebtLine token={token} board={board} w={w} debt={d} reload={() => setAgain((n) => n + 1)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DebtLine({ token, board, w, debt, reload }: { token: string; board: BoardRead; w: CrowdpoolWords; debt: MoneyInDebt; reload: () => void }) {
  const { t } = useLingui();
  const [note, setNote] = useState("");
  const writeOff = usePress(token, debt.recordId, w, reload);
  const name = board.facts.flatMap((f) => f.people).find((p) => p.userId === debt.userId)?.name ?? t({ message: "A person", context: "the Store, Crowdpool: a debt's person with no name on record (ECON)" });
  // A first press waiting for its second: this visit's own answer, else the debts list's own field.
  const firstBy = writeOff.record?.writeOffFirstBy ?? debt.writeOffFirstBy ?? null;
  // The one token the crowdpool issues reads as the room words it everywhere; a slug it does not know reads as served.
  const tokenName = debt.tokenSlug === "village-equity" ? t({ message: "village equity", context: "the Store, Crowdpool: the one token a delivery earns (R18)" }) : debt.tokenSlug;
  return (
    <div className="space-y-2" data-crowdpool-debt={debt.recordId}>
      <p className="text-sm text-foreground">
        {t({ message: `${name}: ${w.count(debt.debtUnits)} ${tokenName} still owed, from money in of ${w.day(debt.receivedOn)}.`, context: "the Store, Crowdpool: a debt line (ECON, K17)" })}
        {debt.endReason ? ` ${t({ message: `Reason: ${debt.endReason}`, context: "the Store, Crowdpool: why a money-in record ended (ECON)" })}` : ""}
      </p>
      {firstBy ? (
        <p className="text-sm text-foreground" data-crowdpool-debt-waiting={firstBy === board.you.id ? "you" : "other"}>
          {firstBy === board.you.id
            ? t({ message: "Your press is in. A second steward writes it off; their note may be blank, and yours stands.", context: "the Store, Crowdpool: a write-off waiting for its second press (ECON, K24)" })
            : t({ message: "Another steward pressed first. Your press writes it off; your note may be blank, and theirs stands.", context: "the Store, Crowdpool: another steward's write-off waiting (ECON, K24)" })}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-48 flex-1 space-y-1">
          <span className={LABEL}>{t({ message: "The note (needed on the first press)", context: "the Store, Crowdpool: the write-off note (ECON, K24)" })}</span>
          <KitTextBox className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} data-crowdpool-debt-note={debt.recordId} />
        </label>
        <KitAct
          kind="cannot-undo"
          does={t({ message: "Presses the write-off: the first press waits for a second steward, and the second writes the debt off for good, under the first press's note.", context: "the Store, Crowdpool: what a write-off press does (ECON, K24)" })}
          told={[t({ message: "Money in keeps the record of this press; the room tells nobody.", context: "the Store, Crowdpool: who a money-in press tells (ECON)" })]}
        >
          <button type="button" className={BTN_SECONDARY} disabled={writeOff.busy} onClick={() => void writeOff.press({ act: "write-off", note }, (stage) => (stage === "done" ? t({ message: "Written off, by two stewards.", context: "the Store, Crowdpool: a debt written off (ECON, K24)" }) : t({ message: "Your press is in. A second steward writes it off.", context: "the Store, Crowdpool: a write-off's first press (ECON, K24)" })))} data-crowdpool-debt-press={debt.recordId}>
            {t({ message: "Write it off", context: "the Store, Crowdpool: a button (ECON, K24)" })}
          </button>
        </KitAct>
      </div>
      <SaidLine said={writeOff.said} />
    </div>
  );
}
