/**
 * ONE YES FOR A BATCH (the lead, 8 Dec 2026: "Go with your suggestions", Option A; shared/agentWriteConfirm.ts).
 *
 * Publishing five role cards took about ten Yes presses in the app, one per admin write. `admin_batch` gathers up to
 * `BATCH_MAX` admin writes under ONE card in Your work, and adds no power of its own: every write is still exactly
 * what `admin_request` would do, through `admin_request` itself, so the floor, the lead-approved rules, full access,
 * the seat checks and the records all stay one implementation.
 *
 *   FIRST CALL   every write is planned through admin_request's own first call, with a stand-in that asks nobody.
 *                Only writes that wait for a press of their own may be gathered, so each record names the card.
 *                One refusal refuses the batch whole and nothing is asked. A power-group write or an email send is
 *                refused here: it goes alone, so the person reads it on its own card. Otherwise ONE card is asked
 *                for, listing every write in full (summary, the platform's line, the exact body, the approval the
 *                agent quotes), and the batch's confirmToken is bound to it.
 *   THE PRESS    the holder presses Yes or No in the app, as for any card. Never through the connector.
 *   SECOND CALL  every write is planned again from fresh state, so the echo the person said Yes to must still be
 *                what would be written; anything that moved, or would now be refused, stops the batch before any
 *                write. The card is spent once, then each write is made in order through admin_request's second
 *                call, which checks it again and records it with this card's id, who pressed it and when. The first
 *                refusal stops the rest, and the answer says exactly which writes were made.
 *
 * Each route commits on its own, so a refusal at write three leaves writes one and two made. That is said, not
 * hidden: the answer lists them. Org structure is the case that is truly all or none: put the roles in ONE draft
 * (POST /api/admin/org/drafts with changes) and publish it; a draft publishes whole.
 */
import { detailTooLong, AGENT_CONFIRM_HREF, AGENT_CONFIRM_WORDS, BATCH_MAX, BATCH_MIN, type ConfirmWrite } from "../../shared/agentWriteConfirm";
import { readLeadApproval, withoutApproval } from "../../shared/agentAdmin";
import { besideDeskProblem, fullAccessDesk } from "../../shared/agentFullAccess";
import type { PersonYes, ToolContext, ToolDef } from "./agentMcp";
import { boundEcho, personYesFor } from "./agentPersonYes";
import { echoHash } from "./agentTokens";

const TOOL = "admin_batch";

interface Planned {
  write: { summary: string; method: string; path: string; body: Record<string, unknown> | undefined };
  echo: Record<string, unknown>;
  shown: ConfirmWrite;
  /** Whether admin_request asks a person's press for this write on its own; its token is bound to the yes only then. */
  press: boolean;
}

/** The writes as sent, or why the call cannot be read. Nothing here decides what is allowed: admin_request does. */
export function readWrites(v: unknown): { ok: true; writes: Planned["write"][] } | { ok: false; error: string } {
  if (!Array.isArray(v) || v.length < BATCH_MIN || v.length > BATCH_MAX) return { ok: false, error: AGENT_CONFIRM_WORDS.batchSize };
  const writes: Planned["write"][] = [];
  for (let i = 0; i < v.length; i++) {
    const w = v[i] as Record<string, unknown> | null;
    const method = typeof w?.method === "string" ? w.method.toUpperCase() : "";
    const path = typeof w?.path === "string" ? w.path : "";
    if (!w || typeof w !== "object" || !path || !["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      return { ok: false, error: `Write ${i + 1} needs method (POST, PUT, PATCH or DELETE), path, summary and body. Reads go through admin_request.` };
    }
    const body = w.body && typeof w.body === "object" && !Array.isArray(w.body) ? (w.body as Record<string, unknown>) : undefined;
    writes.push({ summary: typeof w.summary === "string" ? w.summary : "", method, path, body });
  }
  return { ok: true, writes };
}

/** admin_request's own arguments for one write. */
const argsOf = (w: Planned["write"], confirmToken?: string): Record<string, unknown> => ({
  summary: w.summary, method: w.method, path: w.path, ...(w.body ? { body: w.body } : {}), ...(confirmToken ? { confirmToken } : {}),
});

/**
 * Every write through admin_request's first call, asking nobody and recording nothing: the batch records itself.
 * Answers each write's echo and what the card shows, or the first refusal with its place.
 */
async function planAll(adminRequest: ToolDef, writes: Planned["write"][], ctx: ToolContext): Promise<{ ok: true; planned: Planned[] } | { ok: false; index: number; error: string; detail?: unknown }> {
  const planned: Planned[] = [];
  for (let i = 0; i < writes.length; i++) {
    const w = writes[i]!;
    let press = false;
    const quiet: ToolContext = {
      ...ctx,
      recordAction: async () => undefined,
      personYes: ctx.personYes
        ? { ...ctx.personYes, ask: async () => { press = true; return { id: "planned", status: "waiting", expiresAt: new Date().toISOString() }; } }
        : undefined,
    };
    const out = await adminRequest.run(argsOf(w), quiet);
    if (!out.ok) return { ok: false, index: i, error: out.error, detail: out.detail };
    const r = (out.result ?? {}) as Record<string, unknown>;
    if (r.confirmRequired !== true || !r.echo || typeof r.echo !== "object") return { ok: false, index: i, error: "This write would not wait for a yes, so it cannot be gathered. Send it through admin_request." };
    if (r.power || r.recipients) return { ok: false, index: i, error: AGENT_CONFIRM_WORDS.batchAlone };
    // A write that needs no press of its own carries no record of the press (the review of 9 Dec 2026): batching it
    // would leave its audit line without the card. It goes through admin_request, where its token alone is its yes.
    if (!press) return { ok: false, index: i, error: AGENT_CONFIRM_WORDS.batchNoPress };
    const approval = readLeadApproval(w.body);
    planned.push({
      write: w,
      echo: r.echo as Record<string, unknown>,
      shown: {
        method: w.method,
        path: w.path,
        summary: typeof r.summary === "string" ? r.summary : w.summary,
        platformSays: typeof r.platformSays === "string" ? r.platformSays : null,
        body: w.body ? withoutApproval(w.body) : null,
        agentSays: approval.ok ? { by: approval.approvedBy, note: approval.approvalNote } : null,
      },
      press,
    });
  }
  return { ok: true, planned };
}

const plain = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 400) : "");

/** Built with a lookup of admin_request, so this file never imports agentMcp.ts at run time. */
export function adminBatchTool(adminRequest: () => ToolDef): ToolDef {
  return {
    name: TOOL,
    scope: "admin",
    kind: "write",
    title: "Make several admin writes with one yes",
    description:
      `Gathers ${BATCH_MIN} to ${BATCH_MAX} admin writes under ONE yes the person presses in the app, at ${AGENT_CONFIRM_HREF}. Each write is exactly what admin_request would send: {summary, method, path, body}, with approvedBy and approvalNote in the body where admin_request asks for them, and the same rules, refusals and records. Send summary for the whole batch: one plain sentence naming what it does. The first call checks every write and refuses the batch whole when any one would be refused, so nothing is asked; otherwise it asks for one yes, shows the person every write in full, and answers a confirmToken. When the person has pressed Yes, call again with the same arguments and the token: every write is checked again, then made in order, and the first refusal stops the rest, with the answer naming which writes were made. Only writes that wait for the person's press (full access, or an approved write) may be gathered; any other goes through admin_request. A power-group change or an email send goes alone, through admin_request. For roles and circles, prefer one org draft with all its changes (POST /api/admin/org/drafts with changes), which publishes whole.`,
    inputSchema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "One plain sentence for the whole batch, such as: Add five role cards to the Land circle's draft." },
        writes: {
          type: "array",
          minItems: BATCH_MIN,
          maxItems: BATCH_MAX,
          items: {
            type: "object",
            properties: {
              summary: { type: "string", description: "This write in one plain sentence, naming people and roles by name." },
              method: { type: "string", enum: ["POST", "PUT", "PATCH", "DELETE"] },
              path: { type: "string" },
              body: { type: "object" },
            },
            required: ["summary", "method", "path"],
            additionalProperties: false,
          },
        },
        confirmToken: { type: "string", description: "From the first call. Leave it out to see what would be written and ask for the yes." },
      },
      required: ["summary", "writes"],
      additionalProperties: false,
    },
    routes: [],
    destructive: true,
    async run(args, ctx) {
      if (!ctx.adminPaths || !ctx.recordAction) return { ok: false, error: "The admin tool is not open on this server." };
      if (!ctx.personYes) return { ok: false, error: AGENT_CONFIRM_WORDS.notWired, detail: { code: "person_yes_not_wired" } };
      const summary = plain(args.summary);
      if (summary.length < 8) return { ok: false, error: "Say what the whole batch does in one plain sentence, in summary. The person reads it first.", detail: { code: "summary_required" } };
      const read = readWrites(args.writes);
      if (!read.ok) return { ok: false, error: read.error, detail: { code: "batch_unreadable" } };
      const req = adminRequest();
      const plan = await planAll(req, read.writes, ctx);
      const batchHash = (echo: unknown) => echoHash(echo);
      const recordBatch = (state: "done" | "refused" | "asked", hash: string) =>
        ctx.recordAction!({ scope: "admin", tool: TOOL, method: null, path: null, echoHash: hash, state });
      // The camp's set-up is recorded without its quote, since a quote may name a guest, so nothing unrelated is gathered with it.
      const mixed = plan.ok ? besideDeskProblem(read.writes) : -1;
      if (mixed >= 0) {
        await recordBatch("refused", batchHash({ summary, refusedAt: mixed }));
        return { ok: false, error: AGENT_CONFIRM_WORDS.batchCampAlone, detail: { code: "batch_refused", index: mixed } };
      }
      if (!plan.ok) {
        await recordBatch("refused", batchHash({ summary, refusedAt: plan.index }));
        return { ok: false, error: `Write ${plan.index + 1} of ${read.writes.length} would be refused, so nothing was asked or written: ${plan.error}`, detail: { code: "batch_refused", index: plan.index, why: plan.detail ?? null } };
      }
      const echo = { summary, writes: plan.planned.map((p) => p.echo) };
      const hash = batchHash(echo);
      const withDesk = plan.planned.some((p) => fullAccessDesk(p.write.method, p.write.path));

      if (args.confirmToken === undefined) {
        if (detailTooLong({ writes: plan.planned.map((p) => p.shown) })) {
          await recordBatch("refused", hash);
          return { ok: false, error: AGENT_CONFIRM_WORDS.tooLong, detail: { code: "too_long" } };
        }
        const asked = await ctx.personYes.ask({
          // A card that holds a guest list says so in its path, which is how its row lets go of it (server/repos/agentWriteConfirmations.ts).
          tool: TOOL, kind: "batch", method: null, path: withDesk ? "/api/camp/desk" : null, echoHash: hash, summary,
          platformSays: `${plan.planned.length} changes, made in this order with one yes. The first one refused stops the rest`,
          detail: { writes: plan.planned.map((p) => p.shown) },
          agentSays: null,
        });
        const { token, expiresAt } = ctx.mintConfirm(TOOL, boundEcho(echo, asked.id));
        await recordBatch("asked", hash);
        return {
          ok: true,
          result: {
            confirmRequired: true,
            summary,
            writes: plan.planned.map((p) => p.shown),
            echo,
            confirmToken: token,
            expiresAt,
            personYes: { id: asked.id, status: asked.status, where: AGENT_CONFIRM_HREF, expiresAt: asked.expiresAt },
            message: `${summary} ${asked.status === "confirmed" ? AGENT_CONFIRM_WORDS.pressed : AGENT_CONFIRM_WORDS.waiting(AGENT_CONFIRM_HREF)}`,
          },
        };
      }

      const found = await personYesFor(ctx, TOOL, echo);
      if (!found.ok) {
        await recordBatch("refused", hash);
        return { ok: false, error: found.error, detail: { code: found.code } };
      }
      const yes: PersonYes = found.yes;
      const check = ctx.verifyConfirm(TOOL, args.confirmToken, boundEcho(echo, yes.id));
      if (!check.ok) {
        await recordBatch("refused", hash);
        return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      }
      // The card is spent once, before the first write: a second call finds it gone.
      if (!(await ctx.personYes.spend(yes.id))) {
        await recordBatch("refused", hash);
        return { ok: false, error: AGENT_CONFIRM_WORDS.gone, detail: { code: "person_yes_spent" } };
      }
      // Each write's own second call reads THIS card as its yes, already spent by the batch, so admin_request's
      // records carry the card's id, who pressed it and when.
      const asWrites: ToolContext = {
        ...ctx,
        personYes: { ask: ctx.personYes.ask, find: async () => yes, spend: async () => true },
        ...(withDesk ? { besideDesk: true as const } : {}),
      };
      const made: Array<{ index: number; summary: string; answer: unknown }> = [];
      for (let i = 0; i < plan.planned.length; i++) {
        const p = plan.planned[i]!;
        const { token } = ctx.mintConfirm("admin_request", boundEcho(p.echo, p.press ? yes.id : null));
        const out = await req.run(argsOf(p.write, token), asWrites);
        if (!out.ok) {
          await recordBatch("refused", hash);
          return {
            ok: false,
            error: `Write ${i + 1} of ${plan.planned.length} was refused, so the writes after it were not made: ${out.error}. ${made.length ? `Made before it: ${made.map((m) => `${m.index + 1} (${m.summary})`).join("; ")}.` : "Nothing was made before it."}`,
            detail: { code: "batch_stopped", stoppedAt: i, made, why: out.detail ?? null },
          };
        }
        made.push({ index: i, summary: p.shown.summary, answer: (out.result as Record<string, unknown> | undefined)?.answer ?? null });
      }
      await recordBatch("done", hash);
      return { ok: true, result: { written: true, confirmation: yes.id, made } };
    },
  };
}
