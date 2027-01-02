/**
 * WHAT AGENTS DID (design/AGENTS.md 2.3, build step 1): every act the record holds, newest first, one line each, with
 * a quiet second line saying its kind, for whom, who directed it where the record holds that, and what a guard stopped.
 * Filters by agent, by person and by kind, carried in the view's address so a filtered list can be linked. They sit in
 * the Nest's Rail (DidRail, handed to the shell by panel.tsx), which reads the same record through the same reads.
 *
 * Reads only routes that exist (agentReads.ts). Where the record does not hold what the founder asked for, the page
 * says so in one line.
 */
import { isAdminPathTool } from "@shared/agentAdmin";
import { KitList, KitRow } from "@/components/kit/KitPieces";
import { NestFrame } from "./frame";
import { ACTIONS_READ_LIMIT, isRefused, useActions, useAgentAccounts, useAgentPaths, useApprovals, usePlayers } from "./agentReads";
import { actorsOf, buildRecord, filterRecord, peopleOf, RECORD_KINDS, type RecordFilter, type RecordRow } from "./record";
import { useAgentWords, type AgentWords } from "./agentWords";

export interface DidViewProps {
  token: string;
  params: Readonly<Record<string, string>>;
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
}

/** The row's one line: when, which agent, what it called in plain words. */
function rowSentence(r: RecordRow, w: AgentWords): string {
  const who = r.kind === "approved" ? w.anAgent : r.actorIsAgent ? w.asAgent(r.actorName || w.notOnRoster) : w.asConnector(r.actorName || w.notOnRoster);
  const what = r.kind === "approved" ? (r.what ?? w.didUnlabelled) : isAdminPathTool(r.tool) ? (r.pathLabel ? w.didPath(r.pathLabel) : w.didUnlabelled) : w.didTool(r.tool ?? "");
  return `${w.when(r.at)}. ${who}: ${what}.`;
}

/** The second line: only what the record holds about THIS act, or nothing. A refusal's rule leads it. */
function rowFacts(r: RecordRow, w: AgentWords): string | null {
  const parts: string[] = [];
  if (r.kind === "refused") parts.push(r.ruleWords ? w.refusedRule(r.ruleWords) : w.refusedBare);
  // An approved write: what it changed, then the approval, quoted last, as the agent typed it.
  if (r.kind === "approved" && r.aboutName) parts.push(w.subjectOf(r.aboutName));
  if (r.kind === "approved") parts.push(r.approvedBy ? w.approvedBy(r.approvedBy, r.approvalNote ?? "") : w.approvedNoName);
  if (r.kind !== "approved" && !r.actorIsAgent && r.actorName) parts.push(w.forPerson(r.actorName));
  if (r.kind !== "approved" && r.aboutName) parts.push(w.touched(r.aboutName));
  if (r.kind === "asked") parts.push(w.askedLine);
  if (r.kind === "undone") parts.push(w.undoneLine);
  return parts.length ? parts.join(" ") : null;
}

function Filters({ w, filter, agents, people, set }: { w: AgentWords; filter: RecordFilter; agents: ReturnType<typeof actorsOf>; people: ReturnType<typeof peopleOf>; set: (f: RecordFilter) => void }) {
  const chip = (on: boolean, label: string, onPress: () => void, key: string) => (
    <button key={key} type="button" className="agents-chip" aria-pressed={on} onClick={onPress}>
      {label}
    </button>
  );
  return (
    <details className="agents-filters" open data-agents-filters="">
      {/* Filters only draw in the Rail, so they start open wherever the Rail is drawn (the narrow width closed them, and a summary with no marker read as a lone heading). */}
      <summary>
        <span className="agents-marker" aria-hidden="true" data-agents-marker="" />
        {w.filters}
      </summary>
      <fieldset className="agents-chips">
        <legend>{w.byAgent}</legend>
        {chip(!filter.agent, w.all, () => set({ ...filter, agent: undefined }), "all")}
        {agents.map((a) => chip(filter.agent === a.id, a.name || w.notOnRoster, () => set({ ...filter, agent: a.id }), a.id))}
      </fieldset>
      <label className="kit-label">
        {w.byPerson}
        <select className="kit-field" value={filter.who ?? ""} onChange={(e) => set({ ...filter, who: e.target.value || undefined })}>
          <option value="">{w.everyone}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="agents-chips">
        <legend>{w.byKind}</legend>
        {chip(!filter.kind, w.all, () => set({ ...filter, kind: undefined }), "all")}
        {RECORD_KINDS.map((k) => chip(filter.kind === k, w.kinds[k], () => set({ ...filter, kind: k }), k))}
      </fieldset>
    </details>
  );
}

/** The record as rows, from the five existing reads. The View and the Rail both call it; the reads are shared (agentReads.ts). */
function useRecord(token: string) {
  const [actions, reloadActions] = useActions(token);
  const [approvals, reloadApprovals] = useApprovals(token);
  const [accounts, reloadAccounts] = useAgentAccounts(token);
  const [players] = usePlayers(token);
  const [paths] = useAgentPaths(token);

  const rows =
    actions.phase === "ready"
      ? buildRecord({
          actions: Array.isArray(actions.body.actions) ? actions.body.actions : [],
          approvals: approvals.phase === "ready" && Array.isArray(approvals.body.writes) ? approvals.body.writes : [],
          agentIds: accounts.phase === "ready" && Array.isArray(accounts.body.agents) ? accounts.body.agents : [],
          players: players.phase === "ready" && Array.isArray(players.body) ? players.body : [],
          paths: paths.phase === "ready" ? paths.body.document?.paths ?? [] : [],
        })
      : null;
  // A read beside the record that failed is said, so a missing "who directed it" is never silent (QA P9-9).
  const approvalsFailed = approvals.phase === "failed" ? !isRefused(approvals) : approvals.phase === "ready" && !Array.isArray(approvals.body.writes);
  const accountsFailed = accounts.phase === "failed" ? !isRefused(accounts) : accounts.phase === "ready" && !Array.isArray(accounts.body.agents);
  const reloadBeside = () => { if (approvalsFailed) reloadApprovals(); if (accountsFailed) reloadAccounts(); };
  return { actions, reloadActions, approvals, rows, approvalsFailed, accountsFailed, reloadBeside };
}

const filterOf = (params: Readonly<Record<string, string>>): RecordFilter => ({ agent: params.agent || undefined, who: params.who || undefined, kind: params.kind || undefined });

/** The filters, as the Nest's Rail: each press opens the same view with the filter in its address. */
export function DidRail({ token, params, onOpenView }: DidViewProps) {
  const w = useAgentWords();
  const { rows } = useRecord(token);
  if (!rows || rows.length === 0) return null;
  const filter = filterOf(params);
  const set = (f: RecordFilter) => {
    const next: Record<string, string> = {};
    if (f.agent) next.agent = f.agent;
    if (f.who) next.who = f.who;
    if (f.kind) next.kind = f.kind;
    onOpenView("did", next);
  };
  return <Filters w={w} filter={filter} agents={actorsOf(rows)} people={peopleOf(rows)} set={set} />;
}

export default function DidView({ token, params }: DidViewProps) {
  const w = useAgentWords();
  const { actions, reloadActions, approvals, rows, approvalsFailed, accountsFailed, reloadBeside } = useRecord(token);
  const filter = filterOf(params);
  const shown = rows ? filterRecord(rows, filter) : null;
  const filtered = !!(filter.agent || filter.who || filter.kind);

  return (
    <NestFrame>
      <section className="agents-stack" data-agents-view="did" aria-labelledby="agents-did-title">
        <h2 id="agents-did-title" className="agents-title">{w.didTitle}</h2>
        <p className="kit-text">{w.didLede}</p>
        <p className="agents-gap" data-agents-gap="words">{w.gapWords}</p>
        {actions.phase === "loading" ? (
          <p className="kit-quiet" role="status">{w.loading}</p>
        ) : actions.phase === "failed" ? (
          isRefused(actions) ? (
            <p className="agents-gap" role="status" data-agents-block="">{w.refused}</p>
          ) : (
            <div className="kit-acts">
              <p role="alert" className="agents-alert">{w.failed(w.didTitle)}</p>
              <button type="button" className="kit-press" onClick={reloadActions}>{w.reload}</button>
            </div>
          )
        ) : rows && rows.length === 0 ? (
          <p className="kit-quiet">{w.didEmpty}</p>
        ) : (
          <>
            <p className="kit-quiet" data-agents-count="">
              {w.didCount(shown!.length, rows!.length)} {actions.phase === "ready" ? w.readAt(w.fromRecord, actions.at) : null}
            </p>
            {shown!.length === 0 && filtered ? (
              <p className="kit-quiet">{w.didNone}</p>
            ) : (
              <KitList label={w.didTitle}>
                {shown!.map((r) => (
                  <KitRow
                    key={r.key}
                    person={r.actorName ? { name: r.actorName } : undefined}
                    title={
                      <>
                        <span className="agents-mark" data-kind={r.kind}>{w.kinds[r.kind]}</span> {rowSentence(r, w)}
                      </>
                    }
                    line={
                      rowFacts(r, w) || (isAdminPathTool(r.tool) && r.method && r.path) ? (
                        <>
                          {rowFacts(r, w)}
                          {isAdminPathTool(r.tool) && r.method && r.path ? (
                            <details className="agents-more">
                              <summary>{w.routeMore}</summary>
                              <span className="kit-sr">{w.routeCalled}: </span>
                              <span className="agents-route">{`${r.method} ${r.path}`}</span>
                            </details>
                          ) : null}
                        </>
                      ) : undefined
                    }
                  />
                ))}
              </KitList>
            )}
          </>
        )}
        {approvals.phase === "failed" && approvals.status === 403 ? <p className="agents-gap" data-agents-gap="approvals">{w.approvalsRefused}</p> : null}
        {approvalsFailed || accountsFailed ? (
          <div className="kit-acts" role="alert" data-agents-beside-failed="">
            {approvalsFailed ? <p className="agents-alert">{w.approvalsFailed}</p> : null}
            {accountsFailed ? <p className="agents-alert">{w.accountsFailed}</p> : null}
            <button type="button" className="kit-press" onClick={reloadBeside}>{w.reload}</button>
          </div>
        ) : null}
        <p className="agents-gap" data-agents-gap="limit">{w.gapLimit(ACTIONS_READ_LIMIT)}</p>
      </section>
    </NestFrame>
  );
}
