/**
 * THE CROWDPOOL ROOM'S LOTS (ROOM-3's table, R23's masterplan, Q19's import with a dry run).
 *
 * THE MASTERPLAN is the map's own: `MasterplanCard` (components/map/MapSlate.tsx), the one upload behind the map's
 * route and power (`map.edit`), used here unchanged, so the village keeps one plan and the founder's agent reads the
 * same file. With none kept, the room says so and offers it.
 *
 * THE LOTS come from it through the contract's pinned CSV (`shared/crowdpool/lots.ts`): the room runs the contract's own
 * `parseLotCsv` on the chosen file at once, as the dry run, and sends the same text to ENGINE's import only when a
 * person presses Keep. Kept lots arrive as drafts (`confirmed: false`), like the founder's agent's drafts, and take no
 * offer until a steward confirms them here (ENGINE's `POST /lots/confirm`).
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { KitAct } from "@/components/kit/KitAct";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, HINT } from "@/components/journey/look";
import { MasterplanCard } from "@/components/map/MapSlate";
import { LOT_CSV_COLUMNS, parseLotCsv, type LotImport } from "@shared/crowdpool/lots";
import { minorDigits } from "@shared/seatSettings";
import { ModuleOff } from "./ModuleOffNote";
import { confirmLots, CROWDPOOL_ROUTES, getJson, importLots, isMasterplan, type Got, type MasterplanSeen } from "./CrowdpoolApi";
import { whenText } from "./CrowdpoolWords";
import { SaidLine, type Said } from "./CrowdpoolSetup";
import type { PartProps } from "./CrowdpoolRoom";
import { CategoryDescription } from "./CrowdpoolDescription";

export function LotsPart(props: PartProps) {
  const { token, board, fig, w, reload } = props;
  const { t } = useLingui();
  const s = board.settings;
  const [plan, setPlan] = useState<Got<{ masterplan: MasterplanSeen | null }>>({ phase: "loading" });
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  useEffect(() => {
    let live = true;
    void getJson(CROWDPOOL_ROUTES.masterplan, token, isMasterplan).then((g) => live && setPlan(g));
    return () => {
      live = false;
    };
  }, [token]);
  const held = (h: "confirmed" | "shortlisted" | "open") =>
    h === "confirmed" ? t({ message: "Confirmed", context: "the Store, Crowdpool: a lot held by a confirmed offer" }) : h === "shortlisted" ? t({ message: "Shortlisted", context: "the Store, Crowdpool: a lot held on the shortlist" }) : t({ message: "Open", context: "the Store, Crowdpool: a lot nobody holds" });
  const drafts = fig.lots.filter((l) => l.draft);
  const confirm = async () => {
    setBusy(true);
    setSaid(null);
    const r = await confirmLots(token, board.campaign.id, drafts.map((l) => l.lot.id));
    setBusy(false);
    if (r.ok) reload();
    else setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
  };
  return (
    <section className="space-y-6" aria-labelledby="cp-lots-h" data-crowdpool-lots="">
      <h3 id="cp-lots-h" tabIndex={-1} className="font-display text-xl text-card-foreground">{t({ message: "Lots", context: "the Store, Crowdpool: a section" })}</h3>

      <div className={`${CARD} space-y-3`} data-crowdpool-masterplan={plan.phase === "ready" ? (plan.body.masterplan ? "kept" : "none") : plan.phase}>
        <h4 className="font-semibold text-foreground">{t({ message: "The masterplan", context: "the Store, Crowdpool: a group" })}</h4>
        {plan.phase === "loading" ? (
          <p className={HINT} role="status">{t({ message: "Reading the masterplan.", context: "the Store, Crowdpool: while the masterplan loads" })}</p>
        ) : plan.phase === "off" ? (
          <>
            <p className="text-sm text-foreground">{t({ message: "The masterplan is kept by the map, and the map is off.", context: "the Store, Crowdpool: the map module is off" })}</p>
            <ModuleOff module={plan.module || "map"} />
          </>
        ) : plan.phase === "refused" ? (
          <p className={HINT}>{t({ message: "The masterplan opens to whoever may draft the map. Ask them to upload it, or to give you that power.", context: "the Store, Crowdpool: the masterplan read was refused" })}</p>
        ) : plan.phase !== "ready" ? (
          <p className="text-sm text-destructive">{t({ message: "The masterplan could not be read just now.", context: "the Store, Crowdpool: the masterplan read failed" })}</p>
        ) : (
          <>
            {plan.body.masterplan ? (
              <p className="text-sm text-foreground" data-crowdpool-masterplan-kept="">
                {t({ message: `Kept: ${plan.body.masterplan.originalName || plan.body.masterplan.filename}, uploaded ${whenText(plan.body.masterplan.uploadedAt, board.campaign.timeZone, w.locale)}. The lots are read from it.`, context: "the Store, Crowdpool: the masterplan kept" })}
              </p>
            ) : (
              <p className="text-sm text-foreground" data-crowdpool-masterplan-none="">
                {t({ message: "No masterplan is uploaded yet. Upload it here: the map keeps the same file, and the lots are read from it.", context: "the Store, Crowdpool: no masterplan yet" })}
              </p>
            )}
            <MasterplanCard />
          </>
        )}
      </div>

      {s.mode !== "lots" ? (
        <p className="text-sm text-foreground" data-crowdpool-lots-none="">{t({ message: "This campaign runs by places in the village, so it has no lots. Change how it runs in Settings.", context: "the Store, Crowdpool: lots in a campaign run by places" })}</p>
      ) : (
        <div id="cp-field-categories" tabIndex={-1} className="space-y-4" data-crowdpool-lot-table="">
          <div id="cp-field-lots" tabIndex={-1} />
          {drafts.length ? (
            <div className={`${CARD} space-y-3`} data-crowdpool-drafts={drafts.length}>
              <h4 className="font-semibold text-foreground">{t({ message: plural(drafts.length, { one: "# drafted lot waits for a steward", other: "# drafted lots wait for a steward" }), context: "the Store, Crowdpool: drafted lots" })}</h4>
              <p className={HINT}>{t({ message: "A drafted lot takes no offer and never shows in public until it is confirmed here.", context: "the Store, Crowdpool: what a draft lot is" })}</p>
              <ul className="space-y-1">
                {drafts.map((l) => (
                  <li key={l.lot.id} className="text-sm text-foreground" data-crowdpool-draft-lot={l.lot.id}>
                    {l.lot.label} · {s.categories.find((c) => c.id === l.lot.categoryId)?.label ?? l.lot.categoryId}
                    {l.minimumMinor !== null ? ` · ${w.wholeUp(l.minimumMinor)}` : ""} · {w.source[l.lot.source]}
                  </li>
                ))}
              </ul>
              <KitAct
                kind="everyday"
                does={t({ message: "Confirms these lots: offers may name them, and they count toward the target and show in public.", context: "the Store, Crowdpool: what confirming lots does" })}
                told={t({ message: "Nobody is told.", context: "the Store, Crowdpool: who is told" })}
                line={t({ message: "Confirms the drafted lots. Nobody is told.", context: "the Store, Crowdpool: confirming lots, one line" })}
              >
                <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void confirm()} data-crowdpool-confirm-lots="">
                  {t({ message: plural(drafts.length, { one: "Confirm the # drafted lot", other: "Confirm the # drafted lots" }), context: "the Store, Crowdpool: a button" })}
                </button>
              </KitAct>
              <SaidLine said={said} />
            </div>
          ) : null}
          {s.categories.length === 0 ? (
            <p className="text-sm text-foreground">{t({ message: "No lot categories yet. Import the lots below.", context: "the Store, Crowdpool: an empty lot table" })}</p>
          ) : (
            s.categories.map((c) => {
              const lots = fig.lots.filter((l) => l.lot.categoryId === c.id && !l.draft);
              // The plural is the count phrase alone; the sentence says each value once, by name (the edit-words shape rule).
              const minimum = w.wholeUp(c.minimumMinor);
              const lotCount = t({ message: plural(lots.length, { one: "# lot", other: "# lots" }), context: "the Store, Crowdpool: a count of lots" });
              return (
                <div key={c.id} className={`${CARD} space-y-3`} data-crowdpool-category={c.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="font-semibold text-foreground">{c.label}</h4>
                    <span className={HINT}>{t({ message: `Minimum ${minimum} · ${lotCount}`, context: "the Store, Crowdpool: a lot category's line" })}</span>
                  </div>
                  <CategoryDescription token={token} board={board} w={w} reload={reload} category={c} />
                  <ul className="space-y-2">
                    {lots.map((l) => (
                      <li key={l.lot.id} className="store-figure flex flex-wrap items-center justify-between gap-3" data-crowdpool-lot={l.lot.id} data-held={l.held}>
                        <span className="text-sm text-foreground">
                          {l.lot.label}
                          {l.lot.minimumMinor !== null ? ` · ${t({ message: `priced on its own at ${w.wholeUp(l.lot.minimumMinor)}`, context: "the Store, Crowdpool: a lot with its own minimum" })}` : ""}
                          {l.lot.placeRef ? ` · ${t({ message: "on the map", context: "the Store, Crowdpool: a lot linked to a place" })}` : ""}
                        </span>
                        <span className="flex flex-wrap items-center gap-2">
                          {l.queue.length ? <span className={HINT}>{t({ message: `Wanted by ${l.queue.length}`, context: "the Store, Crowdpool: offers ranking a lot" })}</span> : null}
                          <span className={CHIP_SOFT}>{held(l.held)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
          <LotImportBox {...props} />
        </div>
      )}
    </section>
  );
}

/** A file's text, through `FileReader` where `Blob.text` is missing. */
function textOf(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ""));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

/** Under this many whole units, a lot's or category's minimum is most likely a misread amount, and the dry run says so. */
export const SANE_MINIMUM_WHOLE = 1000;

function LotImportBox({ token, board, w, reload }: PartProps) {
  const { t } = useLingui();
  const currency = board.settings.currency;
  const [csv, setCsv] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [dry, setDry] = useState<LotImport | null>(null);
  const lotsWord = (n: number) => t({ message: plural(n, { one: "# lot", other: "# lots" }), context: "the Store, Crowdpool: a count of lots" });
  const categoriesWord = (n: number) => t({ message: plural(n, { one: "# category", other: "# categories" }), context: "the Store, Crowdpool: a count of lot categories" });
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const read = async (file: File) => {
    setSaid(null);
    setName(file.name);
    const text = await textOf(file);
    setCsv(text);
    // The dry run is the contract's own reading of the file: the same one ENGINE's import runs.
    setDry(parseLotCsv(text, currency));
  };
  const keep = async () => {
    if (csv === null) return;
    setBusy(true);
    const r = await importLots(token, board.campaign.id, csv, false);
    setBusy(false);
    if (r.ok) {
      // ENGINE answers the lots it added and the ones it skipped because the campaign already holds their ids.
      const body = r.body as { added?: unknown; skipped?: unknown } | null;
      const kept = Array.isArray(body?.added) ? body.added.length : null;
      const skipped = Array.isArray(body?.skipped) ? body.skipped.length : 0;
      const keptWords = kept === null
        ? t({ message: "Kept as drafts. Confirm them above.", context: "the Store, Crowdpool: the lots were kept as drafts, count unknown" })
        : t({ message: plural(kept, { one: "Kept as a draft: # lot. Confirm it above.", other: "Kept as drafts: # lots. Confirm them above." }), context: "the Store, Crowdpool: the lots were kept as drafts" });
      const skippedWords = skipped > 0 ? ` ${t({ message: plural(skipped, { one: "# lot was left out: the campaign already has its id.", other: "# lots were left out: the campaign already has their ids." }), context: "the Store, Crowdpool: lots the import skipped" })}` : "";
      setSaid({ text: keptWords + skippedWords });
      setDry(null);
      setCsv(null);
      reload();
    } else if (r.code === "LOTS_REFUSED" && dry && Array.isArray((r.extra as { problems?: unknown } | null)?.problems)) {
      // The server's own reading found problems: show them where the dry run's are, and keep nothing.
      setDry({ ...dry, problems: (r.extra as { problems: LotImport["problems"] }).problems });
      setSaid({ text: w.pressRefused(r.code, r.message), alert: true });
    } else
      setSaid({
        text: r.status === 404 && !r.code ? t({ message: "This village's server does not take a lot file yet. Nothing changed.", context: "the Store, Crowdpool: the import route not built yet" }) : w.pressRefused(r.code, r.message),
        alert: true,
      });
  };
  return (
    <div className={`${CARD} space-y-3`} data-crowdpool-import="">
      <h4 className="font-semibold text-foreground">{t({ message: "Import the lots", context: "the Store, Crowdpool: a group" })}</h4>
      <p className="text-sm text-foreground">
        {t({ message: `A CSV file with a header row and one row per lot. Its columns: ${LOT_CSV_COLUMNS.join(", ")}. The minimums are whole digits in the campaign's currency, with no thousands separators. The founder's own agent can write this file from the masterplan. The room reads it first and keeps nothing until you press Keep.`, context: "the Store, Crowdpool: how the lot import works" })}
      </p>
      {!currency ? <p className={HINT}>{t({ message: "Set the currency in Settings first: the minimums are read in it.", context: "the Store, Crowdpool: the import before a currency" })}</p> : null}
      <label className={`${BTN_SECONDARY} cursor-pointer`}>
        {t({ message: "Choose a CSV file", context: "the Store, Crowdpool: a button" })}
        <input
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          disabled={busy || !currency}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void read(f);
            e.target.value = "";
          }}
          data-crowdpool-import-file=""
        />
      </label>
      {dry ? (
        <div className="space-y-2" data-crowdpool-dry-run={dry.problems.length ? "problems" : "clean"}>
          {/* Each count is its own plural phrase, so one lot reads "1 lot" and one category "1 category". */}
          <p className="text-sm text-foreground" data-crowdpool-dry-count="">{t({ message: `${name}: ${lotsWord(dry.lots.length)} in ${categoriesWord(dry.categories.length)}.`, context: "the Store, Crowdpool: a dry run's count, each count already worded" })}</p>
          <ul className="space-y-1">
            {dry.categories.map((c) => (
              <li key={c.id} className={HINT}>
                {t({ message: `${c.label}: minimum ${w.wholeUp(c.minimumMinor)}, ${lotsWord(dry.lots.filter((l) => l.categoryId === c.id).length)}`, context: "the Store, Crowdpool: a dry run's category, its count of lots already worded" })}
                {c.description ? <span className="block text-foreground" data-crowdpool-dry-description={c.id}>{c.description}</span> : null}
              </li>
            ))}
          </ul>
          {(() => {
            // A sanity floor (the coordinator, 12 Dec): a minimum under 1,000 whole units is most often a misread
            // amount, so the room says so before anything is kept. It warns; the steward decides.
            const floor = SANE_MINIMUM_WHOLE * 10 ** minorDigits(currency || undefined);
            const low = [
              ...dry.categories.filter((c) => c.minimumMinor < floor).map((c) => `${c.label} (${w.wholeUp(c.minimumMinor)})`),
              ...dry.lots.filter((l) => l.minimumMinor !== null && l.minimumMinor < floor).map((l) => `${l.label} (${w.wholeUp(l.minimumMinor!)})`),
            ];
            return low.length ? (
              <p className="text-sm text-foreground" role="status" data-crowdpool-dry-low={low.length}>
                {t({ message: `These minimums read under ${SANE_MINIMUM_WHOLE.toLocaleString(w.locale)} ${currency}: ${low.join(", ")}. Check that the file wrote each amount in whole digits with no separators.`, context: "the Store, Crowdpool: a dry run's minimums that look too low" })}
              </p>
            ) : null;
          })()}
          {dry.problems.length ? (
            <ul className="space-y-1" data-crowdpool-dry-problems={dry.problems.length}>
              {dry.problems.map((p) => (
                <li key={`${p.line}-${p.code}-${p.column ?? ""}`} className="text-sm text-destructive" data-crowdpool-dry-problem={p.code}>
                  {p.column
                    ? t({ message: `Line ${p.line}, ${p.column}: ${w.lotProblem[p.code] ?? w.lotProblem.BAD_ROW}`, context: "the Store, Crowdpool: a row the import could not read, by column" })
                    : t({ message: `Line ${p.line}: ${w.lotProblem[p.code] ?? w.lotProblem.BAD_ROW}`, context: "the Store, Crowdpool: a row the import could not read" })}
                  {p.reason ? <span className="block" data-crowdpool-dry-reason={p.reason}>{w.descriptionRefused[p.reason]}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
          <KitAct
            kind="everyday"
            does={t({ message: "Keeps these lots and categories as drafts. Each takes offers only once a steward confirms it.", context: "the Store, Crowdpool: what keeping the lots does" })}
            told={t({ message: "Nobody is told.", context: "the Store, Crowdpool: who is told" })}
            line={t({ message: "Keeps the lots as drafts. Nobody is told.", context: "the Store, Crowdpool: keeping the lots, one line" })}
          >
            <button type="button" className={BTN_PRIMARY} disabled={busy || dry.problems.length > 0 || dry.lots.length === 0} onClick={() => void keep()} data-crowdpool-import-keep="">
              {t({ message: "Keep these lots", context: "the Store, Crowdpool: a button" })}
            </button>
          </KitAct>
          {dry.problems.length > 0 ? <p className={HINT}>{t({ message: "Fix the lines above in the file and choose it again. A file with any problem keeps nothing.", context: "the Store, Crowdpool: a dry run with problems" })}</p> : null}
        </div>
      ) : null}
      <SaidLine said={said} />
    </div>
  );
}
