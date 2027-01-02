/**
 * THE SEALED BOOKS, in the Hypha module's setup: each closed moon's seal, the line
 * to put in an agreement on Hypha, the file anybody can check, and a check of every
 * seal against the ledger as it stands now.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders, sendJson } from "@/components/admin/adminApi";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, HINT, LABEL, LINK_DOOR, TILE } from "@/components/journey/look";
import { authToken } from "@/lib/gameApi";
import { ask, keepFile } from "../bridgeApi";

interface Seal { id: string; moon: string; until: string; rows: number; seal: string; words: string; publishedRef: string | null }
interface Books { on: boolean; moduleOn: boolean; seals: Seal[] }
interface Check { ok: boolean; waiting: number; moons: Array<{ id: string; moon: string; file: string[]; changed: string[]; missing: string[] }> }

const password = () => authToken() ?? "";
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export default function BooksPart() {
  const { t } = useLingui();
  const [books, setBooks] = useState<Books | null>(null);
  const [failed, setFailed] = useState(false);
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState("");
  const [refs, setRefs] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const got = await ask<Books>(fetch(`${API_BASE}/admin/hypha/books`, { headers: authHeaders(password()) }));
    setFailed(!got.ok);
    if (got.ok) setBooks(got.body);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const during = async (key: string, work: () => Promise<void>) => {
    setBusy(key);
    await work();
    setBusy("");
  };
  const checkAll = () => during("check", async () => {
    const got = await ask<Check>(fetch(`${API_BASE}/admin/hypha/books/check`, { headers: authHeaders(password()) }));
    if (got.ok) setCheck(got.body);
    else toast.error(got.reason);
  });
  const sealNow = () => during("run", async () => {
    const got = await ask<{ sealed: number }>(sendJson(`${API_BASE}/admin/hypha/books/run`, password(), {}, "POST"));
    if (!got.ok) return void toast.error(got.reason);
    toast.success(got.body.sealed ? t({ message: "Sealed every moon that was closed", context: "Hypha books, toast after sealing" }) : t({ message: "Nothing new to seal", context: "Hypha books, toast when no moon was waiting" }));
    await load();
  });
  const file = (s: Seal) => during(s.id, async () => {
    const got = await ask<unknown>(fetch(`${API_BASE}/admin/hypha/books/${encodeURIComponent(s.id)}/file`, { headers: authHeaders(password()) }));
    if (got.ok) keepFile(`books-${s.moon}.json`, got.body);
    else toast.error(got.reason);
  });
  const copy = async (s: Seal) => {
    try {
      await navigator.clipboard.writeText(s.words);
      toast.success(t({ message: "Copied", context: "Hypha books, toast after copying the line for Hypha" }));
    } catch {
      toast.error(t({ message: "Copying was blocked. Select the line and copy it.", context: "Hypha books, when the browser will not copy" }));
    }
  };
  const publish = (s: Seal) => during(s.id, async () => {
    const got = await ask(sendJson(`${API_BASE}/admin/hypha/books/${encodeURIComponent(s.id)}/published`, password(), { ref: refs[s.id] ?? s.publishedRef ?? "" }, "POST"));
    if (!got.ok) return void toast.error(got.reason);
    toast.success(t({ message: "Saved", context: "Hypha books, toast after saving which agreement carries a seal" }));
    await load();
  });

  if (!books) {
    return (
      <p className={HINT}>
        {failed ? <Trans context="Hypha books, when the page would not load">The sealed books didn't load.</Trans> : <Trans context="Hypha books, while the page loads">Loading the sealed books…</Trans>}{" "}
        {failed && <button type="button" onClick={() => void load()} className={LINK_DOOR}><Trans context="Hypha books, button">Try again</Trans></button>}
      </p>
    );
  }
  const broken = (check?.moons ?? []).filter((m) => m.file.length + m.changed.length + m.missing.length > 0);
  const waiting = check?.waiting ?? 0;

  return (
    <section aria-labelledby="hypha-books" className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h3 id="hypha-books" className="font-semibold text-foreground"><Trans context="Hypha books, h3">Sealed books</Trans></h3>
        <p className={`${HINT} mt-1`}>
          <Trans context="Hypha books, what a seal is and what it proves">Each closed moon's ledger rows are closed with one code. Put the code in an agreement on Hypha, and anybody with the file can check that no row was changed since. It does not show that a row was right, or whose code is whose.</Trans>{" "}
          <Trans context="Hypha books, what the file gives away">Each row has codes of its own and only its day. Amounts are plain, so somebody who already knows of one payment can find that row, and no other through it.</Trans>
        </p>
        {!books.on && <p className={`${HINT} mt-2`}><Trans context="Hypha books, while it is off">This is off, so no new moon is sealed. What is sealed stays here.</Trans></p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy || !books.seals.length} onClick={() => void checkAll()} className={BTN_PRIMARY}>
          {busy === "check" ? t({ message: "Checking…", context: "Hypha books, check button while it works" }) : t({ message: "Check every seal", context: "Hypha books, button that compares the seals with the ledger" })}
        </button>
        {books.on && books.moduleOn && <button type="button" disabled={!!busy} onClick={() => void sealNow()} className={BTN_SECONDARY}><Trans context="Hypha books, button that seals closed moons now">Seal closed moons now</Trans></button>}
      </div>
      <div role="status" className="text-sm">
        {check?.ok && <p className="text-open"><Trans context="Hypha books, result of a good check">Every sealed row is still what it was.</Trans></p>}
        {check && !check.ok && (
          <div className="text-destructive">
            <p className="font-semibold"><Trans context="Hypha books, result of a bad check">The ledger no longer matches what was sealed.</Trans></p>
            <ul className="mt-1 list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">
              {broken.map((m) => {
                const { moon } = m;
                const rows = [...m.changed, ...m.missing].slice(0, 10).join(", ");
                const [changed, missing] = [m.changed.length, m.missing.length];
                return (
                  <li key={m.id}>
                    {m.file.length > 0
                      ? t({ message: `${moon}: the sealed file itself was altered.`, context: "Hypha books, what is wrong with a moon" })
                      : t({ message: `${moon}: ${changed} changed, ${missing} gone (${rows})`, context: "Hypha books, rows that differ from a seal" })}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {waiting > 0 && <p className={`${HINT} mt-1`}>{t({ message: `Rows that arrived late and go in the next seal: ${waiting}`, context: "Hypha books, rows no seal holds yet" })}</p>}
      </div>

      {books.seals.length === 0 ? (
        <p className={HINT}><Trans context="Hypha books, when nothing is sealed">No moon is sealed yet. The first one is sealed after somebody closes a moon.</Trans></p>
      ) : (
        <ul className="space-y-3">
          {books.seals.map((s) => {
            const [until, count] = [day(s.until), s.rows];
            return (
              <li key={s.id} className={`${TILE} space-y-3`}>
                <p className="font-semibold text-foreground">{t({ message: `${s.moon}, up to ${until}. Rows: ${count}`, context: "Hypha books, a sealed moon, the day it ends and how many rows" })}</p>
                <code className="block select-all break-all font-mono text-xs text-muted-foreground">{s.words}</code>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void copy(s)} className={BTN_SECONDARY}><Trans context="Hypha books, button that copies the line for an agreement">Copy the line for Hypha</Trans></button>
                  <button type="button" disabled={!!busy} onClick={() => void file(s)} className={BTN_SECONDARY}><Trans context="Hypha books, button that saves the sealed file">Download the file</Trans></button>
                </div>
                <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void publish(s); }}>
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`seal-ref-${s.id}`} className={LABEL}><Trans context="Hypha books, label of the agreement field">The agreement on Hypha that carries it</Trans></label>
                    <MicInput id={`seal-ref-${s.id}`} value={refs[s.id] ?? s.publishedRef ?? ""} onChange={(e) => setRefs({ ...refs, [s.id]: e.target.value })} className={`${FIELD} mt-1`}
                      placeholder={t({ message: "Its number or its link", context: "Hypha books, hint in the agreement field" })} />
                  </div>
                  <button type="submit" disabled={!!busy || refs[s.id] === undefined || refs[s.id].trim() === (s.publishedRef ?? "")} className={BTN_SECONDARY}><Trans context="Hypha books, button that saves the agreement">Save</Trans></button>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
