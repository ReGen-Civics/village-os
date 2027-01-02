/**
 * THE DOORS TO DECISIONS ON HYPHA (0481). The rules are in
 * server/lib/hypha/decisions.ts; this file says who may open which door.
 *
 *   GET  /api/admin/hypha/decisions             every record, and where decisions live
 *   POST /api/admin/hypha/decisions/:id/find    which agreements on Hypha could be this one
 *   POST /api/admin/hypha/decisions/:id/bind    this is the proposal that carries it
 *   POST /api/admin/hypha/decisions/:id/match   I read it there, and the words match or they do not
 *   POST /api/admin/hypha/decisions/run         read Base now
 *   job  hypha-decisions                        reads Base every five minutes
 *
 * Writing needs `proposal.decide`, the power to record a decision's outcome. A
 * member reads where a decision is recorded on the decision's own page.
 *
 * NOT BEHIND THE MODULE. What was put on Hypha must be able to finish after the
 * module is switched off, and with it off nothing new is ever recorded. Where
 * decisions live is two ordinary dials, so it is changed through the dial write
 * and its rules.
 */
import type { Express, Request, Response } from "express";
import { hasCapability } from "../../shared/capabilities";
import { MODULES_BY_ID } from "../../shared/modules";
import type { AppDeps } from "../lib/appDeps";
import { releaseFromHypha, stopRefusedOnHypha, type LandingDeps } from "../lib/applyDue";
import { recordEvent } from "../lib/events";
import { createDecisionChain, type DecisionChain } from "../lib/hypha/decisionChain";
import { createHyphaDecisions, type HyphaDecisions, type Outcome } from "../lib/hypha/decisions";
import type { HyphaOutcome, Landed } from "../lib/hypha/outcomeLanding";
import { effectiveLifecycle, storedLifecycle } from "../lib/modules";
import { refuseWith } from "../lib/refuse";
import { registerJob } from "../lib/scheduler";
import { stringVar } from "../lib/variables";
import { openRecords, runningThatWait } from "../repos/hyphaDecisions";
import { setBallotOpenedHook } from "../lib/ballots";

type Deps = Pick<
  AppDeps,
  "authedUser" | "capabilityCtx" | "firstName" | "getPool" | "guardCapability" | "isAdmin" | "mayStillSee" | "members" | "notify" | "notifyAdmins"
> & {
  liveHoldersOf(capability: string): Promise<string[]>;
  villageName(): string;
  origin(): string;
  proposalDocument(proposalId: string): Promise<string>;
  land(outcome: HyphaOutcome): Promise<Landed>;
  landingDeps(): LandingDeps;
  /** A test hands in a chain of its own. The server reads Base. */
  chain?: DecisionChain;
};

const DECIDE = "proposal.decide" as const;
const DECISIONS_PAGE = "/modules/hypha";

export function register(app: Express, deps: Deps): HyphaDecisions {
  const { authedUser, getPool, guardCapability, isAdmin, mayStillSee, members, notify, notifyAdmins } = deps;
  const nameOf = async (id: string) => {
    const user = await members.byId(id).catch(() => null);
    return user ? deps.firstName(String(user.name ?? "")) : "A departed member";
  };

  const engine = createHyphaDecisions({
    getPool,
    chain: deps.chain ?? createDecisionChain(() => stringVar("hypha.proposals_address"), () => stringVar("hypha.space_factory_address")),
    moduleOn: () => ["members", "public"].includes(effectiveLifecycle("hypha")),
    switchedOff: () => storedLifecycle("hypha") === "off",
    votesHere: () => ["members", "public"].includes(effectiveLifecycle("governance")),
    villageName: deps.villageName,
    origin: () => deps.origin().replace(/\/+$/, "") || null,
    proposalDocument: deps.proposalDocument,
    nameOf,
    async stewards() {
      // The gate answers for each person, so this count and the doors below can never disagree.
      const ids = new Set(await deps.liveHoldersOf(DECIDE));
      for (const u of await members.all()) if (u.role === "admin" || u.role === "founder") ids.add(String(u.id));
      const able: string[] = [];
      for (const id of Array.from(ids)) {
        const user = await members.byId(id);
        if (user && hasCapability(DECIDE, await deps.capabilityCtx(user))) able.push(id);
      }
      return able;
    },
    land: deps.land,
    release: (ballotId) => releaseFromHypha(deps.landingDeps(), ballotId),
    stop: (ballotId) => stopRefusedOnHypha(deps.landingDeps(), ballotId),
    tell: {
      ready: (r) =>
        notifyAdmins("governance", `A carried change waits to be put on Hypha: ${r.title}`, `hypha-decision:${r.id}:ready`, DECISIONS_PAGE, undefined, {
          words: { key: "alert.hyphaRecordReady", params: { title: r.title } },
        }),
      read: (r, except) =>
        notifyAdmins("governance", `Read this on Hypha and say whether the words match: ${r.title}`, `hypha-decision:${r.id}:read:${r.proposalId}`, DECISIONS_PAGE, [except], {
          words: { key: "alert.hyphaRecordRead", params: { title: r.title } },
        }),
      again: (r) =>
        notifyAdmins("governance", `Hypha closed this with no answer, so it can be put there again: ${r.title}`, `hypha-decision:${r.id}:again:${r.proposalId}`, DECISIONS_PAGE, undefined, {
          words: { key: "alert.hyphaRecordAgain", params: { title: r.title } },
        }),
      async returned(to, why) {
        await notify({
          userId: to.userId, type: "governance", title: `This no longer waits for Hypha, and it is yours again: ${to.title}`, body: why, link: to.path,
          dedupeKey: `hypha-decision:${to.ref}:returned`, words: { key: "governance.backFromHypha", params: { title: to.title } },
        });
      },
      async ended(r, openedBy, title) {
        await notifyAdmins("governance", `Hypha ended this without passing it: ${r.title}`, `hypha-decision:${r.id}:ended:${r.proposalId}`, DECISIONS_PAGE, undefined, {
          words: { key: "alert.hyphaRecordEnded", params: { title: r.title } },
        });
        if (!openedBy) return;
        await notify({
          userId: openedBy, type: "governance", title: `The vote did not pass: ${title}`, link: `/governance/decisions/${r.ref}`,
          dedupeKey: `hypha-decision:${r.id}:ended:opener`, words: { key: "governance.voteDidNotPass", params: { title } },
        });
      },
    },
  });

  /*
   * A person is asked to settle a change that waits for Hypha before switching the
   * module off, beside whatever else already holds it on. So is a vote that runs now
   * and was opened on those terms. The village's own vote is
   * not held back by it (`finishesWhileOff` in shared/modules.ts), and what waited
   * then goes back to its proposer. A record kept only for the account holds nothing.
   */
  const hypha = MODULES_BY_ID["hypha"];
  const others = hypha.openStateCheck;
  hypha.openStateCheck = async () => {
    const before = others ? await others() : { count: 0, description: "" };
    const n = (await openRecords(getPool())).filter((r) => r.waits && r.kind === "ballot").length;
    const running = await runningThatWait(getPool());
    const said = [
      ...(before.count ? [before.description] : []),
      ...(n ? [`${n} carried change(s) still waiting for Hypha. Each takes effect, or ends, with the vote there`] : []),
      ...(running ? [`${running} vote(s) running now whose decision waits for Hypha if it carries. Each has to close first`] : []),
    ];
    return { count: before.count + n + running, description: said.join(". ") };
  };
  setBallotOpenedHook(engine.opened);

  app.get("/api/admin/hypha/decisions", async (req, res) => {
    if (!(await isAdmin(req)) && !(await mayStillSee(req, DECIDE))) return res.status(401).json({ error: "auth_required" });
    res.json(await engine.adminView((await authedUser(req))?.id ?? null));
  });

  /** The person behind a write, once the gate has let them through. Null means the answer has gone. */
  async function steward(req: Request, res: Response): Promise<string | null> {
    if (!(await guardCapability(req, res, DECIDE))) return null;
    const user = await authedUser(req);
    if (user) return String(user.id);
    res.status(401).json({ error: "auth_required" });
    return null;
  }

  async function answer<T extends object>(res: Response, out: Outcome<T>, trail: { by: string; id: string; what: string } | null, body: object): Promise<void> {
    if (!out.ok) {
      refuseWith(res, out.status, out);
      return;
    }
    if (trail) {
      await recordEvent(getPool(), {
        kind: "audit", text: `hypha-decision:${trail.what}`, actorUserId: trail.by, entityType: "hypha_decision", entityRef: trail.id, audience: "admin",
      });
    }
    res.json({ success: true, ...body });
  }

  // Above the routes with an id in them, or "run" would be read as one.
  app.post("/api/admin/hypha/decisions/run", async (req, res) => {
    if (!(await steward(req, res))) return;
    res.json({ success: true, ...(await engine.settle()) });
  });

  app.post("/api/admin/hypha/decisions/:id/find", async (req, res) => {
    if (!(await steward(req, res))) return;
    const out = await engine.find(String(req.params.id));
    await answer(res, out, null, out.ok ? { found: out.found } : {});
  });

  app.post("/api/admin/hypha/decisions/:id/bind", async (req, res) => {
    const by = await steward(req, res);
    if (!by) return;
    const id = String(req.params.id);
    const out = await engine.bind(id, { proposal: req.body?.proposal, by });
    await answer(res, out, out.ok ? { by, id, what: `named:${out.record.proposalId}` } : null, out.ok ? { proposalId: out.record.proposalId } : {});
  });

  app.post("/api/admin/hypha/decisions/:id/match", async (req, res) => {
    const by = await steward(req, res);
    if (!by) return;
    const id = String(req.params.id);
    const proposalId = String(req.body?.proposalId ?? "");
    const out = await engine.match(id, { proposalId, matches: req.body?.matches === true, by });
    await answer(res, out, out.ok ? { by, id, what: `${out.matched ? "words-match" : "words-differ"}:${proposalId.slice(0, 32)}` } : null, out.ok ? { matched: out.matched } : {});
  });

  /*
   * It finishes what people decided and decides nothing: the village voted, two
   * stewards named and read the proposal, and the space voted on Hypha. It runs
   * whatever the module says, so what is waiting there always gets its answer.
   */
  registerJob("hypha-decisions", 5 * 60 * 1000, async () => {
    const r = await engine.settle();
    if (!r.passed && !r.ended && !r.dropped && !r.freed && !r.silent) return undefined;
    return `${r.passed} passed on Hypha, ${r.ended} ended there, ${r.freed} to put there again, ${r.dropped} stopped here, ${r.silent} not read`;
  });

  return engine;
}
