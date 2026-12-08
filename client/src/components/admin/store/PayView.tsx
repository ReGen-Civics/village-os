/**
 * PAY, ONE RECAP'S ROAD (design/STORE.md 2.7), opened by address (`view=pay&id=<recapId>`): the kit's stones, each
 * saying whose move it is, "Waits on {who}" when it is not the reader's, and the reader's own move done on the slip,
 * with the full consequence panel, over the existing routes (payRoad.ts names them). Two people walk it: whoever
 * approves the work cannot approve the invoice.
 *
 * Nothing here is new on the server: no route, no gate, no reason box the route does not keep. A transfer takes a
 * date and a reference and sends one notice. Nothing reverses a transfer today, so the slip says a mistake is
 * corrected by a new line.
 */
import { orList } from "@/lib/andList";
import { useCallback, useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { CARD, H2, HINT, LEDE } from "@/components/journey/look";
import { KitStones, type KitStone } from "@/components/kit/KitPieces";
import { KitSlip, type SlipRecord } from "@/components/kit/KitSlip";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import type { PowerRowLike } from "./picture";
import { invoiceCashIds, payRoad, type BoardLine, type CashLine, type QueueRow, type StepKey } from "./payRoad";
import { STORE_ROUTES, useVillagePowers } from "./storeReads";
import { useStoreWords } from "./storeWords";

interface Reads {
  me: string | null;
  queue: { moon?: { cycleId?: string }; rows?: QueueRow[] } | null;
  board: { mayReview?: boolean; members?: Array<{ userId: string; tokens?: BoardLine[] }> } | null;
  cash: { unpaid?: CashLine[]; paid?: CashLine[] } | null;
  failed: string[];
}

async function getJson(path: string, token: string): Promise<{ ok: boolean; status: number; body: any }> {
  const r = await fetch(`${API_BASE}${path}`, { headers: authHeaders(token) });
  return { ok: r.ok, status: r.status, body: await r.json().catch(() => null) };
}
async function post(path: string, token: string, body: unknown): Promise<{ ok: true } | { ok: false; said: string }> {
  const r = await fetch(`${API_BASE}${path}`, { method: "POST", headers: authHeaders(token, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
  const b = await r.json().catch(() => null);
  if (!r.ok) return { ok: false, said: refusal(b, String(r.status)) };
  // The invoice route answers 200 with each invoice approved, refused or held; a refusal is said in its own words.
  const refused = (b?.refused ?? []).concat(b?.held ?? []);
  if (Array.isArray(refused) && refused.length) return { ok: false, said: refused.map((x: { reason?: string }) => x.reason).filter(Boolean).join(" ") };
  return { ok: true };
}

function useRoadReads(token: string): [Reads | null, () => Promise<Reads>] {
  const [reads, setReads] = useState<Reads | null>(null);
  const load = useCallback(async () => {
    const [me, queue, board, cash] = await Promise.all([getJson("/me/profile", token), getJson(STORE_ROUTES.moon, token), getJson(STORE_ROUTES.board, token), getJson(STORE_ROUTES.cash, token)]);
    const out: Reads = {
      me: me.ok ? me.body?.name ?? null : null,
      queue: queue.ok ? queue.body : null,
      board: board.ok ? board.body : null,
      cash: cash.ok ? cash.body : null,
      failed: [queue.ok ? null : "moon", board.ok ? null : "board", cash.ok ? null : "cash"].filter((x): x is string => !!x),
    };
    setReads(out);
    return out;
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);
  return [reads, load];
}

export default function PayView({ token, params }: { token: string; params: Readonly<Record<string, string>> }) {
  const { t } = useLingui();
  const words = useStoreWords();
  const [reads, reload] = useRoadReads(token);
  const powers = useVillagePowers(token);
  if (!reads) return <p className={HINT} role="status">{words.loading}</p>;
  const row = reads.queue?.rows?.find((r) => r.recapId === params.id) ?? null;
  if (!row) {
    return (
      <div className="space-y-2" data-store-view="pay" data-store-pay="unknown">
        <h2 className={H2}>{t({ message: "This recap's road", context: "the Store, pay: heading" })}</h2>
        <p className={LEDE}>{reads.queue ? t({ message: "No recap with this id is in this moon's review.", context: "the Store, pay: an id not in the review" }) : words.unknown("moon", null)}</p>
      </div>
    );
  }
  const cycle = reads.queue?.moon?.cycleId ?? "";
  const lines = reads.board ? (reads.board.members ?? []).find((m) => m.userId === row.userId)?.tokens?.filter((l) => !cycle || l.key.includes(cycle)) ?? [] : null;
  const cashAll = reads.cash ? [...(reads.cash.unpaid ?? []), ...(reads.cash.paid ?? [])] : null;
  const p: PowerRowLike | undefined = powers.phase === "ready" ? powers.body.powers?.find((x) => x.capability === "cash.pay") : undefined;
  const cashHolders = p ? (p.heldBy ? p.heldBy.people : p.heldToday) : [];
  const steps = payRoad({ reader: reads.me, row, lines, mayReviewLines: !!reads.board?.mayReview, cash: cashAll, mayPayCash: !!reads.cash, cashHolders });
  const member = row.name ?? "";
  const label: Record<StepKey, string> = {
    work: t({ message: "1. The work", context: "the Store, pay: a stone" }),
    invoice: t({ message: "2. The invoice", context: "the Store, pay: a stone" }),
    tokens: t({ message: "3. The token lines", context: "the Store, pay: a stone" }),
    cash: t({ message: "4. The cash, sent by bank", context: "the Store, pay: a stone" }),
    paid: t({ message: "5. Paid", context: "the Store, pay: a stone" }),
  };
  const stones: KitStone[] = steps.map((s) => { const movers = orList(s.movers); return {
    key: s.key,
    label: label[s.key],
    state: s.state,
    note: s.movers.length ? t({ message: `Whose move: ${movers}`, context: "the Store, pay: who may make this move" }) : undefined,
    waitsOn: s.state === "waiting" ? movers || t({ message: "a holder of the power", context: "the Store, pay: nobody named" }) : undefined,
  }; });
  const mine = steps.find((s) => s.mine) ?? null;
  const money = (minor: number, currency: string) => ({ amount: minor, unit: { kind: "money" as const, currency } });
  const village = { kind: "account" as const, name: t({ message: "The village", context: "the Store, pay: a holder" }) };
  const person = { kind: "person" as const, name: member };
  const readBack = async (): Promise<SlipRecord> => {
    const after = await reload();
    const r = after.queue?.rows?.find((x) => x.recapId === row.recapId);
    const ids = r ? invoiceCashIds(r) : [];
    const paid = [...(after.cash?.unpaid ?? []), ...(after.cash?.paid ?? [])].filter((c) => ids.includes(c.id));
    return {
      rows: [
        { label: t({ message: `The recap: ${r?.status ?? "unknown"}, waiting on ${r?.waitingOn ?? "nothing"}`, context: "the Store, pay: read back" }) },
        { label: t({ message: `The invoice: ${r?.invoice?.status ?? "unknown"}`, context: "the Store, pay: read back" }) },
        ...paid.map((c) => ({ id: c.id, label: t({ message: `Cash owed: ${c.state}`, context: "the Store, pay: read back" }), amount: words.amount({ kind: "money", minor: c.amountMinor, currency: c.currency }) })),
      ],
    };
  };
  const ownLines = (lines ?? []).filter((l) => l.status === "waiting" || l.status === "approved");
  const owedRows = (cashAll ?? []).filter((c) => invoiceCashIds(row).includes(c.id) && c.state !== "paid");

  return (
    <div className="space-y-6" data-store-view="pay" data-store-pay={row.recapId}>
      <header className="space-y-2">
        <h2 className={H2}>{t({ message: `${member}'s pay, from the work to paid`, context: "the Store, pay: heading" })}</h2>
        <p className={LEDE}>{t({ message: "Two people walk this road: whoever approves the work cannot approve the invoice. Each stone says whose move it is.", context: "the Store, pay: lede" })}</p>
      </header>
      <section className={`${CARD} space-y-4`}>
        <KitStones label={t({ message: "The pay road", context: "the Store, pay: the stones' name" })} stones={stones} />
        {reads.failed.map((f) => (
          <p key={f} className="text-sm text-destructive">{words.unknown(f as "moon" | "board" | "cash", null)}</p>
        ))}
      </section>
      {mine?.key === "work" ? (
        <KitSlip
          title={t({ message: `Approve ${member}'s work`, context: "the Store, pay: the slip" })}
          moves={{ none: t({ message: "No value moves. Approving the work lets someone else approve the invoice.", context: "the Store, pay: the work slip" }) }}
          told={{ people: [{ name: member }], notice: { title: t({ message: "The work in your moon recap is approved.", context: "the Store, pay: the notice the route sends" }), body: "" }, count: t({ message: "1 notice", context: "the Store, pay" }) }}
          undo={{ kind: "no", confirm: t({ message: "Approve the work. It cannot be undone here.", context: "the Store, pay: the work slip's confirmation" }) }}
          power={{ power: t({ message: "As one of the work's approvers", context: "the Store, pay: the power used" }), second: t({ message: "The invoice then waits on someone else.", context: "the Store, pay: the second person" }) }}
          actLabel={t({ message: "Approve the work", context: "the Store, pay: the press" })}
          onAct={() => post(`/moon-review/${encodeURIComponent(row.recapId)}/work`, token, { hash: row.hash ?? "", items: (row.items ?? []).map((i) => ({ id: i.id, review: "approved" })) })}
          readBack={readBack}
        />
      ) : mine?.key === "invoice" && row.invoice ? (
        <KitSlip
          title={t({ message: `Approve ${member}'s invoice`, context: "the Store, pay: the slip" })}
          moves={{ lines: [{ from: village, to: person, ...money(row.invoice.totalMinor ?? 0, row.invoice.currency ?? "USD"), what: t({ message: "Becomes cash owed, sent later by bank", context: "the Store, pay: the invoice slip" }) }] }}
          told={{ people: [{ name: member }], notice: { title: t({ message: "Your moon recap is approved. Finance pays outside the platform and tells you once it is sent.", context: "the Store, pay: the notice the route sends" }), body: "" }, count: t({ message: "1 notice", context: "the Store, pay" }) }}
          undo={{ kind: "no", confirm: t({ message: "Approve the invoice. It cannot be undone here.", context: "the Store, pay: the invoice slip's confirmation" }) }}
          power={{ power: t({ message: "As one of the invoice's approvers", context: "the Store, pay: the power used" }) }}
          actLabel={t({ message: `Approve the invoice, ${words.amount({ kind: "money", minor: row.invoice.totalMinor ?? 0, currency: row.invoice.currency ?? "USD" })}`, context: "the Store, pay: the press" })}
          onAct={() => post("/moon-review/invoices/approve", token, { invoices: [{ id: row.invoice!.id, hash: row.invoice!.hash ?? "", expectedOn: new Date().toISOString().slice(0, 10) }] })}
          readBack={readBack}
        />
      ) : null}
      {steps.find((s) => s.key === "tokens")?.mine && ownLines.length ? (
        <KitSlip
          title={t({ message: `Approve ${member}'s token lines`, context: "the Store, pay: the slip" })}
          moves={{ lines: ownLines.map((l) => ({ from: { kind: "account" as const, name: t({ message: "Minted new", context: "the Store, pay: a holder" }) }, to: person, amount: l.units, unit: { kind: "token" as const, name: l.token, decimals: 0 }, what: l.title })) }}
          told={{ nobody: true }}
          undo={{ kind: "new-line" }}
          power={{ power: t({ message: "As a reviewer of token pay", context: "the Store, pay: the power used" }) }}
          actLabel={t({ message: "Approve and issue the token lines", context: "the Store, pay: the press" })}
          onAct={() => post("/moon-review/rewards/approve", token, { keys: ownLines.map((l) => l.key) })}
          readBack={readBack}
        />
      ) : null}
      {steps.find((s) => s.key === "cash")?.mine && owedRows.length ? (
        <KitSlip
          title={t({ message: `Record the bank transfer to ${member}`, context: "the Store, pay: the slip" })}
          moves={{ lines: owedRows.map((c) => ({ from: { kind: "outside" as const, name: t({ message: "The village's bank account", context: "the Store, pay: a holder" }) }, to: person, ...money(c.amountMinor, c.currency), what: c.workTitle })) }}
          told={{ people: [{ name: member }], notice: { title: t({ message: "The village marked your cash as paid", context: "the Store, pay: the notice the route sends" }), body: t({ message: "The note gives the day the transfer went out and its bank reference, as you type them here.", context: "the Store, pay: the notice the route sends" }) }, count: t({ message: "1 notice for this transfer", context: "the Store, pay" }) }}
          undo={{ kind: "no", confirm: t({ message: "Record this transfer. It cannot be undone here; a mistake is corrected by a new line.", context: "the Store, pay: the transfer slip's confirmation" }) }}
          power={{ power: t({ message: "As holder of cash pay", context: "the Store, pay: the power used" }) }}
          fields={[
            { kind: "plain", key: "date", label: t({ message: "Day the transfer went out", context: "the Store, pay: a field" }), type: "date", required: true },
            { kind: "plain", key: "reference", label: t({ message: "Bank reference", context: "the Store, pay: a field" }), required: true },
          ]}
          actLabel={t({ message: "Record the transfer", context: "the Store, pay: the press" })}
          onAct={(v) => post("/cash-owed/transfers", token, { userId: row.userId, ids: owedRows.map((c) => c.id), transferDate: v.date, reference: v.reference })}
          readBack={readBack}
        />
      ) : null}
    </div>
  );
}
