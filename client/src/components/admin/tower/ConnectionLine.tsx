/**
 * THE CONNECTION LINE (design/TOWER.md 2.6): one honest sentence about the village's mail at the top of every Tower
 * page, with the test beside it and the brake. Over the Mail settings routes only, the same ones Mail now presses:
 * the test (`POST /api/admin/comms/settings/test`, to the person's own address) and Pause all
 * (`PUT /api/admin/comms/settings` with `paused`). A waiting test asks again by itself, as Mail now does.
 *
 * It says whether the key is set and never anything of the key.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { BTN_NOTICE, BTN_SECONDARY, LINK } from "@/components/journey/look";
import { KitAct, KitTells } from "@/components/kit/KitAct";
import { refusal } from "@/components/admin/adminApi";
import { commsCall, whenOf, type SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import { SenderEditor } from "@/components/admin/comms/CommsSetupEditors";
import { TEST_POLL_MS, TEST_POLL_TRIES, testIsWaiting } from "@/components/admin/comms/MailNow";
import { connectionState, type ConnectionState } from "./towerState";
import type { TowerWords } from "./towerWords";

export function lineOf(state: ConnectionState, words: TowerWords): string {
  switch (state.kind) {
    case "not-connected":
      return state.sends ? words.lineStepsLeft(state.left, state.names) : words.lineNotConnected(state.left, state.names);
    case "test-failed":
      return words.lineTestFailed(state.status, state.to);
    case "paused":
      return words.linePaused;
    case "rehearsing":
      return words.lineRehearsing(state.to);
    case "off-connected":
      return words.lineOff;
    case "live":
      return words.lineLive(state.sender, state.lastTest ? whenOf(state.lastTest) : "");
  }
}

export interface ConnectionLineProps {
  password: string;
  words: TowerWords;
  data: SettingsPayload | null;
  failed: boolean;
  apply: (d: SettingsPayload) => void;
  reload: () => void;
  /** Opens Connection. Null (a viewer who may not open it): the line says the state with no door. */
  onOpenConnection: (() => void) | null;
  /** On Connection: the test, Pause all and the sender's editor. Elsewhere: the state in one line and its door. */
  full?: boolean;
}

/** The state in one sentence: the one line on every page, and Connection's line above the checklist that names each step. */
export function shortLineOf(state: ConnectionState, words: TowerWords): string {
  if (state.kind === "not-connected") return state.sends ? words.shortStepsLeft(state.left) : words.shortNotConnected(state.left);
  return lineOf(state, words);
}

/** When the one line takes the warning look: nothing leaves, a test failed, or email is held. */
export const lineWarns = (state: ConnectionState): boolean => (state.kind === "not-connected" && !state.sends) || state.kind === "test-failed" || state.kind === "paused";

export default function ConnectionLine({ password, words, data, failed, apply, reload, onOpenConnection, full = false }: ConnectionLineProps) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [senderOpen, setSenderOpen] = useState(false);
  /** Pause all's ask: closed until the press, then the full panel and the confirm, in the page. */
  const [asking, setAsking] = useState(false);
  const tries = useRef(0);
  const waiting = !!data && testIsWaiting(data);

  // A waiting test asks again by itself, a bounded number of times, as Mail now does.
  useEffect(() => {
    if (!waiting) {
      tries.current = 0;
      return;
    }
    if (tries.current >= TEST_POLL_TRIES) return;
    const id = window.setTimeout(() => {
      tries.current += 1;
      reload();
    }, TEST_POLL_MS);
    return () => window.clearTimeout(id);
  }, [waiting, data, reload]);

  const act = useCallback(
    async (path: string, method: "POST" | "PUT", body: unknown, fallback: string) => {
      setBusy(true);
      setRefused(null);
      const r = await commsCall<SettingsPayload>(path, password, { method, body });
      setBusy(false);
      if (!r.ok) return setRefused(refusal(r.data, fallback));
      if (r.data?.checklist) apply(r.data);
      else reload();
    },
    [password, apply, reload],
  );

  if (!data) {
    return failed ? <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">{words.lineFailed}</p> : null;
  }
  const state = connectionState(data, words.rehearsalAdmins);
  const paused = !!data.settings?.paused;
  if (!full) {
    // Every page but Connection: the state in one sentence and one door. The warning look when it matters.
    const warn = lineWarns(state);
    return (
      <section
        aria-label={words.viewConnection}
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2 ${warn ? "border-notice bg-notice/10" : "border-border bg-card"}`}
        data-tower-line={state.kind}
        data-tower-line-warn={warn ? "" : undefined}
      >
        <p role="status" aria-live="polite" className="text-sm text-foreground">{shortLineOf(state, words)}</p>
        {onOpenConnection && <button type="button" onClick={onOpenConnection} className={`${LINK} inline-flex min-h-11 items-center text-sm`}>{words.openConnection}</button>}
      </section>
    );
  }
  return (
    <section aria-label={words.viewConnection} className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5" data-tower-line={state.kind}>
      <p role="status" aria-live="polite" className="text-base text-foreground">
        {/* The steps' names are the checklist right below on Connection, so the line counts them and names none. */}
        {shortLineOf(state, words)}{" "}
        {data.sender?.line && (
          <button type="button" onClick={() => setSenderOpen((o) => !o)} aria-expanded={senderOpen} className={`${LINK} inline-flex min-h-11 items-center text-sm`}>
            {senderOpen ? words.closeSender : words.changeSender}
          </button>
        )}
      </p>
      {senderOpen && (
        <div className="tower-night rounded-xl border border-border bg-muted p-4">
          <SenderEditor data={data} password={password} apply={apply} />
        </div>
      )}
      {!(state.kind === "not-connected" && !state.sends) && (
        <KitAct kind="everyday" does={words.lineTestDoes} told={words.testTold} line={words.lineTestLine}>
          <button type="button" disabled={busy || !data.me?.email} onClick={() => void act("/admin/comms/settings/test", "POST", {}, words.testNotSentLine)} className={BTN_NOTICE}>
            {busy ? words.sending : words.sendTest}
          </button>
        </KitAct>
      )}
      {/* Pause all: its full panel belongs to the press. Closed until then; then the panel and the confirm, in the page. */}
      {asking ? (
        <div className="space-y-2" role="group" aria-label={paused ? words.resumeAsk : words.pauseAsk} data-tower-pause-ask="">
          <p className="text-sm font-semibold text-foreground">{paused ? words.resumeAsk : words.pauseAsk}</p>
          <KitTells does={paused ? words.resumeDoes : words.pauseDoes} told={words.pauseTold} />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void act("/admin/comms/settings", "PUT", { paused: !paused }, words.notSaved).then(() => setAsking(false))}
              className={BTN_SECONDARY}
            >
              {paused ? words.resumeYes : words.pauseYes}
            </button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={BTN_SECONDARY}>{words.keepAsIs}</button>
          </div>
        </div>
      ) : (
        <div>
          <button type="button" disabled={busy} onClick={() => setAsking(true)} className={BTN_SECONDARY}>
            {paused ? words.resume : words.pauseAll}
          </button>
        </div>
      )}
      {state.kind === "not-connected" && !state.sends && <p className="text-sm text-foreground">{words.joinLine}</p>}
      {refused && <p role="alert" className="text-sm text-destructive">{refused}</p>}
    </section>
  );
}
