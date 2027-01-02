/**
 * CHECK MY LINES: a member's own ledger rows, as they stand today, against the
 * village's sealed books, worked out in their own browser. It says what it could
 * not look at as plainly as what it found. It draws nothing until a sealed moon
 * holds a line of theirs.
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { checkMine, type LineState, type MyCheck, type MyLines } from "@shared/hyphaSeal";
import { BTN_SECONDARY, HINT, LINK } from "@/components/journey/look";
import { authToken } from "@/lib/gameApi";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { ask, keepFile } from "./bridgeApi";

interface Lines extends MyLines { tokens: Record<string, { name: string; decimals: number }> }

/** What is said beside a line that is not simply the same. */
const STATE: Partial<Record<LineState, MessageDescriptor>> = {
  partly: msg({ message: "its words were rewritten", context: "Check my lines, beside a line" }),
  changed: msg({ message: "changed since", context: "Check my lines, beside a line" }),
  gone: msg({ message: "gone from the ledger", context: "Check my lines, beside a line" }),
};

const headers = () => ({ Authorization: `Bearer ${authToken() ?? ""}` });
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function MyLinesCheck() {
  const { t, i18n } = useLingui();
  const [moons, setMoons] = useState(0);
  const [lines, setLines] = useState<Lines | null>(null);
  const [result, setResult] = useState<MyCheck | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void ask<{ moons: number }>(fetch("/api/hypha/books/me", { headers: headers() })).then((got) => { if (got.ok) setMoons(Number(got.body?.moons) || 0); });
  }, []);

  const check = async () => {
    setBusy(true);
    setError("");
    const got = await ask<Lines>(fetch("/api/hypha/books/me/lines", { headers: headers() }));
    if (got.ok) {
      try {
        setResult(await checkMine(got.body));
        setLines(got.body);
      } catch {
        setError(t({ message: "This browser could not work it out. Open the village on a secure address and try again.", context: "Check my lines, when the browser cannot hash" }));
      }
    } else setError(got.reason);
    setBusy(false);
  };

  if (!moons) return null;
  const [all, seen] = [result?.lines ?? 0, result?.seals.length ?? 0];
  const list = (moonIds: readonly string[]) => moonIds.join(", ");
  const nowhere = list((result?.seals ?? []).filter((s) => !s.onHypha).map((s) => s.moon));
  const without = list(lines?.without ?? []);
  const { changed, gone, unproven, partly } = result?.count ?? { changed: 0, gone: 0, unproven: 0, partly: 0 };
  const missing = result?.missing ?? 0;
  const { late, since } = lines?.unsealed ?? { late: 0, since: 0 };
  const older = lines?.older ?? 0;

  return (
    <section aria-labelledby="my-lines" className="space-y-3 rounded-xl border border-border bg-card p-5">
      <h2 id="my-lines" className="text-sm font-semibold text-foreground"><Trans context="Check my lines, h2">Your lines in the sealed books</Trans></h2>
      <p className={HINT}><Trans context="Check my lines, what it does">Each closed moon's ledger is sealed with a code. Your browser can check that your own lines are in it, and that the ledger still says the same today.</Trans></p>
      <button type="button" disabled={busy} onClick={() => void check()} className={BTN_SECONDARY}>
        {busy ? t({ message: "Checking…", context: "Check my lines, button while it works" }) : t({ message: "Check my lines", context: "Check my lines, button" })}
      </button>
      <div role="status" className="text-sm">
        {error && <p className="text-destructive">{error}</p>}
        {result && !result.ok && (
          <div className="text-destructive">
            <p className="font-semibold">{result.lines ? t({ message: "Something does not match. Show this to a steward.", context: "Check my lines, a bad result" }) : t({ message: "No line of yours came back. Show this to a steward.", context: "Check my lines, a bad result" })}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {changed > 0 && <li>{t({ message: `Lines the ledger says something else about today: ${changed}`, context: "Check my lines, what is wrong" })}</li>}
              {gone > 0 && <li>{t({ message: `Lines that are gone from the ledger: ${gone}`, context: "Check my lines, what is wrong" })}</li>}
              {missing > 0 && <li>{t({ message: `Lines sealed as yours that you were not shown: ${missing}`, context: "Check my lines, what is wrong" })}</li>}
              {unproven > 0 && <li>{t({ message: `Lines that are not in the seal: ${unproven}`, context: "Check my lines, what is wrong" })}</li>}
            </ul>
          </div>
        )}
        {result?.ok && (
          <p className={nowhere || partly ? "text-foreground" : "text-open"}>
            {partly
              ? t({ message: `Lines of yours checked: ${all}, in sealed moons: ${seen}. Each is in the sealed books, with the same day and amount in the ledger today.`, context: "Check my lines, a good result with something that could not be compared" })
              : t({ message: `Lines of yours checked: ${all}, in sealed moons: ${seen}. Each is in the sealed books, and the ledger says the same today.`, context: "Check my lines, a good result" })}
          </p>
        )}
        {result && (
          <ul className={`${HINT} mt-2 list-disc space-y-1 pl-5`}>
            {nowhere && <li>{t({ message: `No agreement on Hypha is known to carry these seals yet: ${nowhere}. Until one does, this shows only that the village agrees with itself.`, context: "Check my lines, seals that stand nowhere outside the village" })}</li>}
            {partly > 0 && <li>{t({ message: `Lines whose words were rewritten because somebody named in them left, so the words cannot be compared: ${partly}`, context: "Check my lines, what it could not look at" })}</li>}
            {late > 0 && <li>{t({ message: `Lines of yours from a sealed moon that no seal holds: ${late}. They reached the ledger late, and go in the next seal.`, context: "Check my lines, what it could not look at" })}</li>}
            {since > 0 && <li>{t({ message: `Lines of yours since the last sealed moon, not sealed yet: ${since}`, context: "Check my lines, what it could not look at" })}</li>}
            {older > 0 && <li>{t({ message: `Older sealed moons with lines of yours, not checked here: ${older}`, context: "Check my lines, what it could not look at" })}</li>}
            {without && <li>{t({ message: `Sealed moons with no line of yours: ${without}`, context: "Check my lines, moons where the village has nothing of theirs" })}</li>}
          </ul>
        )}
      </div>
      {result && lines && (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-3 font-medium text-foreground"><Trans context="Check my lines, opens the list">Show them</Trans></summary>
          <ul className="space-y-1">
            {result.rows.map((r) => {
              const def = lines.tokens[r.token];
              const what = `${formatTokenAmount(Number(r.amount), def?.decimals ?? 0)} ${def?.name ?? r.token}`;
              const on = day(r.day);
              const note = STATE[r.state];
              return (
                <li key={r.row}>
                  {r.came ? t({ message: `${on}: ${what} came to you`, context: "Check my lines, one line" }) : t({ message: `${on}: ${what} left you`, context: "Check my lines, one line" })}
                  {note && <span className={r.state === "partly" ? "text-muted-foreground" : "text-destructive"}> ({i18n._(note)})</span>}
                </li>
              );
            })}
          </ul>
          <ul className={`${HINT} mt-3 space-y-2`}>
            {result.seals.map((s) => {
              const mine = lines.moons.find((m) => m.moon === s.moon)!;
              const [on, ref] = [s.onHypha?.moon ?? "", s.onHypha?.ref ?? ""];
              return (
                <li key={s.moon} className="break-all">
                  {s.moon}: <code className="select-all font-mono text-xs">{mine.seal}</code>{" "}
                  {s.onHypha && on !== s.moon && <>{t({ message: `Carried by the seal of ${on}:`, context: "Check my lines, a later seal that names this one" })} <code className="select-all font-mono text-xs">{s.onHypha.seal}</code>{" "}</>}
                  {s.onHypha && (/^https:\/\//.test(ref)
                    ? <a href={ref} target="_blank" rel="noreferrer" className={LINK}><Trans context="Check my lines, link to the agreement that carries a seal">Compare it on Hypha</Trans></a>
                    : t({ message: `Agreement ${ref} on Hypha`, context: "Check my lines, the number of the agreement that carries a seal" }))}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => keepFile("my-lines.json", lines)} className={BTN_SECONDARY}><Trans context="Check my lines, button that saves them">Keep a copy</Trans></button>
            <span className={HINT}><Trans context="Check my lines, warning beside the copy">Whoever you give it to can see these lines are yours.</Trans></span>
          </p>
        </details>
      )}
    </section>
  );
}
