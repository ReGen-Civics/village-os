/**
 * Organisational Memory's setup, on its own module card: the two addresses,
 * the connection as a founder reads it, and the one button that pulls.
 *
 * ── THE DEFECT THIS CLOSES ───────────────────────────────────────────────
 *
 * The module's readiness hint says to give it this village's own address at
 * the service, and links to `?setting=config` on this card. Nothing rendered
 * there: `ModuleSettingsSection` mounts a config editor only for hypha or for a
 * module in `CONFIG_PANELS`, and this module had none, so the link landed on
 * "has no settings of its own" and the address could be set by API alone. The
 * sync was the same, reachable by `POST /api/saberra/sync` and nothing else.
 *
 * ── ONE RULE FOR AN ADDRESS ──────────────────────────────────────────────
 *
 * The browser refuses a non-https address by running the listing's own
 * `validateConfig`, the function `PUT /api/admin/modules/:id/config` refuses a
 * save with. That validator asks `httpsAddress`, which is also what the sync
 * route checks before it sends the village's key anywhere. So there is one
 * rule in three places and no second copy of it here.
 *
 * ── THE KEY NEVER COMES HERE ─────────────────────────────────────────────
 *
 * The key is entered in Admin, Integrations, under `sera_api_secret`, and this
 * panel only links there. The status route answers a reading of the key and
 * never the key, and even the last four characters that reading carries are
 * left off this screen: "set" is what a founder needs to know here.
 *
 * ── THE SCHEDULE BESIDE THE BUTTON ───────────────────────────────────────
 *
 * Sync now has a schedule beside it (off, daily, every six hours), saved
 * through the same config route as the addresses, and the report of every run
 * under it. Both live in `SaberraSyncSchedule.tsx`, which says what they show.
 *
 * Light-only, by the founder's ruling on the admin workspace: fixed light inks,
 * the same zone as every other panel in this directory
 * (scripts/check-tailwind-gray.mjs LIGHT_SURFACES).
 */
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { MODULES_BY_ID } from "@shared/modules";
import type { SyncFailureWhy } from "@shared/saberraSyncLog";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import { useModuleConfig } from "./ModuleConfigPanels";
import SaberraOutboxPanel from "./SaberraOutboxPanel";
import { QuestLevel } from "./SaberraBridgeQuests";
import { ReviewQueueButton, ScheduleControl, SyncRunLog, whyWords } from "./SaberraSyncSchedule";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { keepTyped } from "@/lib/keepTyped";

const MODULE_ID = "saberra";

/** The bridge board, its own chunk so the main bundle does not grow. */
const SaberraBridgeBoard = lazy(() => import("./SaberraBridgeBoard"));
const SeraLinkPanel = lazy(() => import("./SeraLinkPanel"));

const inputCls =
  "border border-gray-200 rounded-lg px-2 py-1.5 text-sm min-h-[44px] focus:outline-none focus:ring-2 focus:ring-teal-deep";
const btnCls =
  "min-h-[44px] px-3 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-teal-deep disabled:opacity-40 inline-flex items-center gap-2";

/** GET /api/saberra/status, as `server/routes/saberra.ts` sends it. */
interface Status {
  connection: {
    state: "ready" | "key-changed" | "cannot-store" | "not-connected";
    sentence: string;
    mayCall: boolean;
  };
  held: number;
  addressSet: boolean;
}

/** How a call failed, as `server/lib/saberraClient.ts` names it. The words are in `WHY_WORDS`. */
type FailureWhy = SyncFailureWhy;

/**
 * Whose detail is repeated on screen: a refusal's, which is a status or a
 * network error, and the service's own words for saying no, which the server
 * clips and withholds when they carry an address. An unreadable reply's detail
 * is a description of the reply's shape, kept in the sync's answer for whoever
 * fixes the reader and left off this screen, so a server change that ever let
 * vendor text back into it would still not print it here.
 */
const DETAIL_SHOWN: Record<FailureWhy, boolean> = {
  "no-session": false,
  refused: true,
  unreadable: false,
  "vendor-error": true,
};

/** POST /api/saberra/sync, the parts this panel shows. */
interface SyncResult {
  landed: number;
  refused?: { kind: string; reason?: string }[];
  facts: number;
  truncated?: string[];
  failures?: { kind: string; label?: string; why: string; detail: string }[];
  notOffered?: string[];
  addressesSeen?: { id: string; fields: string[] }[];
  /** How the kinds were chosen. `note` is the only place a failed tools/list read is named. */
  asked?: { argument: string; kinds: string[]; source: "schema" | "mail"; note: string };
}

/** "1 fact", "3 facts". */
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function SaberraConfigPanel({ password }: { password: string }) {
  const { t } = useLingui();
  const { config, lifecycle, loading, save, write } = useModuleConfig(MODULE_ID, password);
  /*
   * WHAT A FOUNDER TYPED, or null for "show what is stored".
   *
   * Derived, never copied in by an effect. An effect that copied the stored
   * config into the fields ran AFTER a keystroke whenever the config read
   * landed in the same flush, and wiped what had just been typed;
   * SaberraConfigPanel.test.tsx caught it by typing before the read landed.
   * With a draft that is null until somebody types, a late read can only
   * change what an untouched field shows.
   */
  const [apiDraft, setApiDraft] = useState<string | null>(null);
  const [dashDraft, setDashDraft] = useState<string | null>(null);
  const apiUrl = apiDraft ?? String(config?.apiUrl ?? "");
  const dashboardUrl = dashDraft ?? String(config?.dashboardUrl ?? "");

  const [status, setStatus] = useState<Status | null>(null);
  const [statusProblem, setStatusProblem] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [syncProblem, setSyncProblem] = useState<string | null>(null);
  /** Moves whenever a run or a schedule change should be read back into the log. */
  const [runsVersion, setRunsVersion] = useState(0);
  const rereadRuns = useCallback(() => setRunsVersion((v) => v + 1), []);

  const on = !loading && lifecycle !== "off";

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/saberra/status`, { headers: authHeaders(password) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus(null);
        setStatusProblem(refusal(d, i18n._(msg({ message: "The connection could not be read.", context: "sera connection, status refusal" }))));
        return;
      }
      // Believed only in its own shape. A body without a connection reading
      // is said to be unreadable, never rendered as a half-empty status.
      if (
        !d || typeof d !== "object" || !d.connection || typeof d.connection.state !== "string" ||
        typeof d.held !== "number"
      ) {
        setStatus(null);
        setStatusProblem(i18n._(msg({ message: "The connection reading came back in a shape this screen cannot read.", context: "sera connection, status unreadable" })));
        return;
      }
      setStatus(d as Status);
      setStatusProblem(null);
    } catch {
      setStatus(null);
      setStatusProblem(i18n._(msg({ message: "The connection could not be read, because the request did not reach the server.", context: "sera connection, status request failed" })));
    }
  }, [password]);

  // The routes are behind the module's own gate, so they answer nothing while
  // it is off. Asking anyway would turn a correct 404 into a scary line.
  useEffect(() => {
    if (on) void loadStatus();
  }, [on, loadStatus]);

  /*
   * THE ONE SAVE BAR (Admin evolution, 25 Nov 2026): an edited address raises
   * the bar at the foot of the screen, and its Save runs this. The answer is
   * the bar's: ok, or the refusal in words, which the bar keeps on screen.
   */
  const writeAddresses = async (): Promise<SaveResult> => {
    /*
     * ONLY THE FIELDS SOMEBODY EDITED. `write` re-reads the live config and
     * spreads this over it, and that re-read protects nothing if the patch
     * names both keys: an untouched field would carry this tab's stale copy
     * over whatever another admin saved since. On the service address, that
     * sends the next sync's key to the old host. A verifier found it.
     */
    const patch: Record<string, string> = {
      ...(apiDraft !== null && { apiUrl: apiDraft.trim() }),
      ...(dashDraft !== null && { dashboardUrl: dashDraft.trim() }),
    };
    // The merged result is what the server validates, so the browser does too.
    const refused = MODULES_BY_ID[MODULE_ID]?.validateConfig?.({ ...(config ?? {}), ...patch }) ?? null;
    if (refused) return { ok: false, reason: refused };
    try {
      const r = await write(patch);
      if (r.ok) {
        // Back to showing what is stored, which `write` has just replaced.
        setApiDraft(keepTyped(apiDraft, null));
        setDashDraft(keepTyped(dashDraft, null));
        // The Go-live card and the module cards read readiness, and an address
        // is exactly what flips this module's. They listen for this event.
        window.dispatchEvent(new Event("module:saved"));
        if (on) void loadStatus();
      }
      return r;
    } catch {
      return { ok: false, reason: t({ message: "That did not reach the server, so nothing was saved.", context: "sera connection, address save did not reach the server" }) };
    }
  };
  /** Edited and different from what is stored: the bar counts it. */
  const addressesEdited =
    (apiDraft !== null && apiDraft.trim() !== String(config?.apiUrl ?? "")) ||
    (dashDraft !== null && dashDraft.trim() !== String(config?.dashboardUrl ?? ""));

  const onSync = async () => {
    setSyncing(true);
    setSyncProblem(null);
    setResult(null);
    try {
      const res = await fetch(`${API_BASE}/saberra/sync`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: "{}",
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSyncProblem(refusal(d, t({ message: "The sync did not run.", context: "sera connection, sync refusal" })));
        return;
      }
      // A reply without its two counts is a reply this cannot report on, and
      // it says so. Printing "undefined suggestions" would be the quiet version.
      if (!d || typeof d.landed !== "number" || typeof d.facts !== "number") {
        setSyncProblem(t({ message: "The sync answered in a shape this screen cannot read, so what it did is unknown here.", context: "sera connection, sync unreadable" }));
        void loadStatus();
        return;
      }
      setResult(d as SyncResult);
      void loadStatus();
    } catch {
      setSyncProblem(t({ message: "The sync did not reach the server, so nothing ran.", context: "sera connection, sync request failed" }));
    } finally {
      setSyncing(false);
      // A refusal is news for the log too: a press that found a scheduled
      // sync running is answered with that, and the run appears below.
      rereadRuns();
    }
  };

  const keyState = status?.connection.state;
  const heldFacts = status ? count(status.held, "fact") : "";

  return (
    <div className="bg-gray-50 border border-gray-100 rounded-xl p-4 sm:p-5 space-y-4">
      <Suspense fallback={<p className="text-xs text-gray-500"><Trans context="SaberraConfigPanel, p">Reading Sera…</Trans></p>}>
        <SaberraBridgeBoard password={password} />
      </Suspense>
      <Suspense fallback={<p className="text-xs text-gray-500"><Trans context="SaberraConfigPanel, p">Reading the Sera links…</Trans></p>}>
        <SeraLinkPanel password={password} />
      </Suspense>
      <QuestLevel level={1} title={t({ message: "This village's address at the service", context: "SaberraConfigPanel, title" })} state={status?.addressSet ? "done" : undefined}>
        <p className="text-xs text-gray-500 mb-3">
          <Trans context="SaberraConfigPanel, p">The service gives each village its own address. The key that goes with it is entered
          in Integrations, never here.
        </Trans></p>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-xs text-gray-600">
            <Trans context="sera connection, address field">Service address, which a sync calls</Trans>
            <input
              value={apiUrl}
              onChange={(e) => setApiDraft(e.target.value)}
              placeholder={t({ message: "https://", context: "SaberraConfigPanel, placeholder" })}
              inputMode="url"
              autoComplete="off"
              className={`${inputCls} w-full mt-1`}
            />
          </label>
          <label className="text-xs text-gray-600">
            <Trans context="sera connection, address field">Dashboard address, which the link out opens</Trans>
            <input
              value={dashboardUrl}
              onChange={(e) => setDashDraft(e.target.value)}
              placeholder={t({ message: "https://", context: "SaberraConfigPanel, placeholder" })}
              inputMode="url"
              autoComplete="off"
              className={`${inputCls} w-full mt-1`}
            />
          </label>
        </div>
        <SaveBar
          count={addressesEdited ? 1 : 0}
          what={t({ message: "the Sera addresses", context: "SaberraConfigPanel, save bar" })}
          onSave={writeAddresses}
          onDiscard={() => {
            setApiDraft(null);
            setDashDraft(null);
          }}
        />
      </QuestLevel>

      <QuestLevel level={2} title={t({ message: "The connection", context: "SaberraConfigPanel, title" })} state={keyState === "ready" && status?.addressSet ? "done" : undefined}>
        {loading ? (
          <p className="text-sm text-gray-500"><Trans context="SaberraConfigPanel, p">Loading…</Trans></p>
        ) : !on ? (
          <>
            <p className="text-sm text-gray-600 bg-gray-50 border border-gray-200 rounded-lg p-4">
              <Trans context="SaberraConfigPanel, p">The module is off. The addresses you save now are kept. The connection can be checked
              and a sync run once the module is on, and preview is enough for that.
            </Trans></p>
            <div className="mt-3">
              <ScheduleControl config={config} save={save} onSaved={rereadRuns} />
              <p className="text-[11px] text-gray-500 mt-1">
                <Trans context="SaberraConfigPanel, p">A schedule saved now starts once the module is on.
              </Trans></p>
            </div>
          </>
        ) : (
          <>
            {statusProblem && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3" role="alert">
                {statusProblem}
              </p>
            )}
            {!status && !statusProblem && <p className="text-sm text-gray-500"><Trans context="SaberraConfigPanel, p">Reading the connection…</Trans></p>}
            {status && (
              <ul className="text-sm text-gray-700 space-y-1 mb-3">
                <li>
                  <span className="font-medium text-gray-900"><Trans context="SaberraConfigPanel, span">Key: </Trans></span>
                  {keyState === "ready" ? t({ message: "set.", context: "sera connection, key line, key is set" }) : status.connection.sentence}
                  {keyState === "not-connected" && (
                    <>
                      {" "}
                      <a href="/admin?tab=integrations" className="text-teal-deep underline">
                        <Trans context="SaberraConfigPanel, a">Add the key in Integrations
                      </Trans></a>
                    </>
                  )}
                  {keyState === "key-changed" && (
                    <>
                      {" "}
                      <a href="/admin?tab=integrations" className="text-teal-deep underline">
                        <Trans context="SaberraConfigPanel, a">Replace the key in Integrations
                      </Trans></a>
                    </>
                  )}
                </li>
                <li>
                  <span className="font-medium text-gray-900"><Trans context="SaberraConfigPanel, span">Address: </Trans></span>
                  {status.addressSet
                    ? t({ message: "set. A sync calls the service address above.", context: "sera connection, address line, address is set" })
                    : t({ message: "no https service address is saved yet. Enter it above and save.", context: "sera connection, address line, no address yet" })}
                </li>
                <li>
                  <span className="font-medium text-gray-900"><Trans context="SaberraConfigPanel, span">Held here: </Trans></span>
                  {status.held === 0
                    ? t({ message: "nothing from the service yet.", context: "sera connection, held line, nothing held" })
                    : t({ message: `${heldFacts} from the service.`, context: "sera connection, held line, facts held" })}
                </li>
              </ul>
            )}

            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <button type="button" className={btnCls} disabled={syncing} onClick={onSync}>
                <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
                {syncing ? t({ message: "Syncing…", context: "sera connection, sync button while running" }) : t({ message: "Sync now", context: "sera connection, sync button" })}
              </button>
              <ScheduleControl config={config} save={save} onSaved={rereadRuns} />
            </div>
            <p className="text-[11px] text-gray-500 mt-1">
              <Trans context="SaberraConfigPanel, p">Reads what the service holds and puts its suggestions in the review queue. Nothing
              changes until somebody accepts one there. On a schedule, a sync sends something to the
              queue only when the service holds something new.
            </Trans></p>

            {syncProblem && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3" role="alert">
                {syncProblem}
              </p>
            )}
            {result && <SyncAnswer result={result} />}
          </>
        )}
      </QuestLevel>

      {!loading && on && (
        <QuestLevel level={3} title={t({ message: "Sync history", context: "SaberraConfigPanel, title" })}>
          <SyncRunLog password={password} version={runsVersion} />
        </QuestLevel>
      )}

      {/* Behind the module's own gate like the status read, so it is asked only while the module is on. */}
      {on && (
        <QuestLevel level={4} title={t({ message: "Journal outbox", context: "SaberraConfigPanel, title" })} headingId="saberra-outbox-heading">
          <SaberraOutboxPanel password={password} />
        </QuestLevel>
      )}
    </div>
  );
}

/** What one sync came back with, every refusal on its own line. */
function SyncAnswer({ result }: { result: SyncResult }) {
  const failures = result.failures ?? [];
  const refused = result.refused ?? [];
  const truncated = result.truncated ?? [];
  const notOffered = result.notOffered ?? [];
  const addresses = result.addressesSeen ?? [];
  const nothing = result.landed === 0 && result.facts === 0 && failures.length === 0;
  const asked = result.asked && typeof result.asked.note === "string" ? result.asked : null;
  // A plan the mail decided is a guess, and a plan that asked for nothing
  // explains every empty line below it. Both read louder than a measured plan.
  const guessed =
    asked !== null && (asked.source === "mail" || !Array.isArray(asked.kinds) || asked.kinds.length === 0);

  return (
    <div className="mt-3 border border-gray-200 rounded-lg px-4 py-3 text-sm text-gray-700 space-y-2" role="status">
      <p><Trans context="SaberraConfigPanel, p">{count(result.landed, "suggestion")} reached the review queue.</Trans></p>
      {result.landed > 0 && <ReviewQueueButton waiting={result.landed} />}
      <p><Trans context="SaberraConfigPanel, p">This sync stored {count(result.facts, "fact")} from the service.</Trans></p>
      {nothing && <p><Trans context="SaberraConfigPanel, p">The service answered with nothing to suggest.</Trans></p>}

      {failures.length > 0 && (
        <ul className="text-red-700 space-y-1">
          {failures.map((f) => (
            <li key={`${f.kind}-${f.why}`}>
              {f.label ?? f.kind}: {whyWords(f.why)}
              {DETAIL_SHOWN[f.why as FailureWhy] && f.detail ? ` (${f.detail})` : ""}
            </li>
          ))}
        </ul>
      )}
      {refused.length > 0 && (
        <ul className="text-amber-800 space-y-1">
          {refused.map((r, i) => (
            <li key={`${r.kind}-${i}`}>
              <Trans context="SaberraConfigPanel, li">{r.kind}: the review queue refused it{r.reason ? ` (${r.reason})` : ""}</Trans>
            </li>
          ))}
        </ul>
      )}
      {truncated.length > 0 && (
        <ul className="text-amber-800 space-y-1">
          {truncated.map((k) => (
            <li key={k}><Trans context="SaberraConfigPanel, li">{k}: cut short. The service holds more than one sync reads.</Trans></li>
          ))}
        </ul>
      )}
      {notOffered.length > 0 && (
        <ul className="text-gray-600 space-y-1">
          {notOffered.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      {asked && <p className={guessed ? "text-amber-800" : "text-xs text-gray-500"}>{asked.note}</p>}
      {addresses.length > 0 && (
        <p className="text-amber-800">
          <Trans context="SaberraConfigPanel, p">{count(addresses.length, "record")} carried an email address, and those fields were
          dropped before anything was stored.
        </Trans></p>
      )}
    </div>
  );
}
