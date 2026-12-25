/**
 * The founders' list as a sheet: saved out, and read in with a look at what it would do before anything is saved.
 * The server reads every row exactly as it reads a typed line (importSheet, server/lib/launchContributions.ts).
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import type { ContributionLine } from "@shared/launchContributions";
import { BTN_PRIMARY, BTN_SECONDARY, HINT, TILE } from "@/components/journey/look";
import { Act, CHANGED, Say, said, send } from "./contributionCalls";
import { amountOf } from "./launchListWords";
import WhoAndAmount from "./WhoAndAmount";

interface Row {
  /** The number a spreadsheet shows beside it. */
  at: number;
  cells: Record<string, string>;
}

/** Every row that holds anything. Commas, semicolons or tabs between the cells; a quoted cell may hold any of them. The mark `cellOf` puts before a formula comes off again. */
export function readSheetRows(text: string): Row[] {
  const clean = text.replace(/^\uFEFF/, "");
  const sep = ["\t", ";"].find((s) => clean.split("\n", 1)[0].includes(s)) ?? ",";
  const rows: string[][] = [[]];
  for (const [, quoted, plain, end] of Array.from(clean.matchAll(new RegExp(`(?:"((?:[^"]|"")*)"|([^${sep}\\r\\n]*))(${sep}|\\r?\\n|\\r|$)`, "g")))) {
    rows[rows.length - 1].push((quoted?.replace(/""/g, '"') ?? plain).trim().replace(/^'(?=[=+\-@])/, ""));
    if (end && end !== sep) rows.push([]);
  }
  const [head, ...body] = rows;
  return body.map((r, i) => ({ at: i + 2, cells: Object.fromEntries(head.map((h, k) => [h.toLowerCase(), r[k] ?? ""])) })).filter((r) => Object.values(r.cells).some(Boolean));
}

/** A cell another program will not run: a leading = + - or @ is made text. */
const cellOf = (v: string | number) => {
  const safe = String(v).replace(/^[=+\-@]/, "'$&");
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const writeSheet = (lines: readonly ContributionLine[]): string =>
  ["member,token,amount,given,kind,reason", ...lines.map((l) => [l.handle || l.name, l.tokenSlug, l.total, l.given, l.kind, l.reason].map(cellOf).join(","))].join("\r\n");

function saveSheet(lines: readonly ContributionLine[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF" + writeSheet(lines)], { type: "text/csv" }));
  a.download = "given-before.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function ContributionsSheet({ lines, shut, onSaved }: { lines: readonly ContributionLine[]; shut: boolean; onSaved: () => void }) {
  const { t } = useLingui();
  const count = lines.length;
  const [rows, setRows] = useState<Row[]>([]);
  const [preview, setPreview] = useState<any>(null);
  const [told, setTold] = useState({ text: "", bad: false });
  const tell = (text = "", bad = false) => setTold({ text, bad });
  const [busy, setBusy] = useState(false);

  const ask = (sheet: Row[], more = {}) => send("POST", "/import", { rows: sheet.map((r) => r.cells), ...more });
  const look = async (sheet: Row[]) => {
    const r = await ask(sheet);
    setPreview(r.ok ? r.data : null);
    if (!r.ok) tell(said(r.data), true);
  };
  const read = async (file: File) => {
    tell();
    // What the last sheet would do goes first: its rows are named by where they stood in that sheet.
    setPreview(null);
    const sheet = readSheetRows(await file.text().catch(() => ""));
    // A workbook, or columns under other names: said once, where every row would be refused alike.
    if (sheet.length && !("member" in sheet[0].cells)) {
      return tell(t({ message: "That file was not read. It has to be a CSV file whose first row names the columns: member, token, amount, given, kind, reason.", context: "launch contributions panel" }), true);
    }
    setRows(sheet);
    await look(sheet);
  };
  const { added = 0, changed = 0, unchanged = 0, refused = [] } = preview ?? {};
  const unread = refused.length;
  const saving = added + changed;
  const save = async () => {
    setBusy(true);
    const r = await ask(rows, { dryRun: false, revision: preview.revision });
    setBusy(false);
    if (r.ok) {
      tell(t({ message: plural(saving, { one: "# line saved.", other: "# lines saved." }), context: "launch contributions panel" }));
      setPreview(null);
      return onSaved();
    }
    if (r.data?.code !== CHANGED) return tell(said(r.data), true);
    // Another founder changed the list since: read the sheet against the list as it stands, to be looked at once more.
    tell(t({ message: "Somebody else changed the list, so the sheet was read again. Look at it once more, then save.", context: "launch contributions panel" }), true);
    await look(rows);
  };
  const line = (r: any) => {
    const was = amountOf(r.sendBefore ?? 0, r.tokenName);
    return (
      <li key={r.row} className="flex flex-col border-t border-border pt-2">
        <WhoAndAmount who={r} amount={amountOf(r.send, r.tokenName)} />
        <span className="text-muted-foreground">
          {r.change === "add"
            ? t({ message: "A new line.", context: "launch contributions panel, what a row of the sheet does" })
            : t({ message: `On the list now: ${was}.`, context: "launch contributions panel, what a row of the sheet does" })}
        </span>
        {r.givenDown ? (
          <span className="text-destructive">
            {t({ message: "This sheet counts less as already given than the list does, so more would be sent.", context: "launch contributions panel" })}
          </span>
        ) : null}
      </li>
    );
  };

  const out = (
    <Act onClick={() => saveSheet(lines)}>
      {t({ message: plural(count, { 0: "Save an empty sheet to fill in", one: "Save the one line as a sheet", other: "Save all # lines as a sheet" }), context: "launch contributions panel" })}
    </Act>
  );
  // A list that cannot change can still be kept.
  if (shut) return count ? out : null;
  return (
    <>
    {out}
    <details className={`${TILE} w-full`}>
      <summary className="min-h-11 cursor-pointer py-2 font-medium text-foreground">{t({ message: "Read in a sheet", context: "launch contributions panel" })}</summary>
      <div className="flex flex-col items-start gap-3">
        <p className={`${HINT} m-0`}>
          {t({ message: "A CSV file whose first row names the columns: member, token, amount, given, kind, reason. Under kind, write cash or other. Nothing is saved until you have read what it would do.", context: "launch contributions panel" })}
        </p>
        {/* The browser's own file button speaks the browser's language, so it is hidden behind ours. */}
        <label className={`${BTN_SECONDARY} cursor-pointer focus-within:ring-2 focus-within:ring-ring`}>
          {t({ message: "Choose a sheet", context: "launch contributions panel" })}
          <input
            type="file"
            accept=".csv,.tsv,.txt"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void read(file);
              e.target.value = "";
            }}
          />
        </label>
        <Say {...told} />
        {preview ? (
          <>
            <Say
              text={t({
                message: `${plural(added, { 0: "", one: "# line to add. ", other: "# lines to add. " })}${plural(changed, { 0: "", one: "# line to change. ", other: "# lines to change. " })}${plural(unchanged, { 0: "", one: "# row changes nothing. ", other: "# rows change nothing. " })}${plural(unread, { 0: "", one: "# row could not be read.", other: "# rows could not be read." })}`,
                context: "launch contributions panel",
              })}
            />
            <ul className="m-0 flex w-full list-none flex-col gap-2 p-0 text-sm">
              {/* The server puts what counts less as already given first. What could not be read stands last, beside the button that leaves it out. */}
              {preview.rows.map(line)}
              {refused.map((r: any) => {
                const { at: row, cells } = rows[r.row - 1];
                const who = cells.member ?? "?";
                const why = said({ code: r.reason, error: r.message });
                return (
                  <li key={`r${r.row}`} className="border-t border-border pt-2 text-destructive">
                    {t({ message: `Row ${row} (${who}): ${why}`, context: "launch contributions panel" })}
                  </li>
                );
              })}
            </ul>
            {saving ? (
              <Act look={BTN_PRIMARY} disabled={busy} onClick={() => void save()}>
                {t({ message: plural(saving, { one: "Save # line to the list", other: "Save # lines to the list" }), context: "launch contributions panel" })}
              </Act>
            ) : null}
          </>
        ) : null}
      </div>
    </details>
    </>
  );
}
