/**
 * WHAT PEOPLE GAVE BEFORE THE GAME BEGAN, on the "Honour what came before" stone.
 *
 * A founder lists a person, a token, an amount and why, or reads in a sheet, or says nobody gave
 * anything. Nothing here issues anything: the launch vote carries the list
 * (server/lib/launchContributions.ts). Where the list is shut it says why and where to read the vote.
 * The server answers every refusal with a code; the words for it in this page's language are below.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import type { ContributionLine, FounderList } from "@shared/launchContributions";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, HINT, LABEL, LINK_DOOR, TILE } from "@/components/journey/look";
import MicInput from "@/components/form/MicInput";
import { gameFetch } from "@/lib/gameApi";

const INPUT = "w-full min-h-11 rounded-lg border border-border bg-card px-3 py-2 text-sm text-card-foreground";

const REFUSALS: Record<string, MessageDescriptor> = {
  "launch.contributionsChanged": msg({ message: "Somebody else changed the list. Read it again before you save.", context: "launch contributions panel" }),
  "launch.contributionsAlreadyListed": msg({ message: "That person already has a line in this token. Change that line.", context: "launch contributions panel" }),
  "launch.contributionsAmount": msg({ message: "Give an amount above zero.", context: "launch contributions panel" }),
  "launch.contributionsGiven": msg({ message: "What was already given cannot be below zero.", context: "launch contributions panel" }),
  "launch.contributionsAllGiven": msg({ message: "All of it has been given already, so there is nothing to send.", context: "launch contributions panel" }),
  "launch.contributionsUnreadable": msg({ message: "Write the amount with digits and at most two decimals, like 1250 or 1250,50.", context: "launch contributions panel" }),
  "launch.contributionsTooFine": msg({ message: "That amount is finer than this token goes.", context: "launch contributions panel" }),
  "launch.contributionsTooLarge": msg({ message: "That amount is too large.", context: "launch contributions panel" }),
  "launch.contributionsReason": msg({ message: "Say why, in one line.", context: "launch contributions panel" }),
  "launch.contributionsReasonLong": msg({ message: "That reason is too long.", context: "launch contributions panel" }),
  "launch.contributionsKind": msg({ message: "Say cash or other.", context: "launch contributions panel" }),
  "launch.contributionsWhichKind": msg({ message: "This person has a cash line and another line in this token. Say which: cash or other.", context: "launch contributions panel" }),
  "launch.contributionsMemberLeft": msg({ message: "That person has left the village.", context: "launch contributions panel" }),
  "launch.contributionsEquityUnwritten": msg({ message: "Say what this token is a share of first: Admin, Tokens, the meaning beside it.", context: "launch contributions panel" }),
  "launch.contributionsUnknownToken": msg({ message: "There is no token by that name.", context: "launch contributions panel" }),
  "launch.contributionsThanksToken": msg({ message: "Thanks are only ever sent by one person to another, so they cannot be on this list.", context: "launch contributions panel" }),
  "launch.contributionsExampleToken": msg({ message: "That is an example token.", context: "launch contributions panel" }),
  "launch.contributionsNotOurToken": msg({ message: "This village does not issue that token itself.", context: "launch contributions panel" }),
  "launch.contributionsListNotEmpty": msg({ message: "The list has lines on it. Take them off first.", context: "launch contributions panel" }),
  "launch.contributionsCarried": msg({ message: "The launch vote has carried. A correction now is a mint request, made by a steward or the Treasury role.", context: "launch contributions panel" }),
  "launch.contributionsMarkDiffers": msg({ message: "This person already has a line in this token with the other mark. To change its mark, change the line on the page, or put both rows in the sheet.", context: "launch contributions panel" }),
  "launch.contributionsNoSuchMember": msg({ message: "No member matches that name.", context: "launch contributions panel" }),
  "launch.contributionsSeveralMembers": msg({ message: "More than one member matches. Use their handle or email.", context: "launch contributions panel" }),
  "launch.contributionsTwiceInSheet": msg({ message: "This person and token appear twice in the sheet.", context: "launch contributions panel" }),
  "launch.contributionsSheetEmpty": msg({ message: "The sheet has no rows.", context: "launch contributions panel" }),
  "launch.contributionsSheetLong": msg({ message: "The sheet has too many rows.", context: "launch contributions panel" }),
  "launch.contributionsTooMany": msg({ message: "Too many changes at once. Try again in a few minutes.", context: "launch contributions panel" }),
  "launch.contributionsFoundersOnly": msg({ message: "Only a founder keeps this list.", context: "launch contributions panel" }),
};

/** The server's refusal in this page's language, or its own words. */
function said(body: { code?: string; error?: string } | null | undefined): string {
  const known = body?.code ? REFUSALS[body.code] : undefined;
  return known ? i18n._(known) : (body?.error ?? i18n._(msg({ message: "That did not reach the village. Try again.", context: "launch contributions panel" })));
}

async function send(path: string, method: string, body?: unknown): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await gameFetch(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { ok: res.ok, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, data: null };
  }
}

/* ── The sheet ────────────────────────────────────────────────────────────── */

const SHEET_COLUMNS = ["member", "token", "amount", "given", "kind", "reason"] as const;

/** A comma, semicolon or tab separated sheet with a header row. A quoted cell may hold the separator. */
export function readSheet(text: string): Array<Record<string, string>> {
  const clean = text.replace(/^\uFEFF/, "");
  const first = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep = first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) rows.push([...row, cell]);
  const head = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  return rows.filter((r) => r.some((x) => x.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

/** A cell another program will not run: a leading = + - or @ is made text. */
const cellOf = (v: string | number) => {
  const s = String(v);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function writeSheet(lines: ContributionLine[]): string {
  const rows = lines.map((l) => [l.handle || l.name, l.tokenSlug, l.total, l.given, l.kind, l.reason].map(cellOf).join(","));
  return [SHEET_COLUMNS.join(","), ...rows].join("\r\n");
}

function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/* ── One line's form ──────────────────────────────────────────────────────── */

interface Draft {
  id: string | null;
  revision: number;
  who: string;
  tokenSlug: string;
  total: string;
  given: string;
  cash: boolean;
  reason: string;
}

const personWords = (p: { name: string; handle: string }) => (p.handle ? `${p.name} (@${p.handle})` : p.name);

function LineForm({ list, start, onSaved, onStale, onClose, onChange }: { list: FounderList; start: Draft; onSaved: () => void; onStale: () => void; onClose: () => void; onChange: (line: ContributionLine) => void }) {
  const { t } = useLingui();
  const [draft, setDraft] = useState(start);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const person = list.people.find((p) => personWords(p) === draft.who);
  const listed = person && list.lines.find((l) => l.userId === person.id && l.tokenSlug === draft.tokenSlug);
  const held = listed?.held;
  const listedName = listed?.name ?? "";
  const listedAmount = listed?.amount ?? 0;
  const listedToken = listed?.tokenName ?? "";
  const number = (s: string) => Number(s.replace(",", "."));
  const sends = number(draft.total) - (draft.given ? number(draft.given) : 0);

  const save = async () => {
    if (!person) return setRefused(t({ message: "Choose a person from the list of names.", context: "launch contributions panel" }));
    setBusy(true);
    setRefused("");
    const body = { userId: person.id, tokenSlug: draft.tokenSlug, total: draft.total, given: draft.given, kind: draft.cash ? "cash" : "other", reason: draft.reason, revision: draft.revision };
    const r = draft.id ? await send(`/api/launch/contributions/${draft.id}`, "PUT", body) : await send("/api/launch/contributions", "POST", body);
    setBusy(false);
    if (!r.ok) {
      setRefused(said(r.data));
      // Somebody else may have added or changed it: read the list again so their line is in sight.
      onStale();
      return;
    }
    onSaved();
  };

  return (
    <form
      className={`${TILE} flex flex-col gap-3`}
      aria-label={draft.id ? t({ message: "Change a line", context: "launch contributions panel" }) : t({ message: "Add a person", context: "launch contributions panel" })}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-1">
        <span className={LABEL}><Trans context="launch contributions panel">Who</Trans></span>
        {/* textbox-ok: a name picked from the village's own members, not written */}
        <input list="contribution-people" className={INPUT} value={draft.who} onChange={(e) => set({ who: e.target.value })} placeholder={t({ message: "Start typing a name", context: "launch contributions panel" })} autoFocus />
        <datalist id="contribution-people">
          {list.people.map((p) => (
            <option key={p.id} value={personWords(p)} />
          ))}
        </datalist>
      </label>
      <div className="flex flex-wrap gap-3">
        <label className="flex min-w-40 flex-1 flex-col gap-1">
          <span className={LABEL}><Trans context="launch contributions panel">Token</Trans></span>
          <select className={INPUT} value={draft.tokenSlug} onChange={(e) => set({ tokenSlug: e.target.value })}>
            {list.tokens.map((tk) => (
              <option key={tk.slug} value={tk.slug}>{tk.name}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-32 flex-1 flex-col gap-1">
          <span className={LABEL}><Trans context="launch contributions panel">What they gave, in this token</Trans></span>
          {/* textbox-ok: a number, never spoken */}
          <input className={INPUT} inputMode="decimal" value={draft.total} onChange={(e) => set({ total: e.target.value })} />
        </label>
        <label className="flex min-w-32 flex-1 flex-col gap-1">
          <span className={LABEL}><Trans context="launch contributions panel">Already given to them</Trans></span>
          {/* textbox-ok: a number, never spoken */}
          <input className={INPUT} inputMode="decimal" value={draft.given} onChange={(e) => set({ given: e.target.value })} placeholder="0" />
        </label>
      </div>
      <p className={`${HINT} m-0`} role="status">
        {sends > 0 ? t({ message: `The launch will send ${sends}.`, context: "launch contributions panel" }) : ""}
        {held !== undefined ? ` ${t({ message: `Their wallet holds ${held} now.`, context: "launch contributions panel" })}` : ""}
      </p>
      {!draft.id && listed ? (
        <div className="flex flex-col gap-1" role="status" data-already-listed="">
          <p className="m-0 text-sm text-foreground">
            {t({ message: `${listedName} already has a line: ${listedAmount} ${listedToken}.`, context: "launch contributions panel" })}
          </p>
          <button type="button" className={`${BTN_SECONDARY} self-start`} onClick={() => onChange(listed)}>
            <Trans context="launch contributions panel">Change that line</Trans>
          </button>
        </div>
      ) : null}
      <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
        <input type="checkbox" className="size-5 accent-current" checked={draft.cash} onChange={(e) => set({ cash: e.target.checked })} />
        <Trans context="launch contributions panel">This was money, given in cash</Trans>
      </label>
      <label className="flex flex-col gap-1">
        <span className={LABEL}><Trans context="launch contributions panel">Why, in one line</Trans></span>
        <MicInput className={INPUT} value={draft.reason} maxLength={500} onChange={(e) => set({ reason: e.target.value })} />
        <span className={HINT}><Trans context="launch contributions panel">They will read this line.</Trans></span>
      </label>
      {refused ? <p role="alert" className="m-0 text-sm text-destructive">{refused}</p> : null}
      <span className="flex flex-wrap gap-2">
        <button type="submit" className={BTN_PRIMARY} disabled={busy}>
          {draft.id ? t({ message: "Save the change", context: "launch contributions panel" }) : t({ message: "Add to the list", context: "launch contributions panel" })}
        </button>
        <button type="button" className={BTN_SECONDARY} onClick={onClose}>
          <Trans context="launch contributions panel">Cancel</Trans>
        </button>
      </span>
    </form>
  );
}

/* ── Reading in a sheet ───────────────────────────────────────────────────── */

function SheetReader({ onSaved }: { onSaved: () => void }) {
  const { t } = useLingui();
  const [rows, setRows] = useState<Array<Record<string, string>> | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [refused, setRefused] = useState("");
  const [busy, setBusy] = useState(false);

  const read = async (file: File) => {
    setRefused("");
    setPreview(null);
    const parsed = readSheet(await file.text());
    setRows(parsed);
    const r = await send("/api/launch/contributions/import", "POST", { rows: parsed });
    if (!r.ok) return setRefused(said(r.data));
    setPreview(r.data);
  };
  const { added = 0, changed = 0, unchanged = 0 } = preview ?? {};
  const refusedRows = preview?.refused.length ?? 0;
  const save = async () => {
    setBusy(true);
    const r = await send("/api/launch/contributions/import", "POST", { rows, dryRun: false, revision: preview.revision });
    setBusy(false);
    if (!r.ok) return setRefused(said(r.data));
    setPreview(null);
    onSaved();
  };

  return (
    <details className={TILE}>
      <summary className="min-h-11 cursor-pointer py-2 font-medium text-foreground"><Trans context="launch contributions panel">Read in a sheet</Trans></summary>
      <p className={HINT}>
        <Trans context="launch contributions panel">A CSV file with these column names in the first row: member, token, amount, given, kind, reason. Nothing is saved until you have read what it would do.</Trans>
      </p>
      {/* The browser's own file button speaks the browser's language, so it is hidden behind ours. */}
      <label className={`${BTN_SECONDARY} cursor-pointer focus-within:ring-2 focus-within:ring-ring`}>
        <Trans context="launch contributions panel">Choose a sheet</Trans>
        <input
          type="file"
          accept=".csv,.tsv,.txt,text/csv"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void read(file);
            e.target.value = "";
          }}
        />
      </label>
      {refused ? <p role="alert" className="text-sm text-destructive">{refused}</p> : null}
      {preview ? (
        <div className="flex flex-col gap-2" data-contributions-preview="">
          <p className="m-0 text-sm text-foreground" role="status" data-contributions-summary="">
            {[
              added ? t({ message: plural(added, { one: "# line to add.", other: "# lines to add." }), context: "launch contributions panel" }) : "",
              changed ? t({ message: plural(changed, { one: "# line to change.", other: "# lines to change." }), context: "launch contributions panel" }) : "",
              unchanged ? t({ message: plural(unchanged, { one: "# row changes nothing.", other: "# rows change nothing." }), context: "launch contributions panel" }) : "",
              refusedRows ? t({ message: plural(refusedRows, { one: "# row could not be read.", other: "# rows could not be read." }), context: "launch contributions panel" }) : "",
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {preview.rows.map((r: any) => {
              const sends = r.send;
              const sent = r.sendBefore;
              return (
                <li key={r.row}>
                  <span className="font-medium text-foreground">{personWords(r)}</span>: {r.before === null ? r.after : `${r.before} → ${r.after}`} {r.tokenName},{" "}
                  {sent !== null && sent !== sends
                    ? t({ message: `would send ${sent} before, now ${sends}`, context: "launch contributions panel" })
                    : t({ message: `sends ${sends}`, context: "launch contributions panel" })}
                  {r.givenDown ? (
                    <span className="block text-destructive">
                      <Trans context="launch contributions panel">This sheet counts less as already given than the list does.</Trans>
                    </span>
                  ) : null}
                </li>
              );
            })}
            {preview.refused.map((r: any) => {
              const { row } = r;
              const why = said({ code: r.reason, error: r.message });
              return (
                <li key={`r${row}`} className="text-destructive">
                  {t({ message: `Row ${row}: ${why}`, context: "launch contributions panel" })}
                </li>
              );
            })}
          </ul>
          <button type="button" className={BTN_NOTICE} disabled={busy || added + changed === 0} onClick={() => void save()}>
            {t({ message: plural(added + changed, { one: "Save # row", other: "Save # rows" }), context: "launch contributions panel" })}
          </button>
        </div>
      ) : null}
    </details>
  );
}

/* ── The panel ────────────────────────────────────────────────────────────── */

const STATE_WORDS: Record<ContributionLine["state"], MessageDescriptor | null> = {
  before: null,
  sending: msg({ message: "On its way", context: "launch contributions panel" }),
  sent: msg({ message: "Sent", context: "launch contributions panel" }),
  held: msg({ message: "Could not be sent", context: "launch contributions panel" }),
};

export default function ContributionsPanel({ onChanged }: { onChanged: () => void }) {
  const { t } = useLingui();
  const [list, setList] = useState<(FounderList & { none?: boolean }) | null>(null);
  const [failed, setFailed] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  /** The line just taken off, so it can be put back. */
  const [undone, setUndone] = useState<ContributionLine | null>(null);

  const load = useCallback(async () => {
    const r = await send("/api/launch/contributions", "GET");
    if (!r.ok) return setFailed(said(r.data));
    setFailed("");
    setList(r.data);
  }, []);
  useEffect(() => void load(), [load]);
  const saved = () => {
    setDraft(null);
    void load();
    onChanged();
  };
  const act = async (path: string, method: string, body?: unknown) => {
    const r = await send(path, method, body);
    if (!r.ok) setFailed(said(r.data));
    saved();
    return r.ok;
  };
  const takeOff = async (l: ContributionLine) => {
    setUndone(null);
    if (await act(`/api/launch/contributions/${l.id}?revision=${l.revision}`, "DELETE")) setUndone(l);
  };
  const putBack = async (l: ContributionLine) => {
    setUndone(null);
    await act("/api/launch/contributions", "POST", { userId: l.userId, tokenSlug: l.tokenSlug, total: l.total, given: l.given, kind: l.kind, reason: l.reason });
  };

  if (!list) return <p className={HINT} role="status">{failed || t({ message: "Reading the list.", context: "road to launch, the list of contributions is loading" })}</p>;
  const undoneName = undone?.name ?? "";
  const undoneAmount = undone?.amount ?? 0;
  const undoneToken = undone?.tokenName ?? "";
  const open = !list.shut;
  const blank: Draft = { id: null, revision: 0, who: "", tokenSlug: list.tokens[0]?.slug ?? "", total: "", given: "", cash: false, reason: "" };
  const change = (l: ContributionLine): Draft => ({
    id: l.id,
    revision: l.revision,
    who: personWords(l),
    tokenSlug: l.tokenSlug,
    total: String(l.total),
    given: l.given ? String(l.given) : "",
    cash: l.kind === "cash",
    reason: l.reason,
  });

  return (
    <section className="flex flex-col gap-3" data-contributions="" aria-label={t({ message: "What people gave before the Game began", context: "launch contributions panel" })}>
      <p className="m-0 text-base text-foreground">
        <Trans context="launch contributions panel">List what people gave before the Game began. Nothing moves until the launch vote carries, and then each person receives their line once.</Trans>
      </p>
      <p className={`${HINT} m-0`}>
        <Trans context="launch contributions panel">Every founding member reads this whole list. Each person reads their own line. After the launch, balances show on profiles as they always do; each person can hide theirs.</Trans>
      </p>
      {list.summary.totals.length ? (
        <p className="m-0 text-sm text-foreground" data-contribution-totals="">
          {t({ message: plural(list.summary.people, { one: "Total for # person:", other: "Total for # people:" }), context: "launch contributions panel" })}{" "}
          {list.summary.totals.map((x) => `${x.amount} ${x.tokenName}`).join(", ")}
        </p>
      ) : null}
      {list.shut ? (
        <div className={TILE} role="status" data-contributions-shut={list.shut.code}>
          <p className="m-0 text-sm text-foreground">
            {list.shut.code === "open"
              ? t({ message: "The launch vote is open with this list, so it cannot change. To stop it, vote no: one no holds the launch, and the list opens again when the vote ends.", context: "launch contributions panel" })
              : t({ message: "The launch vote has carried. A correction is an ordinary mint request now.", context: "launch contributions panel" })}
          </p>
          {list.shut.ballotId ? (
            <Link href={`/decisions/${list.shut.ballotId}`} className={LINK_DOOR}>
              <Trans context="launch contributions panel">Read the vote</Trans>
            </Link>
          ) : null}
        </div>
      ) : null}
      {failed ? <p role="alert" className="m-0 text-sm text-destructive">{failed}</p> : null}
      {undone ? (
        <div className={`${TILE} flex flex-wrap items-center justify-between gap-2`} role="status" data-contributions-undo="">
          <span className="text-sm text-foreground">{t({ message: `Taken off: ${undoneName}, ${undoneAmount} ${undoneToken}.`, context: "launch contributions panel" })}</span>
          <button type="button" className={BTN_NOTICE} autoFocus onClick={() => void putBack(undone)}>
            <Trans context="launch contributions panel">Undo</Trans>
          </button>
        </div>
      ) : null}

      {list.lines.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {list.lines.map((l) => {
            const state = STATE_WORDS[l.state];
            const { total, given, held, waitingMoon, waitingMint, enteredBy, changedBy } = l;
            return (
              <li key={l.id} className={`${TILE} flex flex-col gap-1`} data-contribution={l.id}>
                <span className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-foreground">{personWords(l)}</span>
                  <span className="font-semibold text-foreground">
                    {l.amount} {l.tokenName}
                  </span>
                </span>
                <span className="text-sm text-foreground">{l.reason}</span>
                <span className={HINT}>
                  {l.given ? `${t({ message: `${total} given in all, ${given} of it already given to them.`, context: "launch contributions panel" })} ` : ""}
                  {l.kind === "cash" ? `${t({ message: "Given in cash.", context: "launch contributions panel" })} ` : ""}
                  {t({ message: `Their wallet holds ${held} now.`, context: "launch contributions panel" })}
                  {l.waitingMoon ? ` ${t({ message: `${waitingMoon} from a moon is also waiting for them.`, context: "launch contributions panel" })}` : ""}
                  {l.waitingMint ? ` ${t({ message: `A mint request for ${waitingMint} is waiting for a second signer.`, context: "launch contributions panel" })}` : ""}
                </span>
                <span className={HINT}>
                  {l.changedBy
                    ? t({ message: `Added by ${enteredBy}, changed by ${changedBy}.`, context: "launch contributions panel" })
                    : t({ message: `Added by ${enteredBy}.`, context: "launch contributions panel" })}
                </span>
                {state ? (
                  <span className="text-sm font-medium text-foreground">
                    {i18n._(state)}
                    {l.state === "held" && l.why ? `. ${l.why}` : ""}
                    {l.state === "held" ? ` ${t({ message: "If it is still owed, send it with an ordinary mint request.", context: "launch contributions panel" })}` : ""}
                  </span>
                ) : null}
                {open ? (
                  <span className="flex flex-wrap gap-2">
                    <button type="button" className={BTN_SECONDARY} onClick={() => setDraft(change(l))}>
                      <Trans context="launch contributions panel">Change</Trans>
                    </button>
                    <button type="button" className={BTN_SECONDARY} onClick={() => void takeOff(l)}>
                      <Trans context="launch contributions panel">Take off</Trans>
                    </button>
                  </span>
                ) : null}
                {draft?.id === l.id ? <LineForm list={list} start={draft} onSaved={saved} onStale={() => void load()} onClose={() => setDraft(null)} onChange={(x) => setDraft(change(x))} /> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={`${HINT} m-0`}>
          {list.summary.none ? t({ message: "A founder has said nobody gave anything before.", context: "launch contributions panel" }) : t({ message: "Nobody is listed yet.", context: "launch contributions panel" })}
        </p>
      )}

      {open ? (
        <>
          {draft && draft.id === null ? <LineForm list={list} start={draft} onSaved={saved} onStale={() => void load()} onClose={() => setDraft(null)} onChange={(x) => setDraft(change(x))} /> : null}
          <span className="flex flex-wrap gap-2">
            {draft && draft.id === null ? null : (
              <button type="button" className={BTN_PRIMARY} onClick={() => setDraft(blank)}>
                <Trans context="launch contributions panel">Add a person</Trans>
              </button>
            )}
            {list.lines.length === 0 ? (
              <button type="button" className={BTN_SECONDARY} onClick={() => void act("/api/launch/contributions/none", "PUT", { none: !list.summary.none })}>
                {list.summary.none ? t({ message: "Take that answer back", context: "launch contributions panel" }) : t({ message: "Nobody gave anything before", context: "launch contributions panel" })}
              </button>
            ) : null}
          </span>
          <SheetReader onSaved={saved} />
        </>
      ) : null}
      {list.lines.length ? (
        <button type="button" className={`${BTN_SECONDARY} self-start`} onClick={() => saveFile("given-before.csv", writeSheet(list.lines))}>
          <Trans context="launch contributions panel">Save the list as a sheet</Trans>
        </button>
      ) : null}
    </section>
  );
}
