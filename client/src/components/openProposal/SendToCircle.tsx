/**
 * SEND IT TO THE ANCHOR CIRCLE (ruling 7, the lead, 27 Nov 2026). After the final conversation is written up, the
 * applicant refines their proposal, then sends it on with this button. It asks once, because the proposal is fixed
 * from that moment. The walkthrough offers the same act to Ops and the Visionary.
 */
import { useState } from "react";
import { gameFetch } from "@/lib/gameApi";
import { BTN_PRIMARY, BTN_SECONDARY, HINT } from "@/components/journey/look";

/** `quiet`: an edged button, for an act that is not the page's own next one (the walkthrough's "start them the day they are accepted"). */
export default function SendToCircle({ url, words, onDone, quiet = false }: { url: string; words: { button: string; ask: string; yes: string; keep: string; failed: string }; onDone: (answer?: unknown) => void; quiet?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = async () => {
    setBusy(true);
    setFailed(false);
    const res = await gameFetch(url, { method: "POST", body: "{}", cache: "no-store" }).catch(() => null);
    setBusy(false);
    // The route's answer goes to the caller, which may read what became of the letter (QA P4-3).
    if (res?.ok) onDone(await res.json().catch(() => null));
    else setFailed(true);
  };
  return (
    <div id="send-to-circle" className="grid gap-2" data-send-to-circle="">
      {!asking ? (
        <button type="button" className={`${quiet ? BTN_SECONDARY : BTN_PRIMARY} justify-self-start`} onClick={() => setAsking(true)} data-send-open="">
          {words.button}
        </button>
      ) : (
        <div className="grid gap-2" role="group" data-send-confirm="">
          <p className="text-foreground">{words.ask}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void go()} data-send-yes="">
              {words.yes}
            </button>
            <button type="button" className={BTN_SECONDARY} onClick={() => setAsking(false)}>
              {words.keep}
            </button>
          </div>
        </div>
      )}
      {failed && <p role="alert" className={`${HINT} text-destructive`}>{words.failed}</p>}
    </div>
  );
}
