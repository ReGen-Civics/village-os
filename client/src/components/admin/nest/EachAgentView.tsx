/**
 * EACH AGENT (design/AGENTS.md 2.6, build step 2): one card per agent account, then the full-access role, then the
 * members' own connectors, from the reads an admin already has. A key's value is never read or shown; of the signed-in
 * person's own connectors, only the start of the key, as Your agent shows it.
 *
 * "Stop it" is a stop that holds (shared/agentStop.ts): it asks for a reason and once, in the page, ends everything
 * "Sign out everywhere" ends, and holds until a person lifts it. A stopped agent's card says who stopped it, when and
 * why, and offers "Lift the stop", which asks once too.
 *
 * THE DOOR TO PLAYERS (client/src/components/admin/agentDoor.ts): each agent card, and the full-access card, link to
 * that agent's place on the Players tab, where a person changes what it may do. A link only: nothing here writes, and
 * the panel it opens asks its own gate.
 */
import { useState } from "react";
import GrowingTextField from "@/components/form/GrowingTextField";
import { KitTells } from "@/components/kit/KitAct";
import { KitList, KitRow } from "@/components/kit/KitPieces";
import { NestFrame } from "./frame";
import { isRefused, liftStop, stopAgent, useActions, useAgentAccounts, useAudit, useFullAccess, useOwnConnectors, usePlayers, type AgentAction, type AgentStopRow, type AuditRow, type PlayerRow } from "./agentReads";
import { useAgentWords, type AgentWords } from "./agentWords";
import { FULL_ACCESS_DOOR, playersAgentHref } from "../agentDoor";

export interface EachAgentViewProps {
  token: string;
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
}

/** Whether an account is an admin, as the roster says: the admin or founder role, or a power group with admin access. */
const isAdminRow = (p: PlayerRow | undefined) => !!p && (p.role === "admin" || p.role === "founder" || (Array.isArray(p.adminVia) && p.adminVia.length > 0));

/** The newest audit line that marked this account as an agent's, among the 200 the audit read gives. */
function markOf(audit: readonly AuditRow[], id: string): AuditRow | null {
  return audit.find((r) => r.targetType === "user" && r.targetId === id && /^marked an account as an agent's/.test(r.action)) ?? null;
}

function StopIt({ token, id, name, w, onDone }: { token: string; id: string; name: string; w: AgentWords; onDone: () => void }) {
  const [phase, setPhase] = useState<"idle" | "asking" | "busy" | { done: number } | { failed: string }>("idle");
  const [reason, setReason] = useState("");
  return (
    <div className="kit-act" data-kit-act="cannot-undo">
      {phase === "asking" || phase === "busy" ? (
        <div className="agents-ask" role="group" aria-label={w.stopPress(name)}>
          {/* What this does and who is told, drawn at the moment of the press (Release 8, "say it once"). */}
          <KitTells does={w.stopDoes(name)} told={w.stopTold} />
          <label className="kit-label" htmlFor={`agent-stop-reason-${id}`}>{w.stopReason}</label>
          <GrowingTextField id={`agent-stop-reason-${id}`} className="kit-field" rows={2} maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className="kit-text">{w.stopAsk(name)}</p>
          <div className="kit-acts">
            <button
              type="button"
              className="kit-press"
              data-tone="danger"
              disabled={phase === "busy"}
              onClick={async () => {
                setPhase("busy");
                const r = await stopAgent(token, id, reason.trim());
                setPhase(r.ok ? { done: r.keysEnded } : { failed: r.said });
                if (r.ok) onDone();
              }}
            >
              {w.stopYes}
            </button>
            <button type="button" className="kit-control" onClick={() => setPhase("idle")}>
              {w.notYet}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="kit-press" data-tone="danger" onClick={() => setPhase("asking")}>
          {w.stopPress(name)}
        </button>
      )}
      {typeof phase === "object" && "done" in phase ? <p role="status" className="kit-quiet">{w.stopped(name, phase.done)}</p> : null}
      {typeof phase === "object" && "failed" in phase ? <p role="alert" className="agents-alert">{w.stopFailed(phase.failed)}</p> : null}
    </div>
  );
}

function LiftIt({ token, id, name, w, onDone }: { token: string; id: string; name: string; w: AgentWords; onDone: () => void }) {
  const [phase, setPhase] = useState<"idle" | "asking" | "busy" | "done" | { failed: string }>("idle");
  return (
    <div className="kit-act">
      {phase === "asking" || phase === "busy" ? (
        <div className="agents-ask" role="group" aria-label={w.liftPress}>
          <p className="kit-text">{w.liftAsk(name)}</p>
          <div className="kit-acts">
            <button
              type="button"
              className="kit-press"
              disabled={phase === "busy"}
              onClick={async () => {
                setPhase("busy");
                const r = await liftStop(token, id);
                setPhase(r.ok ? "done" : { failed: r.said });
                if (r.ok) onDone();
              }}
            >
              {w.liftYes}
            </button>
            <button type="button" className="kit-control" onClick={() => setPhase("idle")}>
              {w.notYet}
            </button>
          </div>
        </div>
      ) : phase === "done" ? null : (
        <button type="button" className="kit-press" onClick={() => setPhase("asking")}>
          {w.liftPress}
        </button>
      )}
      {phase === "done" ? <p role="status" className="kit-quiet">{w.lifted(name)}</p> : null}
      {typeof phase === "object" && "failed" in phase ? <p role="alert" className="agents-alert">{w.liftFailed(phase.failed)}</p> : null}
    </div>
  );
}

function AgentCard({ id, w, token, player, playersOk, audit, auditOk, actions, names, stop, onChanged, onOpenView }: { id: string; w: AgentWords; token: string; player: PlayerRow | undefined; playersOk: boolean; audit: readonly AuditRow[]; auditOk: boolean; actions: readonly AgentAction[] | null; names: Map<string, string>; stop: AgentStopRow | null; onChanged: () => void; onOpenView: EachAgentViewProps["onOpenView"] }) {
  const name = player?.name || w.notOnRoster;
  const mark = markOf(audit, id);
  const own = actions ? actions.filter((a) => a.actorUserId === id) : null;
  const keys = own ? new Set(own.map((a) => a.tokenId)).size : 0;
  return (
    <article className="agents-card" data-agents-card={id} aria-label={name}>
      <h3 className="agents-h3">
        {name} <span className="agents-pill">{w.agentAccount}</span>
      </h3>
      <dl className="agents-facts">
        <dt>{w.factWho}</dt>
        <dd>
          {!playersOk ? w.adminUnknown : isAdminRow(player) ? w.canAdmin : w.seraKind} {mark ? w.markedBy(names.get(mark.actorUserId ?? "") || w.notOnRoster, w.day(mark.at)) : !auditOk ? w.markUnread : w.markedUnknown}
        </dd>
        <dt>{w.factHolder}</dt>
        <dd>{w.holderNotBuilt}</dd>
        <dt>{w.factKeys}</dt>
        <dd>
          {w.keysNotShown} {own && keys > 0 ? w.keysSeen(keys) : null}
        </dd>
        <dt>{w.factLast}</dt>
        <dd>
          {own === null ? w.loading : own.length > 0 ? w.lastAct(w.when(own[0].createdAt)) : w.noAct}{" "}
          {own && own.length > 0 ? (
            <button type="button" className="kit-more" onClick={() => onOpenView("did", { agent: id })}>
              {w.allItDid}
            </button>
          ) : null}
        </dd>
      </dl>
      <p className="kit-quiet">
        {w.changeWhere}{" "}
        <a className="kit-more" href={playersAgentHref(id)} data-agents-door={id}>{w.changeOnPlayers}</a>
      </p>
      {stop ? (
        <>
          <p className="kit-text" data-agents-stop={id}>{w.heldStop(names.get(stop.by ?? "") || w.notOnRoster, w.day(stop.at), stop.reason)}</p>
          <LiftIt token={token} id={id} name={name} w={w} onDone={onChanged} />
        </>
      ) : (
        <StopIt token={token} id={id} name={name} w={w} onDone={onChanged} />
      )}
    </article>
  );
}

export default function EachAgentView({ token, onOpenView }: EachAgentViewProps) {
  const w = useAgentWords();
  const [accounts, reload] = useAgentAccounts(token);
  const [players] = usePlayers(token);
  const [audit] = useAudit(token);
  const [actions] = useActions(token);
  const [full] = useFullAccess(token);
  const [mine] = useOwnConnectors(token);

  const roster = players.phase === "ready" && Array.isArray(players.body) ? players.body : [];
  const names = new Map(roster.map((p) => [String(p.id), String(p.name ?? "")]));
  const auditRows = audit.phase === "ready" && Array.isArray(audit.body) ? audit.body : [];
  const playersOk = players.phase === "ready" && Array.isArray(players.body);
  const auditOk = audit.phase === "ready" && Array.isArray(audit.body);
  // An answer of the wrong shape ({} where the list belongs) is a read that failed, never "no agents" (QA P9-9).
  const agentList = accounts.phase === "ready" && Array.isArray(accounts.body.agents) ? accounts.body.agents : null;
  // The stops standing now, by account (shared/agentStop.ts). A stopped account that is no longer an agent's still holds its stop.
  const stops = new Map((accounts.phase === "ready" && Array.isArray(accounts.body.stops) ? accounts.body.stops : []).map((r) => [r.userId, r]));
  const actionRows = actions.phase === "ready" && Array.isArray(actions.body.actions) ? actions.body.actions : actions.phase === "failed" ? [] : null;

  return (
    <NestFrame>
      <section className="agents-stack" data-agents-view="agents" aria-labelledby="agents-each-title">
        <h2 id="agents-each-title" className="agents-title">{w.eachAgentTitle}</h2>
        <p className="kit-text">{w.eachLede}</p>
        {accounts.phase === "loading" ? (
          <p className="kit-quiet" role="status">{w.loading}</p>
        ) : accounts.phase === "failed" || !agentList ? (
          accounts.phase === "failed" && isRefused(accounts) ? (
            <p className="agents-gap" role="status" data-agents-block="">{w.refused}</p>
          ) : (
            <div className="kit-acts">
              <p role="alert" className="agents-alert">{w.failed(w.eachAgentTitle)}</p>
              <button type="button" className="kit-press" onClick={reload}>{w.reload}</button>
            </div>
          )
        ) : agentList.length === 0 ? (
          <p className="kit-quiet">{w.eachEmpty}</p>
        ) : (
          agentList.map((id) => (
            <AgentCard key={id} id={id} w={w} token={token} player={roster.find((p) => String(p.id) === id)} playersOk={playersOk} audit={auditRows} auditOk={auditOk} actions={actionRows} names={names} stop={stops.get(id) ?? null} onChanged={reload} onOpenView={onOpenView} />
          ))
        )}

        <article className="agents-card" data-agents-card="full-access" aria-labelledby="agents-full-title">
          <h3 id="agents-full-title" className="agents-h3">{w.fullTitle}</h3>
          {full.phase === "ready" ? (
            <>
              <p className="kit-text">{full.body.on && full.body.roleName ? w.fullOn(full.body.roleName) : w.fullOff}</p>
              {full.body.on && full.body.setBy ? <p className="kit-quiet">{w.fullSet(full.body.setBy, w.day(full.body.setAt))}</p> : null}
              {full.body.on ? <p className="kit-quiet">{full.body.readsOpen ? w.readsOpen : w.readsClosed}</p> : null}
              <p className="kit-quiet">
                {w.fullWhere}{" "}
                <a className="kit-more" href={playersAgentHref(FULL_ACCESS_DOOR)} data-agents-door={FULL_ACCESS_DOOR}>{w.fullOnPlayers}</a>
              </p>
            </>
          ) : full.phase === "failed" ? (
            <p className={isRefused(full) ? "agents-gap" : "agents-alert"}>{isRefused(full) ? w.refused : w.failed(w.fullTitle)}</p>
          ) : (
            <p className="kit-quiet" role="status">{w.loading}</p>
          )}
        </article>

        <article className="agents-card" data-agents-card="connectors" aria-labelledby="agents-conn-title">
          <h3 id="agents-conn-title" className="agents-h3">{w.connectorsTitle}</h3>
          <p className="kit-text">{w.connectorsLine}</p>
          <p className="kit-label">{w.yourConnectors}</p>
          {mine.phase === "ready" ? (
            (mine.body.tokens ?? []).length === 0 ? (
              <p className="kit-quiet">{w.yourNone}</p>
            ) : (
              <KitList label={w.yourConnectors}>
                {(mine.body.tokens ?? []).map((c) => (
                  <KitRow
                    key={c.id}
                    title={c.name}
                    line={w.connectorLine(`${c.prefix}...`, w.day(c.createdAt), c.lastUsedAt ? w.when(c.lastUsedAt) : w.neverUsed)}
                    end={<span className="agents-pill">{c.live ? w.connectorLive : w.connectorEnded}</span>}
                  />
                ))}
              </KitList>
            )
          ) : mine.phase === "failed" ? (
            <p className="agents-alert">{w.failed(w.yourConnectors)}</p>
          ) : (
            <p className="kit-quiet" role="status">{w.loading}</p>
          )}
          <p className="kit-quiet">
            {w.yourWhere}{" "}
            <a className="kit-more" href="/profile/settings">{w.yourAgentLink}</a>
          </p>
        </article>
      </section>
    </NestFrame>
  );
}
