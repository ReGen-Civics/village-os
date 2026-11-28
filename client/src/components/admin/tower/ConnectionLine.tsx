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
  onOpenConnection: () => void;
}

export default function ConnectionLine({ password, words, data, failed, apply, reload, onOpenConnection }: ConnectionLineProps) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [senderOpen, setSenderOpen] = useState(false);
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
  return (
    <section aria-label={words.viewConnection} className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5" data-tower-line={state.kind}>
      <p role="status" aria-live="polite" className="text-base text-foreground">
        {lineOf(state, words)}{" "}
        {data.sender?.line && (
          <button type="button" onClick={() => setSenderOpen((o) => !o)} aria-expanded={senderOpen} className={`${LINK} inline-flex min-h-11 items-center text-sm`}>
            {senderOpen ? words.closeSender : words.changeSender}
          </button>
        )}
      </p>
      {senderOpen && (
        <div className="admin-root sheet-night rounded-xl border border-border bg-muted p-4">
          <SenderEditor data={data} password={password} apply={apply} />
        </div>
      )}
      {state.kind === "not-connected" && !state.sends ? (
        <div>
          <button type="button" onClick={onOpenConnection} className={BTN_NOTICE}>{words.openConnection}</button>
        </div>
      ) : (
        <KitAct kind="everyday" does={words.lineTestDoes} told={words.testTold} line={words.lineTestLine}>
          <button type="button" disabled={busy || !data.me?.email} onClick={() => void act("/admin/comms/settings/test", "POST", {}, words.testNotSentLine)} className={BTN_NOTICE}>
            {busy ? words.sending : words.sendTest}
          </button>
        </KitAct>
      )}
      {/* Pause all keeps the full panel before the press (TOWER.md, Settled: Full panel). */}
      <div className="space-y-2">
        <KitTells does={paused ? words.resumeDoes : words.pauseDoes} told={words.pauseTold} />
        <button type="button" disabled={busy} onClick={() => void act("/admin/comms/settings", "PUT", { paused: !paused }, words.notSaved)} className={BTN_SECONDARY}>
          {paused ? words.resume : words.pauseAll}
        </button>
      </div>
      {state.kind === "not-connected" && !state.sends && <p className="text-sm text-foreground">{words.joinLine}</p>}
      {refused && <p role="alert" className="text-sm text-destructive">{refused}</p>}
    </section>
  );
}
