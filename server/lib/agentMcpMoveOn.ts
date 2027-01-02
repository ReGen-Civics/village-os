/**
 * MOVING APPLICATIONS ON, AND A CONVERSATION'S NOTES, THROUGH THE PERSON'S OWN AGENT (the lead, 15 Dec 2026: "I want
 * you to be able to move it. Can we update the connector for you to be able to assist in this?", items 116 to 125; the
 * lane's own person, 16 Dec 2026: "YEs to them all you have permission to make a connector for these three"). The
 * rules are shared/moveOnAsk.ts and shared/agentNotes.ts.
 *
 *   my_next_steps                  applicants.read     the open applications the holder does something next on: first
 *                                                      name, roles, step, acts, and which are due now, and nothing else
 *   move_applications_on           applications.move   moves the applications the holder NAMED on to a later step.
 *                                                      By default (A) it files one ask each, and the holder's Yes in
 *                                                      Your work moves it and sends its letter. On the holder's
 *                                                      express permission (B, item 125), quoted in approvedBy and
 *                                                      approvalNote, it shows every move first and makes them on the
 *                                                      second call with the confirmToken
 *   list_application_conversations applicants.read     one application's conversations the holder may read: id, role,
 *                                                      state, dates, how many notes; never a note's words
 *   add_conversation_notes         applications.notes  adds the agent's cleaned notes, or a transcript, to one
 *                                                      conversation, on the holder's quoted permission, after showing
 *                                                      what would be saved
 *
 * Every write on an application stays a person's except these two, and only with the person's confirmation quoted
 * (server/lib/applicantDoorGuard.ts): the routes still decide whether the holder could make each write themselves, and
 * the step, the timeline and the audit keep the quoted words. Every tool stays closed until the Anchor records its
 * approval of AI agents, like the other reads of applicants. The five routes they name are the only ones under the
 * applications door any tool names (the review's refusal test holds that).
 */
import type { RouteAnswer, ToolContext, ToolDef, ToolOutcome } from "./agentMcp";
import { AGENT_CONFIRM_HREF, AGENT_CONFIRM_WORDS } from "../../shared/agentWriteConfirm";
import { MOVE_ON_TARGETS, type MoveOnTarget } from "../../shared/moveOn";
import { MOVE_ON_ASK_WORDS, moveOnAskSays, moveOnAskSummary, moveOnEchoOf, type MoveOnPreview } from "../../shared/moveOnAsk";
import { AGENT_NOTE_KINDS, agentNoteHeader, agentNoteMax, AGENT_NOTES_WORDS, isAgentNoteKind, readAgentNoteBody, type AgentConversationRow, type AgentConversations } from "../../shared/agentNotes";
import { QUOTED_APPROVAL_MAX, quotedApproval } from "./applicantDoorGuard";
import { echoHash } from "./agentTokens";
import { refusalWords } from "./refuse";

const APPS = "/api/governance/applications";
const NEXT_STEPS = `${APPS}/next-steps`;
const moveOnPath = (ref: string) => `${APPS}/${encodeURIComponent(ref)}/move-on`;
const conversationsPath = (ref: string) => `${APPS}/${encodeURIComponent(ref)}/conversations`;
const notesPath = (ref: string, id: number) => `${APPS}/${encodeURIComponent(ref)}/interviews/${id}/notes`;

/** The most applications one call moves: a round of calls, named by the person. */
export const MOVE_ON_REFS_MAX = 10;

/** An outside applicant's reference, exactly: the only kind a move on takes. */
const refOf = (v: unknown): string | null => (typeof v === "string" && /^op-[0-9a-f]{20}$/.test(v.trim()) ? v.trim() : null);

const closed = (): ToolOutcome => ({ ok: false, ...refusalWords("agent.moveOnClosedToAgents", "Applicant data stays closed to agents until the Anchor records its approval of AI agents."), detail: { code: "ai_agents_not_approved" } });

function refusal(what: string, a: RouteAnswer): ToolOutcome {
  const b = (a.body && typeof a.body === "object" ? a.body : {}) as Record<string, unknown>;
  const words = typeof b.message === "string" ? b.message : typeof b.error === "string" ? b.error : `status ${a.status}`;
  return { ok: false, error: `${what}: ${words}`, detail: { status: a.status, code: typeof b.error === "string" ? b.error : null } };
}

/** The person's quoted approval as the arguments carry it: given whole, not given, or given in part (refused). */
function approvalOf(args: Record<string, unknown>): { approvedBy: string; approvalNote: string } | null | "partial" {
  const given = args.approvedBy !== undefined || args.approvalNote !== undefined;
  if (!given) return null;
  return quotedApproval(args) ?? "partial";
}

const approvalRefused = (): ToolOutcome => ({
  ok: false,
  ...refusalWords("agent.quotedApprovalNeeded", "This needs the person's own confirmation from this chat: approvedBy, who gave it (up to 200 characters), and approvalNote, their words quoted exactly (up to 1200). Without both, nothing is done."),
  detail: { code: "approval_needed", max: QUOTED_APPROVAL_MAX },
});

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
    waiting: Array.isArray(o.waiting) ? o.waiting.map(String) : [],
  };
}

/** One conversation, as the agent reads it: never a note's words, an answer or a score, whatever else the route carries. */
function conversationOut(c: AgentConversationRow): AgentConversationRow {
  const iso = (v: unknown) => (typeof v === "string" ? v : null);
  return { id: Number(c.id), position: Number(c.position), role: typeof c.role === "string" ? c.role : null, final: c.final === true, state: String(c.state ?? ""), bookedAt: iso(c.bookedAt), heldAt: iso(c.heldAt), notes: Number(c.notes) || 0, mayAddNotes: c.mayAddNotes === true };
}

/** What moving one application would do, read as the holder; or why it cannot be moved, naming which one. */
async function previewOne(ctx: ToolContext, ref: string, to: MoveOnTarget): Promise<{ ok: true; preview: MoveOnPreview } | { ok: false; outcome: ToolOutcome }> {
  const a = await ctx.dispatch("GET", `${moveOnPath(ref)}?to=${to}`);
  if (a.status === 404) return { ok: false, outcome: { ok: false, ...refusalWords("agent.moveOnNoSuchApplication", "No open application by that reference is yours to move. Check the reference in my_next_steps."), detail: { code: "not_found", ref } } };
  if (a.status === 403) return { ok: false, outcome: { ok: false, ...refusalWords("agent.moveOnNotTheirs", "Only a person who could press this move themselves can ask for it, and the person who holds this agent cannot move this one."), detail: { code: "not_allowed", ref } } };
  if (a.status !== 200) return { ok: false, outcome: refusal(`${ref} cannot be moved on`, a) };
  const preview = (a.body as { preview?: MoveOnPreview } | null)?.preview;
  if (!preview || preview.ref !== ref || preview.to !== to) return { ok: false, outcome: { ok: false, ...refusalWords("agent.moveOnUnread", "The move could not be read. Nothing was asked or moved."), detail: { ref } } };
  return { ok: true, preview };
}

export const MOVE_ON_TOOLS: readonly ToolDef[] = [
  {
    name: "my_next_steps",
    scope: "applicants.read",
    kind: "read",
    title: "My next steps on open applications",
    description:
      "The open applications this person does something next on, in the order of the process: each one's reference, the applicant's first name, the roles applied for, the step it is at, waiting (what is due from this person now, such as review, write_times, score, decide; empty when somebody else moves first, so never call that one theirs) and acts (what they do next, some of it only once somebody else has moved). No contact details, no answers, no notes, no scores. It touches applicant data, so it stays closed until the Anchor records its approval of AI agents. Read only. To move one on, the person names it and you call move_applications_on.",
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
    name: "move_applications_on",
    scope: "applications.move",
    kind: "write",
    title: "Move applications on",
    description:
      `Moves the applications the person NAMED on to a later step: to is references (References and proposal) or final_interview (Final conversation). Pass refs, the references from my_next_steps of exactly the applications the person named (up to ${MOVE_ON_REFS_MAX}); never choose them yourself. It first checks the person could press each move themselves, and reads what each would do: which conversations are marked done offline (no scorecard, notes kept), whether the shortlist is answered yes, and which letter goes to whom with which booking link. If any one cannot be moved, nothing is done and the answer says which and why. ` +
      `BY DEFAULT (no approvedBy or approvalNote) it moves nothing: it files one ask per application in Your work, and only the person's Yes there moves it and sends its letter. ` +
      `ON THE PERSON'S EXPRESS PERMISSION in this chat to move them directly, pass approvedBy (who gave it) and approvalNote (their words, quoted exactly). Then call it first without confirmToken: nothing moves, and the answer shows each move and its letter, which cannot be taken back once it goes, with a confirmToken. Show that to the person, and after their yes call again with the same arguments and the confirmToken: each application is moved and its letter goes, and the step, its timeline and the village's audit keep the quoted words. ${MOVE_ON_ASK_WORDS.closed}`,
    inputSchema: {
      type: "object",
      properties: {
        refs: { type: "array", items: { type: "string" }, minItems: 1, maxItems: MOVE_ON_REFS_MAX, description: "The references, from my_next_steps, of the applications the person named." },
        to: { type: "string", enum: [...MOVE_ON_TARGETS], description: "references (References and proposal) or final_interview (Final conversation)." },
        approvedBy: { type: "string", description: "Only on the person's express permission to move them directly: who gave it." },
        approvalNote: { type: "string", description: "With approvedBy: the person's permission, quoted exactly from this chat." },
        confirmToken: { type: "string", description: "With approvedBy and approvalNote: from the first call. Leave it out to see what would happen." },
      },
      required: ["refs", "to"],
      additionalProperties: false,
    },
    routes: [`GET ${APPS}/:ref/move-on`, `POST ${APPS}/:ref/move-on`],
    async run(args, ctx) {
      if (!ctx.applicantDataOpen || !(await ctx.applicantDataOpen())) return closed();
      const raw = Array.isArray(args.refs) ? args.refs : [];
      const refs = raw.map(refOf);
      if (!raw.length || raw.length > MOVE_ON_REFS_MAX || refs.some((r) => r === null) || new Set(refs).size !== refs.length)
        return { ok: false, ...refusalWords("agent.moveOnRefsNeeded", "refs lists the references of the applications the person named, each once, as My next steps gives them (op- and twenty characters), up to ten. Move only the applications the person named."), detail: { code: "refs" } };
      if (!(MOVE_ON_TARGETS as readonly unknown[]).includes(args.to)) return { ok: false, ...refusalWords("agent.moveOnToNeeded", "to is references (References and proposal) or final_interview (Final conversation)."), detail: { code: "to" } };
      const to = args.to as MoveOnTarget;
      const approval = approvalOf(args);
      if (approval === "partial") return approvalRefused();
      if (!approval && args.confirmToken !== undefined) return approvalRefused();
      if (!approval && !ctx.personYes) return { ok: false, ...refusalWords("agent.serverCannotAskPersonsYes", AGENT_CONFIRM_WORDS.notWired), detail: { code: "person_yes_not_wired" } };

      // Every move's own checks, as the holder, before anything is asked or moved.
      const previews: MoveOnPreview[] = [];
      for (const ref of refs as string[]) {
        const p = await previewOne(ctx, ref, to);
        if (!p.ok) return p.outcome;
        previews.push(p.preview);
      }
      const moves = previews.map((p) => ({ ref: p.ref, first: p.first, summary: moveOnAskSummary(p), says: moveOnAskSays(p) }));

      // A. The person's Yes in the app moves each one.
      if (!approval) {
        const asked = [];
        for (let n = 0; n < previews.length; n++) {
          const p = previews[n]!;
          const m = moves[n]!;
          const a = await ctx.personYes!.ask({
            tool: "move_applications_on",
            kind: "move_on",
            method: "POST",
            path: moveOnPath(p.ref),
            echoHash: echoHash(moveOnEchoOf(p)),
            summary: m.summary,
            platformSays: m.says,
            detail: { move: { ref: p.ref, first: p.first, from: p.from, to, says: m.says } },
            agentSays: null,
          });
          asked.push({ ...m, personYes: { id: a.id, status: a.status, where: AGENT_CONFIRM_HREF, expiresAt: a.expiresAt } });
        }
        return { ok: true, result: { asked: true, moved: false, moves: asked, message: MOVE_ON_ASK_WORDS.asked(AGENT_CONFIRM_HREF) } };
      }

      // B. On the person's express permission: shown first, made on the second call with the token.
      const echo = { tool: "move_applications_on", to, moves: previews.map(moveOnEchoOf), approvedBy: approval.approvedBy, approvalNote: approval.approvalNote };
      if (args.confirmToken === undefined) {
        const { token, expiresAt } = ctx.mintConfirm("move_applications_on", echo);
        return {
          ok: true,
          result: {
            confirmRequired: true,
            moved: false,
            moves,
            approvedBy: approval.approvedBy,
            approvalNote: approval.approvalNote,
            confirmToken: token,
            expiresAt,
            message: "Nothing was moved and no letter went. Show the person each move and its letter: a letter cannot be taken back once it goes. After their yes, call move_applications_on again with the same arguments and this confirmToken.",
          },
        };
      }
      const check = ctx.verifyConfirm("move_applications_on", args.confirmToken, echo);
      if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      const done = [];
      for (let n = 0; n < previews.length; n++) {
        const p = previews[n]!;
        const a = await ctx.dispatch("POST", moveOnPath(p.ref), { to, approvedBy: approval.approvedBy, approvalNote: approval.approvalNote, shown: echoHash(moveOnEchoOf(p)) });
        const b = (a.body && typeof a.body === "object" ? a.body : {}) as Record<string, unknown>;
        done.push({ ref: p.ref, first: p.first, moved: a.status === 200, ...(a.status === 200 ? { says: moves[n]!.says } : { refused: typeof b.message === "string" ? b.message : typeof b.error === "string" ? b.error : `status ${a.status}` }) });
      }
      const moved = done.filter((d) => d.moved).length;
      return { ok: moved > 0, ...(moved > 0 ? { result: { moved, of: done.length, moves: done } } : { error: "Nothing was moved.", detail: { moves: done } }) } as ToolOutcome;
    },
  },
  {
    name: "list_application_conversations",
    scope: "applicants.read",
    kind: "read",
    title: "An application's conversations",
    description:
      "One application's conversations that the person may read: each one's id (the conversationId for add_conversation_notes), its place in order, the role that holds it, whether it is the final one, its state, when it was booked and held, how many notes it holds, and whether notes can be added now. The applicant's first name only. Never a note's words, an answer, a score or an address. It touches applicant data, so it stays closed until the Anchor records its approval of AI agents. Read only.",
    inputSchema: {
      type: "object",
      properties: { ref: { type: "string", description: "The application's reference, from my_next_steps." } },
      required: ["ref"],
      additionalProperties: false,
    },
    routes: [`GET ${APPS}/:ref/conversations`],
    async run(args, ctx) {
      if (!ctx.applicantDataOpen || !(await ctx.applicantDataOpen())) return closed();
      const ref = refOf(args.ref);
      if (!ref) return { ok: false, ...refusalWords("agent.conversationsRefNeeded", "ref is one application's reference, as My next steps gives it (op- and twenty characters)."), detail: { code: "ref" } };
      const a = await ctx.dispatch("GET", conversationsPath(ref));
      if (a.status === 404) return { ok: false, ...refusalWords("agent.conversationsNotYours", "No conversation of that application is one the person who holds this agent may read."), detail: { code: "not_found" } };
      if (a.status !== 200) return refusal("The conversations could not be read", a);
      const v = a.body as AgentConversations | null;
      return { ok: true, result: { ref, first: typeof v?.first === "string" ? v.first : null, conversations: (Array.isArray(v?.conversations) ? v!.conversations : []).map(conversationOut) } };
    },
  },
  {
    name: "add_conversation_notes",
    scope: "applications.notes",
    kind: "write",
    title: "Add notes to a conversation",
    description:
      `Adds one item to one conversation of an application, on the person's permission quoted from this chat. kind notes: your cleaned notes of the conversation (up to ${agentNoteMax("notes").toLocaleString("en")} characters), kept as a written note marked as drafted by the person's agent for them to check; your read of the person's fit for the role may be in them, marked as yours, and the people who hold the conversation make every judgement. kind transcript: the conversation's whole text (up to ${agentNoteMax("transcript").toLocaleString("en")} characters, a long hour with room to spare), kept privately beside the notes. Only the people who hold this conversation, the final call and the placers read either; the applicant never does. Find conversationId with list_application_conversations. approvedBy and approvalNote are required: who gave the permission and their words, quoted exactly. Call it first without confirmToken: nothing is saved, and the answer shows where it goes and how it opens, with a confirmToken. Show that to the person, and after their yes call again with the same arguments and the confirmToken. ${MOVE_ON_ASK_WORDS.closed}`,
    inputSchema: {
      type: "object",
      properties: {
        ref: { type: "string", description: "The application's reference." },
        conversationId: { type: "integer", description: "The conversation's id, from list_application_conversations." },
        kind: { type: "string", enum: [...AGENT_NOTE_KINDS], description: "notes (your cleaned notes) or transcript (the whole text)." },
        body: { type: "string", description: "The notes or the transcript." },
        approvedBy: { type: "string", description: "Who gave the permission." },
        approvalNote: { type: "string", description: "Their permission, quoted exactly from this chat." },
        confirmToken: { type: "string", description: "From the first call. Leave it out to see what would be saved." },
      },
      required: ["ref", "conversationId", "kind", "body", "approvedBy", "approvalNote"],
      additionalProperties: false,
    },
    routes: [`GET ${APPS}/:ref/conversations`, `POST ${APPS}/:ref/interviews/:id/notes`],
    async run(args, ctx) {
      if (!ctx.applicantDataOpen || !(await ctx.applicantDataOpen())) return closed();
      const ref = refOf(args.ref);
      if (!ref) return { ok: false, ...refusalWords("agent.conversationsRefNeeded", "ref is one application's reference, as My next steps gives it (op- and twenty characters)."), detail: { code: "ref" } };
      const id = typeof args.conversationId === "number" && Number.isInteger(args.conversationId) && args.conversationId > 0 ? args.conversationId : null;
      if (!id) return { ok: false, ...refusalWords("agent.conversationIdNeeded", "conversationId is one conversation's id, from list_application_conversations."), detail: { code: "conversation" } };
      if (!isAgentNoteKind(args.kind)) return { ok: false, ...refusalWords("agent.agentNoteKind", "kind is notes (the agent's cleaned notes, kept as a written note for the person to check) or transcript (the whole text, kept privately beside the notes)."), detail: { code: "kind" } };
      const kind = args.kind;
      const approval = approvalOf(args);
      if (!approval || approval === "partial") return approvalRefused();
      const body = readAgentNoteBody(kind, args.body);
      if (!body.ok) return { ok: false, error: body.error === "empty" ? AGENT_NOTES_WORDS.empty : AGENT_NOTES_WORDS.tooLong(kind), detail: { code: body.error } };

      // The conversation, as the holder may read it.
      const a = await ctx.dispatch("GET", conversationsPath(ref));
      if (a.status === 404) return { ok: false, ...refusalWords("agent.conversationsNotYours", "No conversation of that application is one the person who holds this agent may read."), detail: { code: "not_found" } };
      if (a.status !== 200) return refusal("The conversations could not be read", a);
      const v = a.body as AgentConversations | null;
      const c = (v?.conversations ?? []).find((x) => x.id === id);
      if (!c) return { ok: false, ...refusalWords("agent.conversationNotYours", "That conversation is not one of this application's that the person who holds this agent may read."), detail: { code: "conversation" } };
      if (!c.mayAddNotes) return { ok: false, ...refusalWords("agent.conversationClosedToNotes", "Notes cannot be added to that conversation now: it has not opened yet, or the application is decided."), detail: { code: "closed" } };

      const echo = { tool: "add_conversation_notes", ref, conversationId: id, kind, body: echoHash({ body: body.body }), approvedBy: approval.approvedBy, approvalNote: approval.approvalNote };
      if (args.confirmToken === undefined) {
        const { token, expiresAt } = ctx.mintConfirm("add_conversation_notes", echo);
        return {
          ok: true,
          result: {
            confirmRequired: true,
            saved: false,
            first: v?.first ?? null,
            conversation: { id, position: c.position, role: c.role },
            kind,
            characters: body.body.length,
            opensWith: agentNoteHeader(kind, approval.approvedBy, approval.approvalNote),
            begins: body.body.slice(0, 300),
            confirmToken: token,
            expiresAt,
            message: "Nothing was saved. Show the person where it goes and how it opens, and after their yes call add_conversation_notes again with the same arguments and this confirmToken.",
          },
        };
      }
      const check = ctx.verifyConfirm("add_conversation_notes", args.confirmToken, echo);
      if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      const w = await ctx.dispatch("POST", notesPath(ref, id), { kind, body: body.body, approvedBy: approval.approvedBy, approvalNote: approval.approvalNote });
      if (w.status !== 200) return refusal("Nothing was saved", w);
      return { ok: true, result: { saved: true, id: (w.body as { id?: number } | null)?.id ?? null, conversation: { position: c.position, role: c.role }, kind } };
    },
  },
];
