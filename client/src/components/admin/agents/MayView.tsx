/**
 * WHAT AGENTS MAY DO (design/AGENTS.md 2.5, build step 3): the three shelves, read only, from the code's own lists and
 * this village's agents' list (GET /api/admin/agent-admin-paths). No control here changes a list.
 *
 * The middle shelf is OPEN (the founder, 28 Nov 2026: "NO leave them open to agents."): each route says what the
 * connector does with it today, computed by the connector's own decision functions (shelves.ts).
 */
import { AgentsFrame } from "./frame";
import { isRefused, useAgentPaths } from "./agentReads";
import { buildShelves, refusedOnOpenShelf, type RouteToday } from "./shelves";
import { useAgentWords, type AgentWords } from "./agentWords";
import type { PersonMode } from "@shared/agentAdmin";

function Today({ r, w }: { r: RouteToday; w: AgentWords }) {
  const word = (s: RouteToday["listed"]) => (s === "open" ? w.openToday : w.refusedToday);
  return (
    <>
      <span className="agents-route">{r.route}</span>
      <span className="agents-pill" data-today-listed={r.listed}>{w.todayListed(word(r.listed))}</span>
      <span className="agents-pill" data-today-full={r.fullAccess}>{w.todayFull(word(r.fullAccess))}</span>
    </>
  );
}

export default function MayView({ token }: { token: string }) {
  const w = useAgentWords();
  const [paths, reload] = useAgentPaths(token);
  const mode: Record<PersonMode, string> = { always: w.modeAlways, writes: w.modeWrites, personal: w.modePersonal };

  return (
    <AgentsFrame>
      <section className="agents-stack" data-agents-view="may" aria-labelledby="agents-may-title">
        <h2 id="agents-may-title" className="agents-title">{w.mayTitle}</h2>
        <p className="kit-text">{w.mayLede}</p>
        <p className="agents-gap">{w.mayReadOnly}</p>
        {paths.phase === "loading" ? (
          <p className="kit-quiet" role="status">{w.loading}</p>
        ) : paths.phase === "failed" ? (
          isRefused(paths) ? (
            <p className="agents-gap" role="status" data-agents-block="">{w.refused}</p>
          ) : (
            <div className="kit-acts">
              <p role="alert" className="agents-alert">{w.failed(w.mayFailed)}</p>
              <button type="button" className="kit-press" onClick={reload}>{w.reload}</button>
            </div>
          )
        ) : (
          (() => {
            const doc = { paths: Array.isArray(paths.body.document?.paths) ? (paths.body.document.paths as any[]) : [] };
            const s = buildShelves(doc, { leadApprovedWrites: paths.body.leadApprovedWrites?.on === true });
            const differs = refusedOnOpenShelf(s);
            return (
              <>
                <article className="agents-card" data-shelf="person" aria-labelledby="shelf-person">
                  <h3 id="shelf-person" className="agents-h3">{w.shelfPerson}</h3>
                  <p className="kit-text">{w.shelfPersonLine}</p>
                  <p className="kit-small">{w.ruleFrom}</p>
                  <ul className="agents-shelf-list">
                    {s.personAlone.rules.map((r) => (
                      <li key={r.key} data-rule={r.key}>
                        {r.words} <span className="kit-quiet">{mode[r.mode]}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="kit-label">{w.closedNowTitle}</p>
                  <p className="kit-small">{w.closedNowRuling}</p>
                  <ul className="agents-shelf-list">
                    {s.personAlone.closedNow.map((r) => (
                      <li key={r.route} data-closed={r.route}>
                        <Today r={r} w={w} />
                      </li>
                    ))}
                  </ul>
                  <p className="agents-gap">{w.moneyKeysGap}</p>
                  <p className="agents-gap">{w.registryGap}</p>
                </article>

                <article className="agents-card" data-shelf="open" aria-labelledby="shelf-open">
                  <h3 id="shelf-open" className="agents-h3">{w.shelfOpen}</h3>
                  <p className="kit-text">{w.shelfOpenLine(differs.total)}</p>
                  <p className="kit-small">{w.shelfOpenRuling}</p>
                  {differs.listed > 0 || differs.fullAccess > 0 ? <p className="agents-gap" data-differs="">{w.shelfOpenDiffers(differs.listed, differs.fullAccess)}</p> : null}
                  <p className="kit-small">{w.adminRequestOnly}</p>
                  {s.openMarked.map((g) => (
                    <div key={g.area}>
                      <p className="kit-label">{g.area}</p>
                      <ul className="agents-shelf-list">
                        {g.routes.map((r) => (
                          <li key={r.route} data-open={r.route}>
                            <Today r={r} w={w} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </article>

                <article className="agents-card" data-shelf="ruling" aria-labelledby="shelf-ruling">
                  <h3 id="shelf-ruling" className="agents-h3">{w.shelfRuling}</h3>
                  <p className="kit-text">{w.shelfRulingLine}</p>
                  <ul className="agents-shelf-list">
                    {s.byRuling.map((r) => (
                      <li key={r.route} data-ruled={r.route}>
                        <Today r={r} w={w} />
                        <div className="kit-small">{w.rulingBy(r.ruling, r.words)}</div>
                        <div className="kit-quiet">{r.why}</div>
                        {r.forTheFounder ? <div className="kit-quiet">{w.forTheFounder(r.forTheFounder)}</div> : null}
                      </li>
                    ))}
                  </ul>
                  <p className="kit-label">{w.listTitle}</p>
                  <p className="kit-small">{paths.body.edited ? w.listEdited : w.listShipped}</p>
                  {s.list.length === 0 ? (
                    <p className="kit-quiet">{w.listEmpty}</p>
                  ) : (
                    <ul className="agents-shelf-list">
                      {s.list.map((e) => (
                        <li key={`${e.method} ${e.path}`}>
                          {e.label} <span className="agents-route">{`${e.method} ${e.path}`}</span>
                          {e.method !== "GET" ? <span className="agents-pill">{e.confirm === "agent" ? w.confirmAgent : w.confirmPerson}</span> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="kit-label">{w.readsTitle}</p>
                  <p className="kit-small">{w.readsRuling}</p>
                  <ul className="agents-shelf-list">
                    {s.shippedReads.map((e) => (
                      <li key={e.path}>
                        {e.label} <span className="agents-route">{`${e.method} ${e.path}`}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="kit-label">{w.leadTitle}</p>
                  <p className="kit-small">{s.leadApproved.on ? w.leadOn : w.leadOff}</p>
                  <ul className="agents-shelf-list">
                    {s.leadApproved.routes.map((e) => (
                      <li key={`${e.kind} ${e.method} ${e.path}`}>
                        <span className="agents-route">{`${e.method} ${e.path}`}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              </>
            );
          })()
        )}
      </section>
    </AgentsFrame>
  );
}
