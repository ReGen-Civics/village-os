/**
 * THE ONE HAND-OVER CONTROL (Rye, 2026-11-01): a checklist of the powers in
 * plain words, then a confirm.
 *
 * Before the Game starts, the ticks ARE what the launch hands to the village,
 * and a founder may leave every box empty. After it, a steward ticks the powers
 * to hand over now; a power the village already holds shows as held and stays
 * where it is. Same component, same API (`/api/governance/powers/hand-to-village`,
 * server/routes/stewardHandover.ts), same recorded act. It renders nothing for
 * somebody the server says may not use it, so it can sit on any page.
 */
import { useEffect, useState } from "react";
import { authToken } from "@/lib/gameApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import MicInput from "@/components/form/MicInput";

const PATH = "/api/governance/powers/hand-to-village";

interface Power {
  capability: string;
  title: string;
  consequence: string;
  held: boolean;
  /** For mature villages only: never blocked, and it asks a second confirm. */
  matureOnly?: boolean;
}
interface Standing {
  gameStarted: boolean;
  mayAct: boolean;
  selected?: string[];
  /** Before launch, while the launch vote is open: the list is written into it. */
  frozen?: boolean;
  /** Two or more people may sign, so the act waits for a second signature. */
  twoSign?: boolean;
  /** The list waiting for its second signature, and whether this person signed it. */
  pending?: { capabilities: string[]; mine: boolean } | null;
  /** Mature-only powers signed and waiting their week, any steward may stop one (ROLE_POWERS_DESIGN.md §4.1b). */
  cooling?: Array<{ capability: string; title: string; landsAt: string }>;
  powers?: Power[];
}

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
};

export default function HandOverPowers() {
  const { t } = useLingui();
  const [standing, setStanding] = useState<Standing | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [matureOk, setMatureOk] = useState(false);
  const [stopping, setStopping] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  // A read that failed is said, with Try again (QA P9-B2): the step never silently vanishes. A refusal still draws nothing.
  // The garden's read rule (gardenMount/gardenRead.tsx), kept here because a member page draws this control.
  const [failed, setFailed] = useState(false);

  const load = () => {
    // A read that hangs is given up after 15 s (QA P9-10); a refusal (401, 403) draws nothing, any other failure says so.
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15_000);
    return Promise.race([fetch(PATH, { headers: headers(), signal: ctl.signal }), new Promise<never>((_, no) => ctl.signal.addEventListener("abort", () => no(new Error("timeout"))))])
      .then(async (r) => {
        setFailed(!r.ok && r.status !== 401 && r.status !== 403);
        return r.ok ? ((await r.json()) as Standing | null) : null;
      })
      .then((s) => {
        setStanding(s);
        // A list waiting for a signature is what a second signer is asked to sign.
        setTicked(s?.pending ? s.pending.capabilities : s && !s.gameStarted ? s.selected ?? [] : []);
      })
      .catch(() => { setStanding(null); setFailed(true); })
      .finally(() => clearTimeout(timer));
  };
  useEffect(() => {
    void load();
  }, []);

  if (failed) {
    return (
      <div role="alert" data-read-failed="" className="space-y-2 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
        <p><Trans context="hand over powers, the read of the powers did not load">The powers to hand to the village didn't load.</Trans></p>
        <button type="button" className="underline underline-offset-4" onClick={() => void load()}><Trans context="hand over powers, try the read again">Try again</Trans></button>
      </div>
    );
  }
  if (!standing?.mayAct || !standing.powers) return null;
  const atLaunch = !standing.gameStarted;
  const frozen = atLaunch && !!standing.frozen;
  const matureTicked = standing.powers.filter((p) => p.matureOnly && !p.held && ticked.includes(p.capability));
  const toggle = (c: string) => {
    setConfirming(false);
    setMatureOk(false);
    setTicked((t) => (t.includes(c) ? t.filter((x) => x !== c) : [...t, c]));
  };
  const stop = (capability: string) => {
    setBusy(true);
    setSaid(null);
    fetch(`${PATH}/cooling/${encodeURIComponent(capability)}/stop`, { method: "POST", headers: headers(), body: JSON.stringify({ reason: why }) })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) return setSaid(String(body.error ?? t({ message: "That did not go through. Try again.", context: "hand over powers, a refusal or a failed call, stopping a power" })));
        setStopping(null);
        setWhy("");
        setSaid(t({ message: "Stopped. It stays with the stewards, and the village reads why.", context: "hand over powers, said after a press, a power was stopped" }));
        await load();
      })
      .catch(() => setSaid(t({ message: "That did not go through. Try again.", context: "hand over powers, a refusal or a failed call, stopping a power" })))
      .finally(() => setBusy(false));
  };
  const send = () => {
    setBusy(true);
    setSaid(null);
    fetch(PATH, { method: "POST", headers: headers(), body: JSON.stringify({ capabilities: ticked, confirm: true, ...(matureTicked.length > 0 ? { confirmMature: matureOk } : {}) }) })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) return setSaid(String(body.error ?? t({ message: "That did not go through. Try again.", context: "hand over powers, a refusal or a failed call, handing powers over" })));
        if (body.pending) {
          setConfirming(false);
          await load();
          return setSaid(t({ message: "Signed. It waits for a second signature.", context: "hand over powers, said after a press, the first of two signatures" }));
        }
        const count = (body.selected ?? []).length;
        const moved = (body.moved ?? []).length;
        const waiting = (body.cooling ?? []).length;
        setSaid(
          atLaunch
            ? body.selected.length === 0
              ? t({ message: "Saved. The launch hands the village none of its powers.", context: "hand over powers, said after a press, before launch, nothing ticked" })
              : t({ message: `Saved. The launch hands the village ${count} of its powers.`, context: "hand over powers, said after a press, before launch, some ticked" })
            : (body.cooling ?? []).length
              ? body.moved.length
                ? t({ message: `Done. The village now holds ${moved} more of its powers, and ${plural(waiting, { one: "one power waits", other: "# powers wait" })} a week before crossing.`, context: "hand over powers, said after a press, some powers crossed and some wait a week" })
                : t({ message: `Done. ${plural(waiting, { one: "one power waits", other: "# powers wait" })} a week before crossing.`, context: "hand over powers, said after a press, powers wait a week before crossing" })
              : t({ message: `Done. The village now holds ${moved} more of its powers.`, context: "hand over powers, said after a press, powers crossed to the village" }),
        );
        setConfirming(false);
        await load();
      })
      .catch(() => setSaid(t({ message: "That did not go through. Try again.", context: "hand over powers, a refusal or a failed call, handing powers over" })))
      .finally(() => setBusy(false));
  };

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5">
      <p className="font-semibold text-stone-900">{atLaunch ? t({ message: "What the launch hands to the village", context: "hand over powers, heading before launch" }) : t({ message: "Hand powers to the village", context: "hand over powers, heading after launch" })}</p>
      <p className="mt-1 text-xs text-stone-600 max-w-lg leading-relaxed">
        {atLaunch
          ? t({ message: "The stewards hold every power after launch. Tick the ones the village should hold from the moment its Game starts, or none. The stewards hand over the rest later, here.", context: "hand over powers, instructions before launch" })
          : t({ message: "Tick the powers the village is ready to hold. From then on the village holds them, and only a village vote hands one back.", context: "hand over powers, instructions after launch" })}
      </p>
      <div className="mt-3 grid gap-2">
        {standing.powers.map((p) => (
          <label
            key={p.capability}
            className={`flex min-h-[44px] items-start gap-3 rounded-lg border px-3 py-2 text-sm ${
              p.held || ticked.includes(p.capability) ? "border-teal-deep bg-teal-deep/10 text-stone-900" : "border-stone-300 bg-white text-stone-700"
            }`}
          >
            <input
              type="checkbox"
              checked={p.held || ticked.includes(p.capability)}
              disabled={busy || p.held || frozen}
              onChange={() => toggle(p.capability)}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-stone-400 text-teal-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-deep"
            />
            <span>
              <span className="font-medium">{p.title}</span>
              {p.consequence && <span className="block text-xs text-stone-600"><Trans context="HandOverPowers, span">Lets whoever holds it {p.consequence}.</Trans></span>}
              {p.matureOnly && <span className="block text-xs font-semibold text-amber-800"><Trans context="HandOverPowers, span">For mature villages only</Trans></span>}
              {p.held && <span className="block text-xs text-teal-deep"><Trans context="HandOverPowers, span">The village holds this.</Trans></span>}
            </span>
          </label>
        ))}
      </div>
      {standing.pending && !frozen && (
        <p className="mt-3 text-xs text-stone-700 max-w-lg">
          {standing.pending.mine
            ? t({ message: "You signed the ticked list. It waits for a second signature.", context: "hand over powers, status when you signed" })
            : t({ message: "The ticked list waits for your signature. Confirm it to complete the hand-over, or tick a different list to start a new one.", context: "hand over powers, status when another steward signed" })}
        </p>
      )}
      {(standing.cooling ?? []).map((c) => (
        <div key={c.capability} className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-stone-800 max-w-lg">
          <p>
            <Trans context="HandOverPowers, p">{c.title} crosses to the village on {new Date(c.landsAt).toLocaleDateString()}, unless a steward stops it.
          </Trans></p>
          {stopping === c.capability ? (
            <div className="mt-2 space-y-2">
              <label className="block">
                <span className="block font-semibold"><Trans context="HandOverPowers, span">Why stop it? The village reads this.</Trans></span>
                <MicInput value={why} onChange={(e) => setWhy(e.target.value)} className="mt-1 w-full rounded border border-stone-300 px-2 py-2 text-sm" />
              </label>
              <button type="button" disabled={busy || why.trim().length < 3} onClick={() => stop(c.capability)} className="min-h-[44px] rounded-lg border border-stone-300 bg-white px-3 font-semibold disabled:opacity-40">
                <Trans context="HandOverPowers, button">Stop it crossing
              </Trans></button>
            </div>
          ) : (
            <button type="button" onClick={() => { setStopping(c.capability); setWhy(""); }} className="mt-2 min-h-[44px] rounded-lg border border-stone-300 bg-white px-3 font-semibold">
              <Trans context="HandOverPowers, button">Stop this one
            </Trans></button>
          )}
        </div>
      ))}
      {standing.twoSign && !standing.pending && !frozen && (
        <p className="mt-3 text-xs text-stone-600 max-w-lg"><Trans context="HandOverPowers, p">Two of you can sign, so this takes two signatures.</Trans></p>
      )}
      {frozen && (
        <p className="mt-3 text-xs text-stone-700 max-w-lg">
          <Trans context="HandOverPowers, p">The launch vote is open, and this list is written into it. To change it, withdraw that vote and open a new one.
        </Trans></p>
      )}
      {!frozen && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {!confirming ? (
            <button
              type="button"
              disabled={busy || (!atLaunch && ticked.length === 0)}
              onClick={() => setConfirming(true)}
              className="min-h-[44px] rounded-lg bg-teal-deep px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              {atLaunch ? t({ message: "Save what the launch hands over", context: "hand over powers, confirm button before launch" }) : t({ message: `Hand over ${ticked.length}`, context: "hand over powers, button, with how many powers are ticked" })}
            </button>
          ) : (
            <>
              <span className="text-xs text-stone-700 max-w-sm">
                {atLaunch
                  ? ticked.length === 0
                    ? t({ message: "The launch will hand the village none of its powers. Confirm?", context: "hand over powers, the question before launch with nothing ticked" })
                    : t({ message: `The launch will hand the village ${ticked.length} of its powers. Confirm?`, context: "hand over powers, the question before launch" })
                  : t({ message: `The village will hold ${ticked.length} more of its powers, and only a village vote hands one back. Confirm?`, context: "hand over powers, the question after launch" })}
              </span>
              {matureTicked.length > 0 && (
                <label className="flex min-h-[44px] w-full items-center gap-2 text-xs text-stone-800">
                  <input
                    type="checkbox"
                    checked={matureOk}
                    onChange={() => setMatureOk((v) => !v)}
                    className="h-5 w-5 shrink-0 rounded border-stone-400 text-teal-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-deep"
                  />
                  <Trans context="hand over powers, the box to tick for powers that only mature villages hold">This village is mature enough to hold {matureTicked.map((p) => p.title).join(", ")}.</Trans>
                </label>
              )}
              <button
                type="button"
                disabled={busy || (matureTicked.length > 0 && !matureOk)}
                onClick={send}
                className="min-h-[44px] rounded-lg bg-teal-deep px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Trans context="HandOverPowers, button">Confirm
              </Trans></button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className="min-h-[44px] rounded-lg border border-stone-300 px-4 text-sm text-stone-700"
              >
                <Trans context="HandOverPowers, button">Cancel
              </Trans></button>
            </>
          )}
        </div>
      )}
      {said && (
        <p role="status" className="mt-2 text-xs text-stone-700">
          {said}
        </p>
      )}
    </section>
  );
}
