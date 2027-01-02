/**
 * CHECK MY LINES: a member's own ledger rows against the village's sealed books,
 * worked out in their own browser. It draws nothing until a sealed moon holds a
 * line of theirs.
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { checkMine, type MyCheck, type MyMoon } from "@shared/hyphaSeal";
import { BTN_SECONDARY, HINT, LINK } from "@/components/journey/look";
import { authToken } from "@/lib/gameApi";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { ask, keepFile } from "./bridgeApi";

interface Lines { moons: MyMoon[]; tokens: Record<string, { name: string; decimals: number }> }

const headers = () => ({ Authorization: `Bearer ${authToken() ?? ""}` });
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export default function MyLinesCheck() {
  const { t } = useLingui();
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
        setResult(await checkMine(got.body.moons));
        setLines(got.body);
      } catch {
        setError(t({ message: "This browser could not work it out. Open the village on a secure address and try again.", context: "Check my lines, when the browser cannot hash" }));
      }
    } else setError(got.reason);
    setBusy(false);
  };

  if (!moons) return null;
  const [good, all] = [result?.good ?? 0, result?.lines ?? 0];
  const bad = all - good;

  return (
    <section aria-labelledby="my-lines" className="space-y-3 rounded-xl border border-border bg-card p-5">
      <h2 id="my-lines" className="text-sm font-semibold text-foreground"><Trans context="Check my lines, h2">Your lines in the sealed books</Trans></h2>
      <p className={HINT}><Trans context="Check my lines, what it does">Each closed moon's ledger is sealed with a code. Your browser can check that your own lines are in it, and unchanged.</Trans></p>
      <button type="button" disabled={busy} onClick={() => void check()} className={BTN_SECONDARY}>
        {busy ? t({ message: "Checking…", context: "Check my lines, button while it works" }) : t({ message: "Check my lines", context: "Check my lines, button" })}
      </button>
      <div role="status" className="text-sm">
        {error && <p className="text-destructive">{error}</p>}
        {result && (bad
          ? <p className="text-destructive">{t({ message: `${bad} of your ${all} lines do not match the seal. Show this to a steward.`, context: "Check my lines, a bad result" })}</p>
          : <p className="text-open">{t({ message: `All ${all} of your lines are in the sealed books, unchanged.`, context: "Check my lines, a good result" })}</p>)}
      </div>
      {result && lines && (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-3 font-medium text-foreground"><Trans context="Check my lines, opens the list">Show them</Trans></summary>
          <ul className="space-y-1">
            {result.rows.map((r) => {
              const def = lines.tokens[r.token];
              const what = `${formatTokenAmount(Number(r.amount), def?.decimals ?? 0)} ${def?.name ?? r.token}`;
              const on = day(r.at);
              return <li key={r.id}>{r.came ? t({ message: `${on}: ${what} came to you`, context: "Check my lines, one line" }) : t({ message: `${on}: ${what} left you`, context: "Check my lines, one line" })}</li>;
            })}
          </ul>
          <ul className={`${HINT} mt-3 space-y-2`}>
            {lines.moons.map((m) => (
              <li key={m.moon} className="break-all">
                {m.moon}: <code className="select-all font-mono text-xs">{m.seal}</code>{" "}
                {m.publishedRef && (/^https:\/\//.test(m.publishedRef)
                  ? <a href={m.publishedRef} target="_blank" rel="noreferrer" className={LINK}><Trans context="Check my lines, link to the agreement that carries a seal">Compare it on Hypha</Trans></a>
                  : t({ message: `Agreement ${m.publishedRef} on Hypha`, context: "Check my lines, the number of the agreement that carries a seal" }))}
              </li>
            ))}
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
