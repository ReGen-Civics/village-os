/**
 * THE RECORD (design/STORE.md 2.13), read only: what moved, by whom and when, from what is already kept (record.ts).
 * The filters live in the address (`kind`, `who`), so a filtered record can be linked; each row opens the page that
 * keeps the thing today.
 */
import { BTN_SECONDARY, CARD, CHIP, CHIP_SOFT, FIELD, H2, HINT, LABEL, LEDE } from "@/components/journey/look";
import type { CashQueueRead, TokensRead } from "./picture";
import type { MintRequestsRead } from "./pictureMore";
import { filterRecord, RECORD_KINDS, recordRows, type AuditRow, type BoardMembers, type PaidLine, type RecordRow } from "./record";
import { openAddress } from "./openAddress";
import { STORE_ROUTES, useStoreRead } from "./storeReads";
import { useStoreWords, type StoreWords } from "./storeWords";
import { PhoneFilter } from "@/components/admin/PhoneFilter";
import { moduleOffOf } from "@/lib/moduleOff";
import { ModuleOff } from "./ModuleOffNote";

export interface RosterRead {
  /** `agent` marks an agent account: named in the record, never offered where a page picks a person. */
  members?: Array<{ id: string; name: string; agent?: boolean }>;
}

/** The people "Find a person" offers: every member on the roster, and never an agent account. */
export function peopleToFind(roster: RosterRead | null | undefined): Array<{ id: string; name: string }> {
  return (roster?.members ?? []).filter((m) => m.agent !== true);
}

/** The reads the record and one person's page both use. */
export function useRecordReads(token: string) {
  const cash = useStoreRead<CashQueueRead & { paid?: PaidLine[]; unpaid?: PaidLine[] }>(STORE_ROUTES.cash, token);
  const board = useStoreRead<BoardMembers>(STORE_ROUTES.board, token);
  const grants = useStoreRead<MintRequestsRead>("/admin/mint-requests", token);
  const audit = useStoreRead<AuditRow[]>("/admin/audit", token);
  const roster = useStoreRead<RosterRead>("/treasury/mint-options", token);
  const tokens = useStoreRead<TokensRead>(STORE_ROUTES.tokens, token);
  const names = new Map((roster.phase === "ready" ? roster.body.members ?? [] : []).map((m) => [m.id, m.name] as const));
  const tok = (slug: string) => (tokens.phase === "ready" ? tokens.body.tokens?.find((t) => t.slug === slug) : undefined);
  const rows = recordRows({
    paid: cash.phase === "ready" ? cash.body.paid ?? [] : null,
    board: board.phase === "ready" ? board.body : null,
    grants: grants.phase === "ready" ? grants.body : null,
    audit: audit.phase === "ready" ? audit.body : null,
    names,
    tokenName: (s) => tok(s)?.name ?? s,
    decimals: (s) => tok(s)?.decimals ?? 0,
  });
  const reads = { cash, board, grants, audit } as const;
  return { rows, reads, names, cash, board, roster, tokenName: (s: string) => tok(s)?.name ?? s };
}

export function RecordRows({ rows, words }: { rows: readonly RecordRow[]; words: StoreWords }) {
  if (rows.length === 0) return <p className={HINT}>{words.recordNone}</p>;
  return (
    <ul className="space-y-2" data-store-record-rows={rows.length}>
      {rows.map((r) => (
        <li key={r.id} className="store-figure flex flex-wrap items-start justify-between gap-3" data-store-record={r.kind}>
          <div className="min-w-0 space-y-1">
            <p className="text-sm text-muted-foreground">{words.whenRead(r.at)}</p>
            <p className="font-semibold text-foreground">
              {words.recordAct[r.act]}
              {r.amounts.length ? `: ${r.amounts.map(words.amount).join(", ")}` : ""}
            </p>
            <p className="text-sm text-foreground">
              {[r.for ? words.forWhom(r.for) : null, r.by ? words.byWhom(r.by) : null, r.note].filter(Boolean).join(". ")}
            </p>
          </div>
          <button type="button" className={BTN_SECONDARY} onClick={() => openAddress(r.door)}>
            {words.open}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function RecordView({ token, params, onOpenView }: { token: string; params: Readonly<Record<string, string>>; onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const words = useStoreWords();
  const { rows, reads, names } = useRecordReads(token);
  const shown = filterRecord(rows, params);
  const set = (next: Record<string, string | null>) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries({ kind: params.kind ?? null, who: params.who ?? null, ...next })) if (v) out[k] = v;
    onOpenView("record", out);
  };
  // Each source says whether it could be read: a list that could not be read is said, never shown as empty.
  const failed = (Object.entries(reads) as Array<[string, (typeof reads)[keyof typeof reads]]>).filter(([, r]) => r.phase === "failed");
  return (
    <div className="space-y-6" data-store-view="record">
      <header className="space-y-2">
        <h2 className={H2}>{words.recordHeading}</h2>
        <p className={LEDE}>{words.recordLede}</p>
      </header>
      <section className={`${CARD} space-y-4`} aria-label={words.recordHeading}>
        {/* Who a row was for or by: it filters this list. The rail's Find a person opens one person's whole page instead. */}
        <PhoneFilter chosen={(params.kind ? 1 : 0) + (params.who ? 1 : 0)}>
          <div className="flex flex-wrap gap-2" role="group" aria-label={words.recordAll}>
            <button type="button" className={`${params.kind ? CHIP_SOFT : CHIP} min-h-11 px-4`} aria-pressed={!params.kind} onClick={() => set({ kind: null })}>
              {words.recordAll}
            </button>
            {RECORD_KINDS.map((k) => (
              <button key={k} type="button" className={`${params.kind === k ? CHIP : CHIP_SOFT} min-h-11 px-4`} aria-pressed={params.kind === k} onClick={() => set({ kind: k })}>
                {words.recordKind[k]}
              </button>
            ))}
          </div>
          <label className="block max-w-sm space-y-1">
            <span className={LABEL}>{words.recordPerson}</span>
            <select className={FIELD} value={params.who ?? ""} onChange={(e) => set({ who: e.target.value || null })}>
              <option value="">{words.anyone}</option>
              {Array.from(names.entries()).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </PhoneFilter>
        {Array.from(new Set(failed.map(([, r]) => (r.phase === "failed" ? moduleOffOf(r.code ?? r.message, r.module) : null)).filter((m): m is string => m !== null))).map((m) => (
          <ModuleOff key={m} module={m} />
        ))}
        {failed.filter(([, r]) => r.phase === "failed" && moduleOffOf(r.code ?? r.message, r.module) === null).map(([name, r]) => (
          <p key={name} className="text-sm text-destructive">
            {r.phase === "failed" ? words.unknown(name as "audit" | "grants" | "cash" | "board", r.message) : null}
          </p>
        ))}
        <RecordRows rows={shown} words={words} />
      </section>
    </div>
  );
}
