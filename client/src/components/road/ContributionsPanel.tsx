/**
 * WHAT PEOPLE GAVE BEFORE THE GAME BEGAN, on the "Honour what came before" stone.
 *
 * A founder lists a person, a token, an amount and why, or reads in a sheet, or says nobody gave
 * anything. Nothing here issues anything: the launch vote carries the list
 * (server/lib/launchContributions.ts). Where the list is shut it says why and where to read the vote.
 * The server answers every refusal with a code; the words for it in this page's language are below.
 *
 * The total and "Add a person" stand above the list, and again under a long one, so neither is ever a
 * long scroll away. What an act did is said where it was pressed, and a line taken off leaves its undo
 * in its own place, so nothing jumps out from under a thumb. One form is open at a time, and while it is
 * the other lines offer no buttons: a half-written reason is never lost to a press on another line.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { readAmount, type ContributionLine, type FounderList } from "@shared/launchContributions";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, HINT, LABEL, LINK_DOOR, TICK, TILE } from "@/components/journey/look";
import MicInput from "@/components/form/MicInput";
import { gameFetch } from "@/lib/gameApi";
import { amountOf, numberOf, sentSentence, standingOf, totalSentence } from "./launchListWords";

const INPUT = "w-full min-h-11 rounded-lg border border-border bg-card px-3 py-2 text-base text-card-foreground";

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
  "launch.contributionsLocked": msg({ message: "The launch vote is open with this list, so it cannot change now.", context: "launch contributions panel" }),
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

type Refused = { code?: string; error?: string } | null | undefined;

/** The server's refusal in this page's language, or its own words. */
function said(body: Refused): string {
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

type Person = Pick<ContributionLine, "name" | "handle">;
const personWords = (p: Person) => (p.handle ? `${p.name} (@${p.handle})` : p.name);

/* ── The sheet ────────────────────────────────────────────────────────────── */

const SHEET_COLUMNS = ["member", "token", "amount", "given", "kind", "reason"] as const;

/** Every row of a sheet that holds anything, with the number a spreadsheet shows beside it. */
export function readSheetRows(text: string): Array<{ at: number; cells: Record<string, string> }> {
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
  return rows
    .map((r, i) => ({ at: i + 2, r }))
    .filter(({ r }) => r.some((x) => x.trim()))
    .map(({ at, r }) => ({ at, cells: Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])) }));
}

/** A comma, semicolon or tab separated sheet with a header row. A quoted cell may hold the separator. */
export const readSheet = (text: string): Array<Record<string, string>> => readSheetRows(text).map((r) => r.cells);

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
  who: string;
  tokenSlug: string;
  total: string;
  given: string;
  cash: boolean;
  reason: string;
}

const draftOf = (l: ContributionLine): Draft => ({
  id: l.id,
  who: personWords(l),
  tokenSlug: l.tokenSlug,
  total: String(l.total),
  given: l.given ? String(l.given) : "",
  cash: l.kind === "cash",
  reason: l.reason,
});

/** The person a typed name means: the one picked, or the only one whose whole name or handle it is. Two of one name are never guessed between. */
export function personTyped<P extends Person>(people: readonly P[], typed: string): P | "none" | "several" {
  const key = typed.trim().toLowerCase();
  if (!key) return "none";
  const picked = people.filter((p) => personWords(p).toLowerCase() === key);
  const found = picked.length ? picked : people.filter((p) => p.name.trim().toLowerCase() === key || (p.handle && p.handle.toLowerCase() === key.replace(/^@/, "")));
  return found.length === 1 ? found[0] : found.length ? "several" : "none";
}

function LineForm({ list, start, onSaved, onStale, onClose, onChange }: { list: FounderList; start: Draft; onSaved: (id: string, draft: Draft) => void; onStale: () => void; onClose: () => void; onChange: (line: ContributionLine) => void }) {
  const { t } = useLingui();
  const [draft, setDraft] = useState(start);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const typed = personTyped(list.people, draft.who);
  const person = typeof typed === "string" ? undefined : typed;
  const token = list.tokens.find((k) => k.slug === draft.tokenSlug)?.name ?? "";
  const kind = draft.cash ? "cash" : "other";
  const theirs = person && !draft.id ? list.lines.filter((l) => l.userId === person.id && l.tokenSlug === draft.tokenSlug) : [];
  const same = theirs.find((l) => l.kind === kind);
  const beside = same ? undefined : theirs[0];

  const total = readAmount(draft.total);
  const given = draft.given.trim() ? readAmount(draft.given) : 0;
  // To the cent, because 0.3 less 0.1 is not 0.2 to a computer.
  const sends = total !== null && given !== null ? Math.round((total - given) * 100) / 100 : 0;
  const willSend = amountOf(sends, token);
  const held = person ? amountOf(person.holds[draft.tokenSlug] ?? 0, token) : "";
  const { name } = same ?? beside ?? { name: "" };
  const has = same ?? beside ? amountOf((same ?? beside)!.amount, token) : "";

  const save = async () => {
    if (typed === "several") return setRefused(t({ message: "More than one member has that name. Name this one by their email, in a sheet, so it reaches the right person.", context: "launch contributions panel" }));
    if (!person) return setRefused(t({ message: "Choose a person from the list of names. Somebody who is not on it has no account here yet, or has left.", context: "launch contributions panel" }));
    setBusy(true);
    setRefused("");
    // The revision of the line as it stands on this page now: after a refusal the list is read again, so what is
    // replaced is always what the founder can see above the form.
    const revision = list.lines.find((l) => l.id === draft.id)?.revision ?? 0;
    const body = { userId: person.id, tokenSlug: draft.tokenSlug, total: draft.total, given: draft.given, kind, reason: draft.reason, revision };
    const r = draft.id ? await send(`/api/launch/contributions/${draft.id}`, "PUT", body) : await send("/api/launch/contributions", "POST", body);
    setBusy(false);
    if (!r.ok) {
      setRefused(said(r.data));
      // Somebody else may have added or changed it: read the list again so their line is in sight.
      onStale();
      return;
    }
    onSaved(String(r.data?.id ?? draft.id ?? ""), draft);
  };

  return (
    <form
      className={`${TILE} flex flex-col gap-3`}
      aria-label={draft.id ? t({ message: "Change a line", context: "launch contributions panel" }) : t({ message: "Add a person", context: "launch contributions panel" })}
      data-contributions-form={draft.id ?? "new"}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="flex flex-col gap-1">
        <span className={LABEL}><Trans context="launch contributions panel">Who</Trans></span>
        {/* textbox-ok: a name picked from the village's own members, not written */}
        <input list="contribution-people" className={INPUT} value={draft.who} onChange={(e) => set({ who: e.target.value })} placeholder={t({ message: "Start typing a name", context: "launch contributions panel" })} autoComplete="off" autoFocus={!draft.id} />
        <datalist id="contribution-people">
          {list.people.map((p) => (
            <option key={p.id} value={personWords(p)} />
          ))}
        </datalist>
      </label>
      <label className="flex flex-col gap-1">
        <span className={LABEL}><Trans context="launch contributions panel">Token</Trans></span>
        <select className={INPUT} value={draft.tokenSlug} onChange={(e) => set({ tokenSlug: e.target.value })}>
          {list.tokens.map((tk) => (
            <option key={tk.slug} value={tk.slug}>{tk.name}</option>
          ))}
        </select>
        {held ? <span className={HINT} data-contributions-holds="">{t({ message: `Their wallet holds ${held} now.`, context: "launch contributions panel" })}</span> : null}
      </label>
      {same || beside ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-notice/70 p-3" role="status" data-already-listed={same ? "same" : "beside"}>
          <p className="m-0 text-sm text-foreground">
            {same
              ? t({ message: `${name} already has a line: ${has}.`, context: "launch contributions panel" })
              : t({ message: `${name} also has a line of ${has}. Both will be sent.`, context: "launch contributions panel" })}
          </p>
          <button type="button" className={BTN_SECONDARY} onClick={() => onChange((same ?? beside)!)}>
            <Trans context="launch contributions panel">Change that line</Trans>
          </button>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col justify-end gap-1">
          <span className={LABEL}><Trans context="launch contributions panel">What they gave, in this token</Trans></span>
          {/* textbox-ok: a number, never spoken */}
          <input className={INPUT} inputMode="decimal" autoComplete="off" autoFocus={!!draft.id} value={draft.total} onChange={(e) => set({ total: e.target.value })} />
        </label>
        <label className="flex flex-col justify-end gap-1">
          <span className={LABEL}><Trans context="launch contributions panel">Already given to them for it</Trans></span>
          {/* textbox-ok: a number, never spoken */}
          <input className={INPUT} inputMode="decimal" autoComplete="off" value={draft.given} onChange={(e) => set({ given: e.target.value })} placeholder="0" />
        </label>
      </div>
      <p className="m-0 text-sm font-semibold text-foreground empty:hidden" role="status" data-contributions-sends="">
        {sends > 0 ? t({ message: `The launch will send ${willSend}.`, context: "launch contributions panel" }) : ""}
      </p>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
        <input type="checkbox" className={TICK} checked={draft.cash} onChange={(e) => set({ cash: e.target.checked })} />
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

function SheetReader({ list, onSaved }: { list: FounderList; onSaved: () => void }) {
  const { t } = useLingui();
  const [rows, setRows] = useState<Array<{ at: number; cells: Record<string, string> }>>([]);
  const [preview, setPreview] = useState<any>(null);
  const [refused, setRefused] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  const look = async (sheet: typeof rows) => {
    const r = await send("/api/launch/contributions/import", "POST", { rows: sheet.map((x) => x.cells) });
    if (r.ok) setPreview(r.data);
    else setRefused(said(r.data));
  };
  const read = async (file: File) => {
    setRefused("");
    setDone("");
    setPreview(null);
    const sheet = readSheetRows(await file.text());
    setRows(sheet);
    await look(sheet);
  };
  const { added = 0, changed = 0, unchanged = 0 } = preview ?? {};
  const saving = added + changed;
  const refusedRows = preview?.refused.length ?? 0;
  const rowOf = (r: any) => {
    const was = amountOf(r.sendBefore ?? 0, r.tokenName);
    return (
      <li key={r.row} className="flex flex-col border-t border-border pt-2">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 break-words font-medium text-foreground">{personWords(r)}</span>
          <span className="shrink-0 text-right font-semibold text-foreground">{amountOf(r.send, r.tokenName)}</span>
        </span>
        <span className="text-muted-foreground">
          {r.change === "add"
            ? t({ message: "A new line.", context: "launch contributions panel, what a row of the sheet does" })
            : r.change === "same"
              ? t({ message: "On the list already. Nothing changes.", context: "launch contributions panel, what a row of the sheet does" })
              : r.sendBefore === r.send
                ? t({ message: "The amount to send stays, the rest changes.", context: "launch contributions panel, what a row of the sheet does" })
                : t({ message: `It was ${was}.`, context: "launch contributions panel, what a row of the sheet does" })}
          {r.kind === "cash" ? ` ${t({ message: "Given in cash.", context: "launch contributions panel" })}` : ""}
        </span>
        {r.givenDown ? (
          <span className="text-destructive" data-given-down="">
            <Trans context="launch contributions panel">This sheet counts less as already given than the list does, so more would be sent.</Trans>
          </span>
        ) : null}
      </li>
    );
  };
  const adds = added ? t({ message: plural(added, { one: "# line to add.", other: "# lines to add." }), context: "launch contributions panel" }) : "";
  const changes = changed ? t({ message: plural(changed, { one: "# line to change.", other: "# lines to change." }), context: "launch contributions panel" }) : "";
  const save = async () => {
    setBusy(true);
    setRefused("");
    const r = await send("/api/launch/contributions/import", "POST", { rows: rows.map((x) => x.cells), dryRun: false, revision: preview.revision });
    setBusy(false);
    if (!r.ok) {
      // Another founder changed the list since this was read: read it against the list as it stands, to be looked at again.
      if (r.data?.code !== "launch.contributionsChanged") return setRefused(said(r.data));
      setRefused(t({ message: "Somebody else changed the list, so the sheet was read again. Look at it once more, then save.", context: "launch contributions panel" }));
      return look(rows);
    }
    const saved = saving;
    setDone(t({ message: plural(saved, { one: "# line saved.", other: "# lines saved." }), context: "launch contributions panel" }));
    setPreview(null);
    onSaved();
  };

  return (
    <details className={TILE} data-contributions-sheet="">
      <summary className="min-h-11 cursor-pointer py-2 font-medium text-foreground"><Trans context="launch contributions panel">Read in a sheet</Trans></summary>
      <div className="flex flex-col items-start gap-3">
        <p className={`${HINT} m-0`}>
          <Trans context="launch contributions panel">A CSV file whose first row names the columns: member, token, amount, given, kind, reason. Under kind, write cash or other. Nothing is saved until you have read what it would do.</Trans>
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
        {list.lines.length === 0 ? (
          <button type="button" className={BTN_SECONDARY} onClick={() => saveFile("given-before.csv", writeSheet([]))}>
            <Trans context="launch contributions panel">Save an empty sheet to fill in</Trans>
          </button>
        ) : null}
        {refused ? <p role="alert" className="m-0 text-sm text-destructive">{refused}</p> : null}
        {done ? <p role="status" className="m-0 text-sm font-semibold text-foreground" data-contributions-saved="">{done}</p> : null}
        {preview ? (
          <div className="flex w-full flex-col items-start gap-3" data-contributions-preview="">
            <p className="m-0 text-sm font-semibold text-foreground" role="status" data-contributions-summary="">
              {[
                adds,
                changes,
                unchanged ? t({ message: plural(unchanged, { one: "# row changes nothing.", other: "# rows change nothing." }), context: "launch contributions panel" }) : "",
                refusedRows ? t({ message: plural(refusedRows, { one: "# row could not be read.", other: "# rows could not be read." }), context: "launch contributions panel" }) : "",
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
            <ul className="m-0 flex w-full list-none flex-col gap-2 p-0 text-sm">
              {preview.rows.filter((r: any) => r.givenDown).map(rowOf)}
              {preview.refused.map((r: any) => {
                const row = rows[r.row - 1]?.at ?? r.row;
                const who = rows[r.row - 1]?.cells.member ?? "";
                const why = said({ code: r.reason, error: r.message });
                return (
                  <li key={`r${r.row}`} className="border-t border-border pt-2 text-destructive">
                    {who ? t({ message: `Row ${row}, ${who}: ${why}`, context: "launch contributions panel" }) : t({ message: `Row ${row}: ${why}`, context: "launch contributions panel" })}
                  </li>
                );
              })}
              {preview.rows.filter((r: any) => !r.givenDown).map(rowOf)}
            </ul>
            {saving > 0 ? (
              <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void save()}>
                {t({ message: plural(saving, { one: "Save # line to the list", other: "Save # lines to the list" }), context: "launch contributions panel" })}
              </button>
            ) : (
              <p className={`${HINT} m-0`}><Trans context="launch contributions panel">There is nothing in it to save.</Trans></p>
            )}
          </div>
        ) : null}
      </div>
    </details>
  );
}

/* ── The panel ────────────────────────────────────────────────────────────── */

/** Past this many lines the way in at the top is a long scroll from the end, so it stands there too. */
const LONG = 5;

/** What an act answered, beside the thing it was about: `top` or `end` for a way in, or a line's id. */
interface Told {
  at: string;
  text: string;
  bad?: boolean;
}

function Say({ told, at }: { told: Told | null; at: string }) {
  if (told?.at !== at) return null;
  return told.bad ? (
    <p role="alert" className="m-0 text-sm text-destructive">{told.text}</p>
  ) : (
    <p role="status" className="m-0 text-sm font-semibold text-foreground" data-contributions-told="">{told.text}</p>
  );
}

export default function ContributionsPanel({ onChanged }: { onChanged: () => void }) {
  const { t } = useLingui();
  const root = useRef<HTMLElement>(null);
  const [list, setList] = useState<FounderList | null>(null);
  const [unread, setUnread] = useState("");
  const [told, setTold] = useState<Told | null>(null);
  /** The open form: for a line, or for a new person at the top or the end of the list. */
  const [draft, setDraft] = useState<{ at: string; start: Draft } | null>(null);
  /** The line just taken off, so it can be put back where it was. */
  const [undone, setUndone] = useState<ContributionLine | null>(null);
  /** The token the last line was in: twenty people are usually listed in one token. */
  const [lastToken, setLastToken] = useState("");
  /** What takes the focus once it is drawn, so the hand and a screen reader stay where the act was. */
  const next = useRef("");

  const load = useCallback(async (): Promise<FounderList | null> => {
    const r = await send("/api/launch/contributions", "GET");
    setUnread(r.ok ? "" : said(r.data));
    if (r.ok) setList(r.data);
    return r.ok ? r.data : null;
  }, []);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    const el = next.current ? root.current?.querySelector<HTMLElement>(next.current) : null;
    if (!el) return;
    next.current = "";
    el.focus();
  });

  const wayIn = (at: string) => `[data-contributions-add="${at}"] > button`;
  const changeOf = (id: string) => `[data-contribution="${id}"] [data-line-change]`;
  const openForm = (at: string, start: Draft) => {
    setTold(null);
    setUndone(null);
    setDraft({ at, start });
  };
  const closeForm = () => {
    if (draft) next.current = draft.start.id ? changeOf(draft.start.id) : wayIn(draft.at);
    setDraft(null);
  };
  const saved = async (id: string, d: Draft) => {
    setLastToken(d.tokenSlug);
    const name = d.who.replace(/ \(@[^)]*\)$/, "");
    const added = !d.id;
    setTold({ at: added ? (draft?.at ?? "top") : id, text: added ? t({ message: `${name} is on the list.`, context: "launch contributions panel" }) : t({ message: "Saved.", context: "launch contributions panel" }) });
    closeForm();
    await load();
    onChanged();
  };
  const takeOff = async (l: ContributionLine) => {
    setTold(null);
    const r = await send(`/api/launch/contributions/${l.id}?revision=${l.revision}`, "DELETE");
    if (r.ok) {
      setUndone(l);
      next.current = "[data-contributions-undo] button";
    }
    const fresh = await load();
    // Said after the list is read again, beside the line as it now stands, or above the list when it is gone.
    if (!r.ok) setTold({ at: fresh?.lines.some((x) => x.id === l.id) ? l.id : "top", text: said(r.data), bad: true });
    onChanged();
  };
  /** A save was refused, so the list is read again. A line somebody else took off takes its form with it, and says so. */
  const stale = async (id: string | null) => {
    const fresh = await load();
    if (!id || !fresh || fresh.lines.some((l) => l.id === id)) return;
    setDraft(null);
    setTold({ at: "top", text: t({ message: "Somebody else took that line off the list, so the change was not saved.", context: "launch contributions panel" }), bad: true });
  };
  const putBack = async (l: ContributionLine) => {
    setTold(null);
    const r = await send("/api/launch/contributions", "POST", { userId: l.userId, tokenSlug: l.tokenSlug, total: l.total, given: l.given, kind: l.kind, reason: l.reason });
    await load();
    if (r.ok) {
      const id = String(r.data?.id ?? "");
      setUndone(null);
      next.current = changeOf(id);
      setTold({ at: id, text: t({ message: "Back on the list.", context: "launch contributions panel" }) });
    } else setTold({ at: "undo", text: said(r.data), bad: true });
    onChanged();
  };
  const answerNone = async (none: boolean) => {
    const r = await send("/api/launch/contributions/none", "PUT", { none });
    setTold(r.ok ? null : { at: "top", text: said(r.data), bad: true });
    await load();
    onChanged();
  };

  if (!list) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className={`m-0 ${unread ? "text-sm text-destructive" : HINT}`} role={unread ? "alert" : "status"}>
          {unread || t({ message: "Reading the list.", context: "road to launch, the list of contributions is loading" })}
        </p>
        {unread ? (
          <button type="button" className={BTN_SECONDARY} onClick={() => void load()}>
            <Trans context="launch contributions panel">Read the list again</Trans>
          </button>
        ) : null}
      </div>
    );
  }

  const open = !list.shut;
  const count = list.lines.length;
  const blank: Draft = { id: null, who: "", tokenSlug: list.tokens.some((k) => k.slug === lastToken) ? lastToken : (list.tokens[0]?.slug ?? ""), total: "", given: "", cash: false, reason: "" };
  const form = (d: { at: string; start: Draft }): ReactNode => (
    <LineForm key={d.start.id ?? "new"} list={list} start={d.start} onSaved={(id, x) => void saved(id, x)} onStale={() => void stale(d.start.id)} onClose={closeForm} onChange={(l) => setDraft({ at: l.id, start: draftOf(l) })} />
  );
  const total = totalSentence(list.summary);
  const add = (at: "top" | "end", first: boolean): ReactNode => (
    <div className="flex flex-col items-start gap-3" data-contributions-add={at}>
      {total ? <p className="m-0 font-semibold text-foreground" data-contribution-totals="">{total}</p> : null}
      <Say told={told} at={at} />
      {open && !draft ? (
        <button type="button" className={first ? BTN_PRIMARY : BTN_NOTICE} onClick={() => openForm(at, blank)}>
          <Trans context="launch contributions panel">Add a person</Trans>
        </button>
      ) : null}
      {draft?.at === at ? <div className="w-full">{form(draft)}</div> : null}
    </div>
  );

  // A line taken off keeps its place while it can still be put back, so its undo stands where the thumb is.
  const shown = undone && !list.lines.some((l) => l.id === undone.id) ? [...list.lines, undone].sort((a, b) => a.name.localeCompare(b.name) || a.tokenName.localeCompare(b.tokenName)) : list.lines;

  return (
    <section ref={root} className="flex flex-col gap-4" data-contributions="" aria-label={t({ message: "What people gave before the Game began", context: "launch contributions panel" })}>
      {list.shut ? (
        <div className={`${TILE} flex flex-col items-start gap-1`} role="status" data-contributions-shut={list.shut.code}>
          <p className="m-0 text-base text-foreground">
            {list.shut.code === "open"
              ? t({ message: "The launch vote is open with this list, so it cannot change. To stop it, vote no: one no holds the launch, and the list opens again when the vote ends.", context: "launch contributions panel" })
              : list.shut.code === "landing"
                ? t({ message: "The launch vote has passed and has not taken effect yet. Nothing on this list has been sent, and the list cannot change.", context: "launch contributions panel" })
                : t({ message: "The launch vote has carried, so this list cannot change any more. A correction now is a mint request, made by a steward or the Treasury role.", context: "launch contributions panel" })}
          </p>
          {list.shut.code === "carried" && count ? <p className="m-0 font-semibold text-foreground" data-contributions-sent="">{sentSentence(list.lines)}</p> : null}
          {list.shut.ballotId ? (
            <Link href={`/decisions/${list.shut.ballotId}`} className={LINK_DOOR}>
              <Trans context="launch contributions panel">Read the vote</Trans>
            </Link>
          ) : null}
        </div>
      ) : (
        <p className="m-0 text-base text-foreground">
          <Trans context="launch contributions panel">Nothing moves until the launch vote carries. Then each person is sent what stands on their line, once.</Trans>
        </p>
      )}
      {unread ? <p role="alert" className="m-0 text-sm text-destructive">{unread}</p> : null}

      {add("top", true)}

      <p className={`${HINT} m-0`}>
        <Trans context="launch contributions panel">Every founding member reads this whole list. Each person reads their own line.</Trans>
        {list.shut?.code === "carried" ? null : (
          <>
            {" "}
            <Trans context="launch contributions panel">After the launch, balances show on profiles as they always do; each person can hide theirs.</Trans>
          </>
        )}
      </p>

      {shown.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {shown.map((l) => {
            const gone = l.id === undone?.id;
            const { name, enteredBy, changedBy } = l;
            const amount = amountOf(l.amount, l.tokenName);
            if (gone) {
              return (
                <li key={l.id} className={`${TILE} flex flex-col items-start gap-2`} data-contributions-undo="">
                  <span className="text-sm text-foreground" role="status">{t({ message: `Taken off: ${name}, ${amount}.`, context: "launch contributions panel" })}</span>
                  <Say told={told} at="undo" />
                  <button type="button" className={BTN_NOTICE} onClick={() => void putBack(l)}>
                    <Trans context="launch contributions panel">Undo</Trans>
                  </button>
                </li>
              );
            }
            const standing = standingOf(l);
            const inAll = numberOf(l.total);
            const less = numberOf(l.given);
            const held = amountOf(l.held, l.tokenName);
            const moon = numberOf(l.waitingMoon);
            const mint = numberOf(l.waitingMint);
            return (
              <li key={l.id} className={`${TILE} flex flex-col gap-1`} data-contribution={l.id}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words font-medium text-foreground">{personWords(l)}</span>
                  <span className="shrink-0 text-right font-semibold text-foreground">{amount}</span>
                </span>
                <span className="break-words text-sm text-foreground">{l.reason}</span>
                <span className={HINT}>
                  {[
                    l.given ? t({ message: `${inAll} in all, less ${less} already given to them.`, context: "launch contributions panel" }) : "",
                    l.kind === "cash" ? t({ message: "Given in cash.", context: "launch contributions panel" }) : "",
                    t({ message: `Their wallet holds ${held} now.`, context: "launch contributions panel" }),
                    l.waitingMoon ? t({ message: `${moon} from a moon is also waiting for them.`, context: "launch contributions panel" }) : "",
                    l.waitingMint ? t({ message: `A mint request for ${mint} is waiting for a second signer.`, context: "launch contributions panel" }) : "",
                    enteredBy && changedBy
                      ? t({ message: `Added by ${enteredBy}, changed by ${changedBy}.`, context: "launch contributions panel" })
                      : enteredBy
                        ? t({ message: `Added by ${enteredBy}.`, context: "launch contributions panel" })
                        : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </span>
                {l.state === "sent" ? (
                  <span className={`${CHIP_SOFT} mt-1 self-start`} data-contribution-standing="sent">{standing}</span>
                ) : standing ? (
                  <span className={`text-sm font-medium ${l.state === "held" ? "text-destructive" : "text-foreground"}`} data-contribution-standing={l.state}>{standing}</span>
                ) : null}
                {l.mintCanHelp ? (
                  <span className="text-sm text-foreground">
                    <Trans context="launch contributions panel">If it is still owed, a steward or the Treasury role can send it with a mint request. This list does not see that mint.</Trans>
                  </span>
                ) : null}
                <Say told={told} at={l.id} />
                {open && !draft ? (
                  <span className="mt-1 flex flex-wrap gap-2">
                    <button type="button" className={BTN_SECONDARY} data-line-change="" aria-label={t({ message: `Change the line for ${name}`, context: "launch contributions panel, a button read aloud" })} onClick={() => openForm(l.id, draftOf(l))}>
                      <Trans context="launch contributions panel">Change</Trans>
                    </button>
                    <button type="button" className={BTN_SECONDARY} aria-label={t({ message: `Take off the line for ${name}`, context: "launch contributions panel, a button read aloud" })} onClick={() => void takeOff(l)}>
                      <Trans context="launch contributions panel">Take off</Trans>
                    </button>
                  </span>
                ) : null}
                {draft?.at === l.id ? <div className="mt-2">{form(draft)}</div> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={`${HINT} m-0`}>
          {list.summary.none
            ? t({ message: "A founder has said nobody gave anything before.", context: "launch contributions panel" })
            : open
              ? t({ message: "Nobody is listed yet.", context: "launch contributions panel" })
              : t({ message: "Nobody is on the list.", context: "launch contributions panel" })}
        </p>
      )}

      {open && count > LONG ? add("end", false) : null}

      {open && count === 0 && !draft ? (
        <button type="button" className={`${BTN_SECONDARY} self-start`} onClick={() => void answerNone(!list.summary.none)}>
          {list.summary.none ? t({ message: "Take that answer back", context: "launch contributions panel" }) : t({ message: "Nobody gave anything before", context: "launch contributions panel" })}
        </button>
      ) : null}
      {/* Kept while a form is open, only out of sight: a sheet that was read and not saved is still there after it. */}
      {open ? (
        <div hidden={!!draft}>
          <SheetReader list={list} onSaved={() => { void load(); onChanged(); }} />
        </div>
      ) : null}
      {count ? (
        <button type="button" className={`${BTN_SECONDARY} self-start`} onClick={() => saveFile("given-before.csv", writeSheet(list.lines))}>
          {t({ message: plural(count, { one: "Save the one line as a sheet", other: "Save all # lines as a sheet" }), context: "launch contributions panel" })}
        </button>
      ) : null}
    </section>
  );
}
