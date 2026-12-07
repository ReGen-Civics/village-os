/**
 * THE RECORD (design/TOWER.md 2.5, step 8): what went, to whom, when, and what became of it, read only. Over the
 * existing reads: `GET /api/admin/comms/messages` (a filtered page, the same list the Sent mail room reads) and
 * `GET /api/admin/comms/messages/:id` (one email as it was sent, in a sandboxed frame).
 *
 * The filters live in the view's address (`kind`, `status`, `from`, `to`, `q`, `page`, and `open` for one email), so
 * a filtered list or one email can be linked to and the back button walks them.
 *
 * WHAT IT CANNOT SHOW, said on the page: who pressed send on a letter (the email row keeps its origin, not the person),
 * what reached a member's bell without an email, and the words of essential mail, which are never kept.
 */
import { useState } from "react";
import { BTN_SECONDARY, CARD, CHIP_SOFT, EYEBROW, FIELD, H2, HINT, LABEL, LEDE, TILE } from "@/components/journey/look";
import { EMAIL_KINDS, MESSAGE_STATUSES } from "@shared/comms/kinds";
import { whenOf } from "@/components/admin/comms/commsSettingsApi";
import { PhoneFilter } from "@/components/admin/store/PhoneFilter";
import TowerRefused from "./TowerRefused";
import { refusedRead, useRead } from "./towerReads";
import type { TowerWords } from "./towerWords";

interface Row {
  id: string;
  createdAt: string;
  sentAt: string | null;
  toEmail: string;
  kind: string;
  origin: string;
  subject: string;
  status: string;
}

interface ListAnswer {
  messages: Row[];
  total: number;
  page: number;
  pageSize: number;
}

interface DetailAnswer {
  message: Row & { bodyHtml: string | null };
}

/** Origins a person's press starts: a letter, and the tests a person asks for. Everything else the village sends itself. */
const PRESSED = new Set(["letter", "letter.test", "comms.test"]);
export const byPerson = (origin: string): boolean => PRESSED.has(origin);

/** The filters the address carries, read and cleaned. Pure. */
export function recordFilters(params: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  if ((EMAIL_KINDS as readonly string[]).includes(params.kind ?? "")) out.kind = params.kind;
  if ((MESSAGE_STATUSES as readonly string[]).includes(params.status ?? "")) out.status = params.status;
  for (const k of ["from", "to"] as const) if (/^\d{4}-\d{2}-\d{2}$/.test(params[k] ?? "")) out[k] = params[k];
  if (params.q?.trim()) out.q = params.q.trim().slice(0, 191);
  if (/^\d{1,4}$/.test(params.page ?? "") && params.page !== "0") out.page = params.page;
  return out;
}

const toQuery = (f: Record<string, string>) => new URLSearchParams(f).toString();

export interface RecordProps {
  password: string;
  words: TowerWords;
  params: Readonly<Record<string, string>>;
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
  /** Opens one of Admin's tabs: where a refused reader asks for the power. */
  onOpenTab?: (tab: string) => void;
}

function OneEmail({ id, password, words, onClose }: { id: string; password: string; words: TowerWords; onClose: () => void }) {
  const [read] = useRead<DetailAnswer>(`/admin/comms/messages/${encodeURIComponent(id)}`, password);
  const m = read.phase === "ready" ? read.body.message : null;
  return (
    <div className={`${TILE} space-y-3`} data-tower-record-open={id}>
      {refusedRead(read) && <TowerRefused words={words} />}
      {read.phase === "failed" && !refusedRead(read) && <p role="alert" className="text-sm text-destructive">{words.recordFailed}</p>}
      {m && (
        <>
          <p className="font-semibold text-foreground">{m.subject}</p>
          <p className={HINT}>{m.toEmail} · {whenOf(Date.parse(m.createdAt) / 1000)} · {words.statusName(m.status)}</p>
          {m.bodyHtml ? (
            <iframe title={words.frameTitle} sandbox="" srcDoc={m.bodyHtml} className="h-96 w-full rounded-lg border border-border bg-card" />
          ) : (
            <p className={HINT}>{words.recordNoWords}</p>
          )}
        </>
      )}
      <button type="button" onClick={onClose} className={BTN_SECONDARY}>{words.recordClose}</button>
    </div>
  );
}

export default function RecordPage({ password, words, params, onOpenView, onOpenTab }: RecordProps) {
  const filters = recordFilters(params);
  const open = /^[A-Za-z0-9_-]{1,64}$/.test(params.open ?? "") ? params.open : "";
  const [list] = useRead<ListAnswer>(`/admin/comms/messages${Object.keys(filters).length ? `?${toQuery(filters)}` : ""}`, password);
  const [draft, setDraft] = useState<Record<string, string>>(filters);
  const go = (next: Record<string, string>) => onOpenView("record", recordFilters(next));
  const field = (k: string, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const page = Number(filters.page ?? 0);
  // Read with care: an answer without its list (a server one release behind) draws as an empty record, never a crash.
  const body = list.phase === "ready" ? { ...list.body, messages: Array.isArray(list.body.messages) ? list.body.messages : [], total: Number(list.body.total) || 0, pageSize: Number(list.body.pageSize) || 50 } : null;
  return (
    <section aria-labelledby="tower-record" className={`${CARD} space-y-5`} data-tower-record="">
      <div className="space-y-1">
        <p className={EYEBROW}>{words.viewRecord}</p>
        <h2 id="tower-record" className={H2}>{words.recordHeading}</h2>
        <p className={LEDE}>{words.recordLede}</p>
      </div>
      {/* On a phone the five filters fold behind one Filter button, so the list is on the first screen. */}
      <PhoneFilter chosen={(["kind", "status", "from", "to", "q"] as const).filter((k) => !!filters[k]).length}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          go(draft);
        }}
      >
        <div className="grid gap-1">
          <label htmlFor="tower-record-kind" className={LABEL}>{words.recordKind}</label>
          <select id="tower-record-kind" value={draft.kind ?? ""} onChange={(e) => field("kind", e.target.value)} className={FIELD}>
            <option value="">{words.recordAll}</option>
            {EMAIL_KINDS.map((k) => <option key={k} value={k}>{words.kindName(k)}</option>)}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="tower-record-status" className={LABEL}>{words.recordStatus}</label>
          <select id="tower-record-status" value={draft.status ?? ""} onChange={(e) => field("status", e.target.value)} className={FIELD}>
            <option value="">{words.recordAll}</option>
            {MESSAGE_STATUSES.map((s) => <option key={s} value={s}>{words.statusName(s)}</option>)}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="tower-record-from" className={LABEL}>{words.recordFrom}</label>
          <input id="tower-record-from" type="date" value={draft.from ?? ""} onChange={(e) => field("from", e.target.value)} className={FIELD} />
        </div>
        <div className="grid gap-1">
          <label htmlFor="tower-record-to" className={LABEL}>{words.recordTo}</label>
          <input id="tower-record-to" type="date" value={draft.to ?? ""} onChange={(e) => field("to", e.target.value)} className={FIELD} />
        </div>
        <div className="grid gap-1 sm:col-span-2">
          <label htmlFor="tower-record-q" className={LABEL}>{words.recordSearch}</label>
          <input id="tower-record-q" type="search" inputMode="email" value={draft.q ?? ""} onChange={(e) => field("q", e.target.value)} className={FIELD} />
        </div>
        <div>
          <button type="submit" className={BTN_SECONDARY}>{words.recordApply}</button>
        </div>
      </form>
      </PhoneFilter>

      {open && <OneEmail id={open} password={password} words={words} onClose={() => onOpenView("record", filters)} />}

      {refusedRead(list) && <TowerRefused words={words} onOpenTab={onOpenTab} />}
      {list.phase === "failed" && !refusedRead(list) && <p role="alert" className="text-sm text-destructive">{words.recordFailed}</p>}
      {list.phase === "loading" && <p className={HINT} role="status">{words.loading}</p>}
      {body && (body.messages.length === 0 ? (
        <p className={HINT}>{words.recordEmpty}</p>
      ) : (
        <>
          <p className={HINT}>{words.recordCount(body.messages.length, body.total)}</p>
          <ul className="space-y-2">
            {body.messages.map((m) => (
              <li key={m.id} className={`${TILE} space-y-1`} data-tower-record-row={m.status}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold text-foreground">{m.subject}</p>
                  <span className={CHIP_SOFT}>{words.statusName(m.status)}</span>
                </div>
                <p className={HINT}>{m.toEmail} · {whenOf(Date.parse(m.createdAt) / 1000)}</p>
                <p className={HINT}>{words.kindName(m.kind)} · {byPerson(m.origin) ? words.recordByPerson : words.recordByItself}</p>
                <button type="button" onClick={() => onOpenView("record", { ...filters, open: m.id })} className={BTN_SECONDARY}>{words.recordOpen}</button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {page > 0 && <button type="button" onClick={() => go({ ...filters, page: String(page - 1) })} className={BTN_SECONDARY}>{words.recordBack}</button>}
            {(page + 1) * body.pageSize < body.total && <button type="button" onClick={() => go({ ...filters, page: String(page + 1) })} className={BTN_SECONDARY}>{words.recordMore}</button>}
          </div>
        </>
      ))}
      <p className={HINT}>{words.recordCannot}</p>
    </section>
  );
}
