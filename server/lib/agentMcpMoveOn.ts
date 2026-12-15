/**
 * MOVING APPLICATIONS ON, THROUGH THE PERSON'S OWN AGENT (the lead, 15 Dec 2026: "I want you to be able to move it.
 * Can we update the connector for you to be able to assist in this?"). The rule is shared/moveOnAsk.ts.
 *
 *   my_next_steps               applicants.read     the open applications with an act waiting on the holder: first
 *                                                   name, roles, step and acts, and nothing else
 *   ask_to_move_application_on  applications.move   ASKS the holder to move one application they named on to a later
 *                                                   step. It writes nothing on the application and sends no letter
 *
 * The agent only asks. Every write on an application stays a person's (server/lib/applicantDoorGuard.ts), so the ask
 * waits in Your work, and the holder's own Yes, in their own session, moves it and sends its letter. Both tools stay
 * closed until the Anchor records its approval of AI agents, like the other reads of applicants. The two routes they
 * name are the only ones under the applications door any tool names (server/lib/applicationReview.refusal.test.ts).
 */
import type { RouteAnswer, ToolDef, ToolOutcome } from "./agentMcp";
import { AGENT_CONFIRM_HREF, AGENT_CONFIRM_WORDS } from "../../shared/agentWriteConfirm";
import { MOVE_ON_TARGETS, type MoveOnTarget } from "../../shared/moveOn";
import { MOVE_ON_ASK_WORDS, moveOnAskSays, moveOnAskSummary, moveOnEchoOf, type MoveOnPreview } from "../../shared/moveOnAsk";
import { echoHash } from "./agentTokens";
import { refusalWords } from "./refuse";

const APPS = "/api/governance/applications";
const NEXT_STEPS = `${APPS}/next-steps`;
const moveOnPath = (ref: string) => `${APPS}/${encodeURIComponent(ref)}/move-on`;

/** An outside applicant's reference, exactly: the only kind a move on takes. */
const refOf = (v: unknown): string | null => (typeof v === "string" && /^op-[0-9a-f]{20}$/.test(v.trim()) ? v.trim() : null);

const closed = (): ToolOutcome => ({ ok: false, ...refusalWords("agent.moveOnClosedToAgents", "Applicant data stays closed to agents until the Anchor records its approval of AI agents."), detail: { code: "ai_agents_not_approved" } });

function refusal(what: string, a: RouteAnswer): ToolOutcome {
  const b = (a.body && typeof a.body === "object" ? a.body : {}) as Record<string, unknown>;
  const words = typeof b.message === "string" ? b.message : typeof b.error === "string" ? b.error : `status ${a.status}`;
  return { ok: false, error: `${what}: ${words}`, detail: { status: a.status, code: typeof b.error === "string" ? b.error : null } };
}

/** One row of My next steps, as the agent reads it: never an email, an answer, a note or a score. */
function rowOut(r: unknown): Record<string, unknown> | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  return {
    ref: String(o.ref ?? ""),
    firstName: typeof o.firstName === "string" ? o.firstName : null,
    roles: Array.isArray(o.roles) ? o.roles.map(String) : [],
    stage: String(o.stage ?? ""),
    acts: Array.isArray(o.acts) ? o.acts.map(String) : [],
  };
}

export const MOVE_ON_TOOLS: readonly ToolDef[] = [
  {
    name: "my_next_steps",
    scope: "applicants.read",
    kind: "read",
    title: "My next steps on open applications",
    description:
      "The open applications with an act waiting on this person, in the order of the process: each one's reference, the applicant's first name, the roles applied for, the step it is at, and the acts waiting on this person (such as score, shortlist, ask_references, decide). No contact details, no answers, no notes, no scores. It touches applicant data, so it stays closed until the Anchor records its approval of AI agents. Read only. To move one on, the person names it and you call ask_to_move_application_on.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    routes: [`GET ${NEXT_STEPS}`],
    async run(_args, ctx) {
      if (!ctx.applicantDataOpen || !(await ctx.applicantDataOpen())) return closed();
      const a = await ctx.dispatch("GET", NEXT_STEPS);
      if (a.status === 404) return { ok: false, ...refusalWords("agent.nextStepsNotOpen", "Applications are not open in this village.") };
      if (a.status !== 200) return refusal("Your next steps could not be read", a);
      const rows = (a.body as { rows?: unknown[] } | null)?.rows;
      return { ok: true, result: { rows: (Array.isArray(rows) ? rows : []).map(rowOut).filter(Boolean) } };
    },
  },
  {
    name: "ask_to_move_application_on",
    scope: "applications.move",
    kind: "write",
    title: "Ask to move an application on",
    description:
      `Asks the person who holds this agent to move ONE application they named on to a later step: to is references (References and proposal) or final_interview (Final conversation). It moves nothing and sends no letter. It checks the person could press this move themselves, then files one ask in Your work saying in plain words what the move does: which conversations are marked done offline (no scorecard, notes kept), whether the shortlist is answered yes, and which letter goes to whom with which booking link. Only the person's Yes in the app moves it and sends the letter; a No sends nothing. Move only the applications the person named, one call each; never choose them. ${MOVE_ON_ASK_WORDS.closed}`,
    inputSchema: {
      type: "object",
      properties: {
        ref: { type: "string", description: "The application's reference, from my_next_steps, for an application the person named." },
        to: { type: "string", enum: [...MOVE_ON_TARGETS], description: "references (References and proposal) or final_interview (Final conversation)." },
      },
      required: ["ref", "to"],
      additionalProperties: false,
    },
    routes: [`GET ${APPS}/:ref/move-on`],
    async run(args, ctx) {
      if (!ctx.applicantDataOpen || !(await ctx.applicantDataOpen())) return closed();
      const ref = refOf(args.ref);
      if (!ref) return { ok: false, ...refusalWords("agent.moveOnRefNeeded", "ref is one application's reference, as My next steps gives it (op- and twenty characters). Move only the applications the person named."), detail: { code: "ref" } };
      if (!(MOVE_ON_TARGETS as readonly unknown[]).includes(args.to)) return { ok: false, ...refusalWords("agent.moveOnToNeeded", "to is references (References and proposal) or final_interview (Final conversation)."), detail: { code: "to" } };
      const to = args.to as MoveOnTarget;
      if (!ctx.personYes) return { ok: false, ...refusalWords("agent.serverCannotAskPersonsYes", AGENT_CONFIRM_WORDS.notWired), detail: { code: "person_yes_not_wired" } };
      // The move's own checks, as the holder: an application they cannot see, or may not move, is refused here.
      const a = await ctx.dispatch("GET", `${moveOnPath(ref)}?to=${to}`);
      if (a.status === 404) return { ok: false, ...refusalWords("agent.moveOnNoSuchApplication", "No open application by that reference is yours to move. Check the reference in my_next_steps."), detail: { code: "not_found" } };
      if (a.status === 403) return { ok: false, ...refusalWords("agent.moveOnNotTheirs", "Only a person who could press this move themselves can ask for it, and the person who holds this agent cannot move this one."), detail: { code: "not_allowed" } };
      if (a.status !== 200) return refusal("It cannot be moved on", a);
      const preview = (a.body as { preview?: MoveOnPreview } | null)?.preview;
      if (!preview || preview.ref !== ref || preview.to !== to) return { ok: false, ...refusalWords("agent.moveOnUnread", "The move could not be read. Nothing was asked.") };
      const summary = moveOnAskSummary(preview);
      const says = moveOnAskSays(preview);
      const asked = await ctx.personYes.ask({
        tool: "ask_to_move_application_on",
        kind: "move_on",
        method: "POST",
        path: moveOnPath(ref),
        echoHash: echoHash(moveOnEchoOf(preview)),
        summary,
        platformSays: says,
        detail: { move: { ref, first: preview.first, from: preview.from, to, says } },
        agentSays: null,
      });
      return {
        ok: true,
        result: {
          asked: true,
          moved: false,
          summary,
          says,
          personYes: { id: asked.id, status: asked.status, where: AGENT_CONFIRM_HREF, expiresAt: asked.expiresAt },
          message: `${summary}. ${says} ${MOVE_ON_ASK_WORDS.asked(AGENT_CONFIRM_HREF)}`,
        },
      };
    },
  },
];
