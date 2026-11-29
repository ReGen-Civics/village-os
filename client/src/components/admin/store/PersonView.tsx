/**
 * ONE PERSON'S MONEY (design/STORE.md 2.8), opened by address (`view=person&id=<userId>`), read only, from the pages
 * that keep each part today. Rye's ruling (28 Nov, Store Q6): only the cash pay holder reads one member's money. So
 * the page is drawn only when the cash owed read (which asks for cash.pay) answers; a reader without that power gets
 * the sentence naming the power and who holds it, and no figure at all.
 */
import { CARD, EYEBROW, H2, HINT, LEDE } from "@/components/journey/look";
import type { PowerRowLike } from "./picture";
import { RecordRows, useRecordReads } from "./RecordView";
import { filterRecord } from "./record";
import { useStoreRead, useVillagePowers } from "./storeReads";
import { useStoreWords } from "./storeWords";
import type { ExitsRead, RedemptionsRead } from "./pictureMore";

export default function PersonView({ token, params }: { token: string; params: Readonly<Record<string, string>> }) {
  const words = useStoreWords();
  const id = params.id ?? "";
  const { rows, cash, board, names, roster, tokenName } = useRecordReads(token);
  const redemptions = useStoreRead<RedemptionsRead>("/admin/redemptions", token);
  const exits = useStoreRead<ExitsRead>("/admin/exits", token);
  const powers = useVillagePowers(token);
  // The roster asks for token.mint; a reader without it still has the name on the cash owed rows and the pay board.
  const fromCash = cash.phase === "ready" ? [...(cash.body.unpaid ?? []), ...(cash.body.paid ?? [])].find((r) => r.userId === id)?.memberName : undefined;
  const fromBoard = board.phase === "ready" ? (board.body.members ?? []).find((m) => m.userId === id)?.name : undefined;
  const name = names.get(id) ?? fromCash ?? fromBoard ?? null;

  if (cash.phase === "loading") return <p className={HINT} role="status">{words.loading}</p>;
  if (cash.phase === "failed") {
    // The ruling's door: the power and who holds it, in the server's words when it gives them, never a figure.
    const p: PowerRowLike | undefined = powers.phase === "ready" ? powers.body.powers?.find((x) => x.capability === "cash.pay") : undefined;
    const holders = p ? (p.heldBy ? p.heldBy.people.map((n) => `${p.heldBy!.roleName} (${n})`) : p.heldToday) : [];
    const own = cash.message && !/^[a-z_]+$/.test(cash.message) ? cash.message : null;
    return (
      <div className="space-y-3" data-store-view="person" data-store-person="refused">
        <h2 className={H2}>{words.personRefused}</h2>
        <p className={LEDE}>{own ?? words.refusedPower(p?.title ?? "cash.pay", holders.join(", "))}</p>
      </div>
    );
  }
  if (roster.phase === "ready" && names.size > 0 && !name) return <p className={HINT} data-store-person="unknown">{words.personUnknown}</p>;

  const mine = (cash.body.unpaid ?? []).filter((r) => r.userId === id);
  const paid = (cash.body.paid ?? []).filter((r) => r.userId === id);
  const member = board.phase === "ready" ? (board.body.members ?? []).find((m) => m.userId === id) : undefined;
  const waiting = redemptions.phase === "ready" ? (redemptions.body.redemptions ?? []).filter((r) => r.userId === id && r.state === "requested") : null;
  const exit = exits.phase === "ready" ? (exits.body.exits ?? []).find((e) => e.userId === id) : undefined;
  const part = (title: string, body: React.ReactNode, key: string) => (
    <div className="store-figure space-y-1" data-store-person-part={key}>
      <p className={EYEBROW}>{title}</p>
      {body}
    </div>
  );
  const none = <p className="text-sm text-foreground">{words.personNone}</p>;
  const money = (minor: number, currency: string) => words.amount({ kind: "money", minor, currency });
  return (
    <div className="space-y-6" data-store-view="person" data-store-person={id}>
      <header className="space-y-2">
        <h2 className={H2}>{words.personHeading(name ?? id)}</h2>
        <p className={LEDE}>{words.personLede}</p>
      </header>
      <section className={`${CARD} space-y-3`} aria-label={words.personHeading(name ?? id)}>
        {part(words.personCash, mine.length ? mine.map((r) => <p key={r.id} className="text-sm text-foreground">{`${r.workTitle ?? ""}: ${money(r.amountMinor, r.currency)}`}</p>) : none, "cash")}
        {part(words.personPaid, paid.length ? paid.map((r) => <p key={r.id} className="text-sm text-foreground">{`${r.workTitle ?? ""}: ${money(r.amountMinor, r.currency)}${r.paidNote ? `. ${r.paidNote}` : ""}`}</p>) : none, "paid")}
        {part(
          words.personLines,
          board.phase === "failed" ? <p className={HINT}>{words.unknown("board", board.message)}</p> : member?.tokens?.length ? member.tokens.map((l) => <p key={l.key} className="text-sm text-foreground">{`${l.title}: ${words.amount({ kind: "token", token: l.token, name: tokenName(l.token), amount: l.units })} (${l.status})`}</p>) : none,
          "lines",
        )}
        {part(words.personRedemptions, waiting === null ? <p className={HINT}>{words.unknown("redemptions", redemptions.phase === "failed" ? redemptions.message : null)}</p> : waiting.length ? waiting.map((r) => <p key={r.id} className="text-sm text-foreground">{words.amount({ kind: "token", token: r.token, name: r.tokenName ?? r.token, amount: r.amount })}</p>) : none, "redemptions")}
        {part(words.personDeparture, exits.phase === "failed" ? <p className={HINT}>{words.unknown("exits", exits.message)}</p> : exit ? <p className="text-sm text-foreground">{words.departureState(name ?? id, exit.status)}</p> : none, "departure")}
        {part(words.personHeld, <p className={HINT}>{words.personHeldGap}</p>, "held")}
      </section>
      <section className={`${CARD} space-y-3`} aria-label={words.recordHeading}>
        <p className={EYEBROW}>{words.recordHeading}</p>
        <RecordRows rows={filterRecord(rows, { who: id })} words={words} />
      </section>
    </div>
  );
}
