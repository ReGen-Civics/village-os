/**
 * THE VOTE STONE: the pre-flight card, then Start the Game, as the launch page
 * draws it.
 *
 * Start the Game is the launch page's own card (client/src/components/launch/
 * StartTheGame.tsx) with the launch page's own wiring: the same three reads
 * (`/api/admin/launch`, the launch facts, the steward candidates), the same
 * confirm before asking, and the same door (`POST /api/admin/launch/propose`).
 * Who may press is still the server's answer: a founder opens the vote.
 *
 * Above it, the pre-flight card (`GET /api/admin/launch/preflight`): every
 * condition for opening the vote, with its proof, in the server's words.
 */
import { useCallback, useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import type { StewardCandidate } from "@/components/governance/StewardSlatePicker";
import StartTheGame, { type LaunchVote } from "@/components/launch/StartTheGame";
import { HINT, LABEL, TILE } from "@/components/journey/look";
import { readLaunchFacts } from "@/lib/launchReads";
import { KitTells } from "@/components/kit/KitAct";
import type { LaunchFactsAnswer } from "@shared/launchFacts";

interface Preflight {
  canOpen: boolean;
  heading: string;
  conditions: Array<{ id: string; title: string; met: boolean; blocks: boolean; proof: string; fixAt: string | null }>;
}

export default function VoteHere({ token, isFounder, carried, onChanged }: { token: string; isFounder: boolean; carried: boolean; onChanged: () => void }) {
  const { t, i18n } = useLingui();
  const [status, setStatus] = useState<any>(null);
  const [standing, setStanding] = useState<LaunchFactsAnswer | null>(null);
  const [preflight, setPreflight] = useState<Preflight | null>(null);
  const [candidates, setCandidates] = useState<StewardCandidate[]>([]);
  const [powerCount, setPowerCount] = useState(0);
  const [slate, setSlate] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const [listed, setListed] = useState("");
  const spanish = i18n.locale.toLowerCase().startsWith("es");

  // What the founders' list sends, so the question before the vote opens can say the total.
  useEffect(() => {
    if (!isFounder || carried) return;
    let live = true;
    void fetch(`${API_BASE}/launch/contributions`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (live) setListed((d?.summary?.totals ?? []).map((x: { amount: number; tokenName: string }) => `${x.amount} ${x.tokenName}`).join(", "));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [token, isFounder, carried]);

  const load = useCallback(() => {
    fetch(`${API_BASE}/admin/launch`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then(setStatus)
      .catch(() => setStatus(null));
    void readLaunchFacts(token, { fresh: true }).then(setStanding);
    fetch(`${API_BASE}/admin/launch/preflight${spanish ? "?lang=es" : ""}`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then(setPreflight)
      .catch(() => setPreflight(null));
  }, [token, spanish]);
  useEffect(() => {
    load();
    fetch(`${API_BASE}/admin/launch/steward-candidates`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => {
        setCandidates(d.candidates ?? []);
        setPowerCount(Number(d.powerCount ?? 0));
      })
      .catch(() => setCandidates([]));
  }, [load, token]);

  const ask = () => {
    const ratifying = (status?.vote as LaunchVote | undefined)?.ratifying;
    const question = ratifying
      ? t({ message: "Open the vote on starting the Game? Issuance is already open and does not restart: the day this carries is the Game's birthday. It carries the moment enough of its roll have said yes, unless somebody on it has said no.", context: "JourneyToLaunch, confirm before opening the launch vote of a village already issuing" })
      : t({ message: "Open the vote on starting the Game? It carries the moment enough of its roll have said yes, unless somebody on it has said no. It does not wait for its window to end.", context: "JourneyToLaunch, confirm before opening the launch vote" });
    const sends = listed ? ` ${t({ message: `When it carries, the list of what people gave before is sent: ${listed}. What is sent cannot be taken back.`, context: "road to launch, confirm before opening the launch vote" })}` : "";
    if (!window.confirm(question + sends)) return;
    setBusy(true);
    setRefusal("");
    fetch(`${API_BASE}/admin/launch/propose`, { method: "POST", headers: authHeaders(token, { "Content-Type": "application/json" }), body: JSON.stringify({ slate }) })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.message ?? d.error ?? t({ message: "Refused", context: "road to launch, opening the launch vote: the server refused and gave no reason" }));
        load();
        onChanged();
      })
      .catch((e) => setRefusal(String(e?.message ?? t({ message: "The vote did not open.", context: "road to launch, opening the launch vote: it failed with no message" }))))
      .finally(() => setBusy(false));
  };

  return (
    <div className="flex flex-col gap-4">
      {preflight && !carried ? (
        <div className={TILE} data-road-preflight={preflight.canOpen ? "ready" : "short"}>
          <p className={LABEL}>{preflight.heading}</p>
          <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
            {preflight.conditions.map((c) => (
              <li key={c.id} className="text-sm" data-road-condition={c.id} data-met={c.met ? "yes" : "no"}>
                <span className="font-medium text-foreground">{c.title}</span>
                {c.blocks && !c.met ? (
                  <span className="text-muted-foreground" data-road-condition-blocks="">
                    {" · "}
                    {t({ message: "Holds the vote back", context: "road to launch, a row that blocks" })}
                  </span>
                ) : null}
                <span className="text-muted-foreground">
                  {" · "}
                  {c.proof}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {status && !carried ? (
        <KitTells
          does={t({ message: "Opens the village's vote on starting the Game. It carries the moment enough people on its roll have said yes, unless one of them has said no, and it cannot be undone once it carries: the season turns, the founders named take the steward role, and what only a founder could do before the Game began ends.", context: "road to launch, what opening the launch vote does" })}
          told={[
            t({ message: "Every founder on the vote's roll, by a notice that the vote is open", context: "road to launch, who is told when the launch vote opens" }),
            t({ message: "The whole village, on its pulse", context: "road to launch, who is told when the launch vote opens" }),
          ]}
        />
      ) : null}
      {status ? (
        <StartTheGame
          status={status}
          vote={status.vote ?? null}
          facts={standing?.facts ?? null}
          isFounder={isFounder}
          busy={busy}
          onAsk={ask}
          candidates={candidates}
          powerCount={powerCount}
          slate={slate}
          onToggleSlate={(id) => setSlate((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
          refusal={refusal}
        />
      ) : (
        <p className={HINT} aria-busy="true">
          <Trans context="road to launch, while the vote stone is read">Reading where the vote stands.</Trans>
        </p>
      )}
    </div>
  );
}
