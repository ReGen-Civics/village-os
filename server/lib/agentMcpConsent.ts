/**
 * CONSENT BETWEEN MEETINGS, THROUGH THE PERSON'S OWN AGENT (the lead, 30 Nov
 * 2026: "fully integrated in our Agents so that they can help with both inbound
 * (bringing all questions for us, etc) into our claude and sending our answers
 * into the Game"). docs/CIRCLE_CONSENT_DESIGN.md, section 9.
 *
 *   list_my_consent_asks     me.read          the proposals waiting on the person's answer
 *   read_consent_proposal    me.read          one proposal: its words, where it stands, what was said
 *   answer_consent_ask       consent.answer   consent, advise, object or ask for a call, AS THE PERSON,
 *                                             after their yes: two calls, the confirm token between them
 *
 * An agent never answers on its own: without the token the tool writes nothing
 * and hands back what it would send. Every call dispatches to the person's own
 * route (server/routes/circleConsent.ts), which records the answer as made
 * through their assistant and refuses an AGENT ACCOUNT outright, so an agent's
 * own token can neither be asked nor answer.
 */
import type { RouteAnswer, ToolDef } from "./agentMcp";
import { COMMENT_MAX, CONSENT_ANSWERS, type ConsentAnswer } from "../../shared/circleConsent";
import { refusalWords } from "./refuse";

const MINE = "/api/consent/mine";
const one = (id: string) => `/api/consent/${encodeURIComponent(id)}`;

const refusal = (what: string, a: RouteAnswer) => {
  const b = (a.body && typeof a.body === "object" ? a.body : {}) as Record<string, unknown>;
  return { ok: false as const, error: `${what}: ${String(b.message ?? b.error ?? `the route answered ${a.status}`)}` };
};

const idOf = (v: unknown): string | null => (typeof v === "string" && /^cp[0-9a-f]{22}$/.test(v.trim()) ? v.trim() : null);

export const CONSENT_TOOLS: readonly ToolDef[] = [
  {
    name: "list_my_consent_asks",
    scope: "me.read",
    kind: "read",
    title: "List the consent asks waiting on me",
    description:
      "The proposals sent to the village's anchor circle for consent between meetings whose open round asked this person and has no answer from them yet: each one's id, title, circle, when answers close (or that the clock is paused for a call), how many said yes so far, and whether the village runs it as a trial that binds nothing. Read a proposal with read_consent_proposal before helping the person answer.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    routes: [`GET ${MINE}`],
    async run(_args, ctx) {
      const a = await ctx.dispatch("GET", MINE);
      if (a.status === 404) return { ok: false, ...refusalWords("agent.consentBetweenMeetingsNotOpen", "Consent between meetings is not open here: the governance module is off in this village.") };
      if (a.status >= 300) return refusal("The asks could not be read", a);
      return { ok: true, result: a.body };
    },
  },
  {
    name: "read_consent_proposal",
    scope: "me.read",
    kind: "read",
    title: "Read a proposal sent for consent",
    description:
      "One proposal sent for consent, by id from list_my_consent_asks: title, what, why, what changes, the kinds that need a clear yes (silence never counts for them), where it stands (said yes, by silence once settled, objections, calls waiting, people not reached), the person's own answer so far, and what everyone asked has said. Silence counts as consent only for a person the message reached; a proposal marked highPriority also needs at least one person's yes, and the kinds that need a clear yes never close on silence.",
    inputSchema: {
      type: "object",
      properties: { proposalId: { type: "string", description: "The proposal's id, from list_my_consent_asks." } },
      required: ["proposalId"],
      additionalProperties: false,
    },
    routes: ["GET /api/consent/:id"],
    async run(args, ctx) {
      const id = idOf(args.proposalId);
      if (!id) return { ok: false, ...refusalWords("agent.proposalidProposalSIdList", "proposalId is a proposal's id, from list_my_consent_asks.") };
      const a = await ctx.dispatch("GET", one(id));
      if (a.status >= 300) return refusal("The proposal could not be read", a);
      return { ok: true, result: a.body };
    },
  },
  {
    name: "answer_consent_ask",
    scope: "consent.answer",
    kind: "write",
    title: "Answer a consent ask, as the person",
    description:
      `Sends the person's own answer to a proposal sent for consent, exactly as their tap on the proposal's page does, recorded as made through their assistant. answer is one of ${CONSENT_ANSWERS.join(", ")}: consent (they can live with it), advise (a yes with advice; comment required), object (comment required: the reason, so the proposer can amend) or call (they want to talk first; the clock pauses until the call is held; comment optional). Never choose the answer for the person: ask them, in their words. Call it first without confirmToken: it sends nothing and answers with exactly what it would send and a confirmToken. Show that to the person, and only after their yes call it again with the same arguments and the confirmToken.`,
    inputSchema: {
      type: "object",
      properties: {
        proposalId: { type: "string", description: "The proposal's id, from list_my_consent_asks." },
        answer: { type: "string", enum: [...CONSENT_ANSWERS] },
        comment: { type: "string", description: `The reason, the advice or a note for a call, in the person's words (up to ${COMMENT_MAX} characters).` },
        confirmToken: { type: "string", description: "From the first call. Leave it out to see what would be sent." },
      },
      required: ["proposalId", "answer"],
      additionalProperties: false,
    },
    routes: ["POST /api/consent/:id/answer"],
    async run(args, ctx) {
      const id = idOf(args.proposalId);
      if (!id) return { ok: false, ...refusalWords("agent.proposalidProposalSIdList", "proposalId is a proposal's id, from list_my_consent_asks.") };
      if (!(CONSENT_ANSWERS as readonly unknown[]).includes(args.answer)) return { ok: false, ...refusalWords("agent.answerOne", "answer is one of {CONSENT_ANSWERS}.", { CONSENT_ANSWERS: CONSENT_ANSWERS.join(", ") }) };
      const answer = args.answer as ConsentAnswer;
      const comment = typeof args.comment === "string" ? args.comment.trim() : "";
      if (comment.length > COMMENT_MAX) return { ok: false, ...refusalWords("agent.keepCommentCharacters", "Keep the comment to {COMMENT_MAX} characters.", { COMMENT_MAX }) };
      if ((answer === "object" || answer === "advise") && !comment) {
        return { ok: false, error: answer === "object" ? "An objection needs the person's reason, so the proposer can amend." : "Advice needs the person's words." };
      }
      const path = `${one(id)}/answer`;
      const body = { answer, comment: answer === "consent" ? "" : comment };
      const echo = { method: "POST", path, body };
      if (args.confirmToken === undefined) {
        const { token, expiresAt } = ctx.mintConfirm("answer_consent_ask", echo);
        return {
          ok: true,
          result: {
            confirmRequired: true,
            echo,
            confirmToken: token,
            expiresAt,
            message: "Nothing was sent. Show the person this answer in full, and only after their yes call answer_consent_ask again with the same arguments and this confirmToken.",
          },
        };
      }
      const check = ctx.verifyConfirm("answer_consent_ask", args.confirmToken, echo);
      if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      // The route checks again that the person was asked, the round is open and the words are allowed.
      const a = await ctx.dispatch("POST", path, body);
      if (a.status >= 300) return refusal("The answer was not taken", a);
      return { ok: true, result: { written: true, echo, answer: a.body } };
    },
  },
];
