/**
 * YOUR AGENT WAITS FOR YOUR YES (shared/agentWriteConfirm.ts), at `/governance/work#agent-confirmations`.
 *
 * A change your own agent asked to make for you, with full access or as an approved write, is written only after you
 * press Yes here. Each card shows what would be written, in your agent's words and the platform's own, and what your
 * agent says was approved: its statement, never a fact. Only you see these, and only you press them. A card waits an
 * hour for you, and a Yes stays good an hour after you press it (`YES_GOOD_FOR_MS`).
 *
 * An agent's ask to move an application on (shared/moveOnAsk.ts) draws its own card: its Yes waits ten seconds for Undo,
 * then the person's own session makes the move (./MoveOnAskCard.tsx).
 *
 * Draws nothing for a person with nothing waiting, or whom the read refuses.
 */
import { useCallback, useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { toast } from "sonner";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, EYEBROW, H2, HINT, TILE } from "@/components/journey/look";
import { authToken } from "@/lib/gameApi";
import type { AgentConfirmation } from "@shared/agentWriteConfirm";
import { emailReplies } from "@shared/campReplies";
import MoveOnAskCard from "./MoveOnAskCard";
import WeekAsked, { RepliesAsked, newWeek } from "./WeekAsked";

interface Reword { where: string; was: string; now: string }
/** A write that only changes texts, each from what it says to what it should say (shared/campTexts.ts), or null. */
function rewords(body: unknown): Reword[] | null {
  const b = (body && typeof body === "object" ? body : {}) as { changes?: unknown };
  if (Object.keys(b).join() !== "changes" || !Array.isArray(b.changes) || b.changes.length === 0) return null;
  const plain = (c: unknown): c is Reword => !!c && typeof c === "object" && Object.keys(c).sort().join() === "now,was,where" && Object.values(c).every((v) => typeof v === "string");
  return b.changes.every(plain) ? b.changes : null;
}

/** Old words beside new ones, as they read, so a yes to a long text is a yes to what it says. */
function Rewords({ changes }: { changes: Reword[] }) {
  const { t } = useLingui();
  return (
    <ul className="mt-2 grid gap-3">
      {changes.map((c) => (
        <li key={c.where} className="rounded-lg bg-muted p-3">
          <p className="break-words font-mono text-xs text-muted-foreground">{c.where}</p>
          <p className="mt-2 text-xs font-semibold text-foreground">{t({ message: "It will say", context: "agent confirmations, the new words of a text" })}</p>
          <p className="whitespace-pre-line break-words text-sm text-foreground">{c.now}</p>
          <p className="mt-2 text-xs font-semibold text-foreground">{t({ message: "It says now", context: "agent confirmations, the old words of a text" })}</p>
          <p className="whitespace-pre-line break-words text-sm text-muted-foreground">{c.was || t({ message: "Nothing yet", context: "agent confirmations, a text that is empty now" })}</p>
        </li>
      ))}
    </ul>
  );
}

/**
 * Exactly what one write sends, folded away but never hidden (8 Dec 2026): a person once pressed Yes on an org draft
 * whose changes the card did not show. A change of words stands open, old beside new, and so do a camp's new week and
 * the answers its guests gave by email.
 */
function WriteExactly({ method, path, body }: { method: string | null; path: string | null; body: unknown }) {
  const empty = body == null || (typeof body === "object" && Object.keys(body as object).length === 0);
  const [changes, week, replies] = [rewords(body), newWeek(body), emailReplies(body)];
  return (
    <details className={HINT} data-testid="agent-confirmation-exact" open={!!(changes || week || replies)}>
      <summary className="cursor-pointer">
        <Trans context="your work: agent's yes, what is sent exactly">What is sent, exactly</Trans>
      </summary>
      {method && path ? <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{method} {path}</p> : null}
      {changes ? <Rewords changes={changes} /> : week ? <WeekAsked {...week} /> : replies ? <RepliesAsked replies={replies} /> : empty ? null : <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-2 font-mono text-xs text-foreground">{JSON.stringify(body, null, 2)}</pre>}
    </details>
  );
}

export default function AgentConfirmations({ headers }: { headers: () => Record<string, string> }) {
  const { t } = useLingui();
  const [waiting, setWaiting] = useState<AgentConfirmation[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authToken()) return;
    try {
      const r = await fetch("/api/agent/confirmations", { headers: headers() });
      if (!r.ok) return setWaiting([]);
      const body = (await r.json()) as { waiting?: AgentConfirmation[] };
      setWaiting(Array.isArray(body.waiting) ? body.waiting : []);
    } catch {
      setWaiting([]);
    }
  }, [headers]);

  useEffect(() => {
    void load();
  }, [load]);

  async function press(id: string, yes: boolean) {
    setBusy(id);
    try {
      const r = await fetch(`/api/agent/confirmations/${encodeURIComponent(id)}/${yes ? "confirm" : "decline"}`, { method: "POST", headers: headers() });
      if (r.ok) {
        toast.success(yes
          ? t({ message: "Yes, given. Your agent can make this change now.", context: "your work: agent's yes, after Yes" })
          : t({ message: "No, given. Your agent will not make this change.", context: "your work: agent's yes, after No" }));
      } else {
        toast.error(t({ message: "This is no longer waiting. It was pressed already, or it lapsed.", context: "your work: agent's yes, refused" }));
      }
    } finally {
      setBusy(null);
      void load();
    }
  }

  if (waiting.length === 0) return null;
  return (
    <section id="agent-confirmations" aria-labelledby="agent-confirmations-heading" className={`${CARD} scroll-mt-24 space-y-4 p-5 sm:p-6`}>
      <div>
        <p className={EYEBROW}>
          <Trans context="your work: agent's yes, eyebrow">Your agent asks</Trans>
        </p>
        <h2 id="agent-confirmations-heading" className={`${H2} mt-1`}>
          <Trans context="your work: agent's yes, heading">Waiting for your yes</Trans>
        </h2>
        <p className={`${HINT} mt-1`}>
          <Trans context="your work: agent's yes, lede">Nothing here is written until you press Yes. Only you see these.</Trans>
        </p>
      </div>
      <ul className="space-y-3">
        {waiting.map((c) => c.kind === "move_on" && c.detail?.move ? (
          <li key={c.id} className={TILE} data-testid="agent-confirmation">
            <MoveOnAskCard ask={c} move={c.detail.move} headers={headers} busy={busy === c.id} onNo={() => void press(c.id, false)} onDone={() => void load()} />
          </li>
        ) : (
          <li key={c.id} className={`${TILE} space-y-2`} data-testid="agent-confirmation">
            <p className="text-base font-semibold text-foreground">{c.summary}</p>
            {c.platformSays ? (
              <p className={HINT}>
                <Trans context="your work: agent's yes, the platform's line">The platform describes it as: {c.platformSays}</Trans>
              </p>
            ) : null}
            {c.detail?.recipients ? (
              <p className={HINT}>
                <Trans context="your work: agent's yes, who an email goes to">It goes to {c.detail.recipients.to} ({c.detail.recipients.count})</Trans>
              </p>
            ) : null}
            {c.detail?.power ? (
              <div className={`${HINT} space-y-1`} data-testid="agent-confirmation-power">
                <p>
                  <Trans context="your work: agent's yes, the power group">Power group: {c.detail.power.group}</Trans>
                </p>
                {c.detail.power.adds.length ? (
                  <p>
                    <Trans context="your work: agent's yes, powers given">Gives it: {c.detail.power.adds.join("; ")}</Trans>
                  </p>
                ) : null}
                {c.detail.power.removes.length ? (
                  <p>
                    <Trans context="your work: agent's yes, powers taken away">Takes away: {c.detail.power.removes.join("; ")}</Trans>
                  </p>
                ) : null}
                {c.detail.power.person ? (
                  <p>
                    {c.detail.power.action === "remove"
                      ? <Trans context="your work: agent's yes, a holder taken out">Takes out: {c.detail.power.person}</Trans>
                      : <Trans context="your work: agent's yes, a holder added">Adds as holder: {c.detail.power.person}</Trans>}
                  </p>
                ) : null}
              </div>
            ) : null}
            {c.detail?.items?.length ? (
              <ul className={`${HINT} list-disc space-y-1 pl-5`}>
                {c.detail.items.map((i, n) => (
                  <li key={`${i.code ?? n}`}>{i.code ? `${i.code}: ` : ""}{i.summary}</li>
                ))}
              </ul>
            ) : null}
            {c.detail?.writes && c.detail.writes.length > 1 ? (
              <ol className="list-decimal space-y-3 pl-5" data-testid="agent-confirmation-writes">
                {c.detail.writes.map((w, n) => (
                  <li key={n} className="space-y-1">
                    <p className="text-sm font-medium text-foreground">{w.summary}</p>
                    {w.platformSays ? (
                      <p className={HINT}>
                        <Trans context="your work: agent's yes, the platform's line">The platform describes it as: {w.platformSays}</Trans>
                      </p>
                    ) : null}
                    {w.agentSays ? (
                      <p className={HINT}>
                        <Trans context="your work: agent's yes, what the agent says was approved">Your agent says {w.agentSays.by} approved it: "{w.agentSays.note}"</Trans>
                      </p>
                    ) : null}
                    <WriteExactly method={w.method} path={w.path} body={w.body} />
                  </li>
                ))}
              </ol>
            ) : c.detail?.writes?.length === 1 ? (
              <WriteExactly method={null} path={null} body={c.detail.writes[0]!.body} />
            ) : null}
            {c.agentSays ? (
              <p className={HINT}>
                <Trans context="your work: agent's yes, what the agent says was approved">Your agent says {c.agentSays.by} approved it: "{c.agentSays.note}"</Trans>
              </p>
            ) : null}
            {c.method && c.path ? <p className="break-all font-mono text-xs text-muted-foreground">{c.method} {c.path}</p> : null}
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className={BTN_PRIMARY} disabled={busy === c.id} onClick={() => void press(c.id, true)}>
                <Trans context="your work: agent's yes, the Yes button">Yes, make it</Trans>
              </button>
              <button type="button" className={BTN_SECONDARY} disabled={busy === c.id} onClick={() => void press(c.id, false)}>
                <Trans context="your work: agent's yes, the No button">No</Trans>
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
