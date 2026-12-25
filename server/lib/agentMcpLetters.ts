/**
 * LETTERS TO APPLICANTS, THROUGH THE PERSON'S OWN AGENT (the lead, 24 Dec 2026: "Create a better system so you can do
 * this easier for me going forward"; 15 Dec 2026, item 116: "me telling you here is my permission"). The rules and the
 * words are shared/agentLetters.ts; the route that reads, sends and records is server/routes/agentApplicantLetters.ts.
 *
 *   send_applicant_letters   applications.letters   up to 100 rows the person NAMED, each a reply or a close
 *
 * TWO CALLS, ONE YES. The first reads every row as the holder and changes nothing: the name, the whole letter, what
 * would happen, and what the person should know. The token it answers binds every row as read, the letters word for word
 * and the quoted approval, so any changed row is refused whole. The second reads every row again, checks the token, and
 * goes through the rows in order. A row that cannot go is shown with its reason and left alone.
 *
 * NEVER TWICE, AND ONE YES CAN BE FINISHED. The letter's own key is the post office's, and its record says what went, so
 * a retry, a lost answer or a new token finds the first one. That is why this token, alone among the connector's, may
 * come back within its ten minutes (`again`): it can only go on with the same rows, and leaves alone every row whose
 * letter the record holds. Each tool call is one write against the token's hourly limit, however many rows it has.
 *
 * NO APPLICANT'S ADDRESS. The route answers none; `mailbox`, the fingerprint two rows are compared by, stays in this file.
 */
import type { RouteAnswer, ToolContext, ToolDef, ToolOutcome } from "./agentMcp";
import { AGENT_LETTER_ACTS, AGENT_LETTER_BLOCK_WORDS, AGENT_LETTER_FLAG_WORDS, AGENT_LETTER_ROWS_MAX, AGENT_LETTER_WORDS, agentLetterEchoOf, agentLetterLanguageWords, agentLetterMailWords, readLetterRow, type AgentLetterFlag, type AgentLetterOutcome, type AgentLetterRow, type AgentLetterView } from "../../shared/agentLetters";
import { addressOfSender } from "../../shared/comms/address";
import { agentLetterNonce } from "./agentLetterNonce";
import { QUOTED_APPROVAL_MAX, quotedApproval } from "./applicantDoorGuard";
import { echoHash } from "./agentTokens";
import { refusalWords } from "./refuse";

const TOOL = "send_applicant_letters";
const DOOR = "/api/governance/applications/:ref/agent-letter";
const doorOf = (ref: string) => DOOR.replace(":ref", encodeURIComponent(ref));

/** Rows read at once. A read sends nothing, so a few together only shorten the wait. */
const READS_AT_ONCE = 5;
/** No new row is started this long after the call began: many clients stop waiting for a tool at sixty seconds. */
export const LETTERS_BUDGET_MS = 50_000;

type Read = { row: AgentLetterRow; view: AgentLetterView | null; refused: string | null };

const say = (a: RouteAnswer): string => {
  const b = (a.body && typeof a.body === "object" ? a.body : {}) as Record<string, unknown>;
  return typeof b.message === "string" ? b.message : typeof b.error === "string" ? b.error : `status ${a.status}`;
};
const codeOf = (a: RouteAnswer): unknown => (a.body as { error?: unknown } | null)?.error;

/** One row as the holder may do it. A refusal is that row's; the village's own switch is everybody's. */
async function readOne(ctx: ToolContext, row: AgentLetterRow): Promise<Read | "off"> {
  const q = new URLSearchParams({ act: row.act, letter: agentLetterNonce(row.subject, row.body) });
  const a = await ctx.dispatch("GET", `${doorOf(row.ref)}?${q}`);
  if (a.status === 403 && codeOf(a) === "letters_off") return "off";
  const view = a.status === 200 ? ((a.body as { view?: AgentLetterView } | null)?.view ?? null) : null;
  if (view && view.ref === row.ref && view.act === row.act) return { row, view, refused: null };
  return { row, view: null, refused: a.status === 200 ? "This row could not be read." : say(a) };
}

async function readAll(ctx: ToolContext, rows: readonly AgentLetterRow[]): Promise<Read[] | "off"> {
  const out: Read[] = [];
  for (let i = 0; i < rows.length; i += READS_AT_ONCE) {
    const some = await Promise.all(rows.slice(i, i + READS_AT_ONCE).map((r) => readOne(ctx, r)));
    for (const r of some) {
      if (r === "off") return "off";
      out.push(r);
    }
  }
  return out;
}

/** The person's own rows, as the agent shows them. Every field is named here: nothing else the route says passes. */
function shownRow(r: Read, n: number, twice: ReadonlySet<string>): Record<string, unknown> {
  const { row, view } = r;
  const flags: AgentLetterFlag[] = view && !view.blocked ? [...(view.first ? [] : (["no_first_name"] as const)), ...(view.language === "es" ? (["writes_in_spanish"] as const) : []), ...(view.mailbox && twice.has(view.mailbox) ? (["same_mailbox"] as const) : []), ...view.flags] : [];
  const why = r.refused ?? (view?.blocked ? AGENT_LETTER_BLOCK_WORDS[view.blocked] : null);
  return {
    row: n + 1,
    ref: row.ref,
    first: view?.first ?? null,
    act: row.act,
    ...(view ? { language: agentLetterLanguageWords(view.language) } : {}),
    subject: row.subject,
    body: row.body,
    goes: why === null,
    ...(why === null ? {} : { why }),
    ...(flags.length ? { flags: flags.map((f) => AGENT_LETTER_FLAG_WORDS[f]) } : {}),
  };
}

/** The mailboxes more than one row writes to. */
function sharedMailboxes(reads: readonly Read[]): Set<string> {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const { view } of reads) {
    if (!view?.mailbox || view.blocked) continue;
    if (seen.has(view.mailbox)) twice.add(view.mailbox);
    seen.add(view.mailbox);
  }
  return twice;
}

const OUTCOMES: ReadonlySet<string> = new Set<AgentLetterOutcome>(["sent", "closed_and_sent", "closed_not_sent", "failed"]);
const DONE: ReadonlySet<AgentLetterOutcome> = new Set<AgentLetterOutcome>(["sent", "closed_and_sent", "closed_not_sent"]);

async function actOne(ctx: ToolContext, r: Read, approval: { approvedBy: string; approvalNote: string }): Promise<{ outcome: AgentLetterOutcome; says: string }> {
  const { row, view } = r;
  try {
    const a = await ctx.dispatch("POST", doorOf(row.ref), {
      act: row.act,
      subject: row.subject,
      body: row.body,
      ...approval,
      shown: echoHash(agentLetterEchoOf(view!, row)),
    });
    const did = (a.body as { outcome?: unknown } | null)?.outcome;
    if (a.status === 200 && typeof did === "string" && OUTCOMES.has(did)) return { outcome: did as AgentLetterOutcome, says: say(a) };
    // A fault may have come after the letter left. Only a refusal says that nothing was done.
    return a.status >= 400 && a.status < 500 ? { outcome: "failed", says: say(a) } : { outcome: "unknown", says: AGENT_LETTER_WORDS.unknown };
  } catch {
    // The route did not answer: the letter may have gone. Its key keeps a second try from sending it again.
    return { outcome: "unknown", says: AGENT_LETTER_WORDS.unknown };
  }
}

export const LETTER_TOOLS: readonly ToolDef[] = [
  {
    name: TOOL,
    scope: "applications.letters",
    kind: "write",
    destructive: true,
    title: "Send letters to applicants",
    description:
      `Sends the letters the person asked for, to the applicants the person NAMED, from the village's own post office. The person names who and what: never choose the applicants yourself, and never choose who gets a no. A LETTER CANNOT BE TAKEN BACK once it goes. ` +
      `rows holds up to ${AGENT_LETTER_ROWS_MAX}, one per application. act is reply (sends the letter and marks the application replied) or close (sends this letter in place of the standard no and closes the application as declined). Each letter goes word for word as given, with no greeting or signature added, so write each name in full: a letter still holding a slot such as {first name} or [name] is refused. ` +
      `approvedBy and approvalNote are required: who said yes, and their words quoted exactly from this chat. Call it first without confirmToken: nothing is sent or changed, and the answer shows every row, the whole letter, the language the village writes to that person in, who the letters come from and where answers go, what cannot go and why, and what the person should know, with a confirmToken. Show all of it to the person, and only after their yes call again with exactly the same arguments and the confirmToken. Any changed row is refused. Rows that cannot go are left alone. ` +
      `The answer names every row again and ends with the counts: tell the person each row that did not go. When some were not reached, call again with the same arguments and the same confirmToken to go on; when the token has run out, call without it, and the rows that already went say so. No letter goes twice. An applicant's address is never shown. Applicant data stays closed to agents until the Anchor records its approval of AI agents, and a village can switch this tool off.`,
    inputSchema: {
      type: "object",
      properties: {
        rows: {
          type: "array",
          minItems: 1,
          maxItems: AGENT_LETTER_ROWS_MAX,
          description: "One row for each application the person named.",
          items: {
            type: "object",
            properties: {
              ref: { type: "string", description: "The application's reference (op- and twenty characters)." },
              act: { type: "string", enum: [...AGENT_LETTER_ACTS], description: "reply or close, as the person said." },
              subject: { type: "string", description: "The letter's subject, up to 140 characters." },
              body: { type: "string", description: "The whole letter as it will be read, greeting and signature included, up to 5000 characters." },
            },
            required: ["ref", "act", "subject", "body"],
            additionalProperties: false,
          },
        },
        approvedBy: { type: "string", description: "Who said yes." },
        approvalNote: { type: "string", description: "Their words, quoted exactly from this chat." },
        confirmToken: { type: "string", description: "From the first call. Leave it out to see what would happen." },
      },
      required: ["rows", "approvedBy", "approvalNote"],
      additionalProperties: false,
    },
    routes: [`GET ${DOOR}`, `POST ${DOOR}`],
    async run(args, ctx): Promise<ToolOutcome> {
      if (!ctx.applicantDataOpen || !(await ctx.applicantDataOpen())) return { ok: false, ...refusalWords("agent.moveOnClosedToAgents", "Applicant data stays closed to agents until the Anchor records its approval of AI agents."), detail: { code: "ai_agents_not_approved" } };
      const approval = quotedApproval(args);
      if (!approval) return { ok: false, ...refusalWords("agent.quotedApprovalNeeded", "This needs the person's own confirmation from this chat: approvedBy, who gave it (up to 200 characters), and approvalNote, their words quoted exactly (up to 1200). Without both, nothing is done."), detail: { code: "approval_needed", max: QUOTED_APPROVAL_MAX } };
      const raw = Array.isArray(args.rows) ? args.rows : [];
      if (!raw.length || raw.length > AGENT_LETTER_ROWS_MAX) return { ok: false, ...refusalWords("agent.letterRowsNeeded", "rows holds one row for each application the person named, from 1 to {max}.", { max: AGENT_LETTER_ROWS_MAX }), detail: { code: "rows" } };
      const rows: AgentLetterRow[] = [];
      for (let i = 0; i < raw.length; i++) {
        const r = readLetterRow(raw[i]);
        if (!r.ok) return { ok: false, error: `Row ${i + 1}: ${r.error}`, detail: { code: "row", row: i + 1 } };
        if (rows.some((x) => x.ref === r.value.ref)) return { ok: false, ...refusalWords("agent.letterRowTwice", "Row {row} names an application another row already names. Each application is named once.", { row: i + 1 }), detail: { code: "row", row: i + 1 } };
        rows.push(r.value);
      }

      const started = Date.now();
      const reads = await readAll(ctx, rows);
      if (reads === "off") return { ok: false, ...refusalWords("agent.lettersOff", "This village has switched off letters to applicants sent by a person's own agent."), detail: { code: "letters_off" } };
      const twice = sharedMailboxes(reads);
      const shown = reads.map((r, n) => shownRow(r, n, twice));
      const going = reads.filter((r) => r.view && !r.view.blocked);
      // Read by the route from the post office's own settings. Unknown while no row could be read.
      const any = reads.find((r) => r.view)?.view ?? null;
      const mailbox = addressOfSender(any?.sender ?? "");
      const mail = any ? { from: any.sender, repliesTo: mailbox || null, says: agentLetterMailWords(any.sender, mailbox) } : null;
      // Every row whole, and where each letter goes: any difference at the second call refuses all of it (`agentLetterEchoOf`).
      const echo = { tool: TOOL, rows: reads.map((r) => (r.view ? agentLetterEchoOf(r.view, r.row) : { ref: r.row.ref, refused: r.refused })), ...approval };

      if (args.confirmToken === undefined) {
        const counts = { reply: 0, close: 0 };
        for (const r of going) counts[r.row.act] += 1;
        const facts = { sent: false, ...(mail ? { mail } : {}), rows: shown, going: counts, notGoing: rows.length - going.length };
        if (!going.length) return { ok: true, result: { ...facts, message: "None of these can go, so there is nothing to confirm. Nothing was sent or changed. Tell the person why, row by row." } };
        const { token, expiresAt } = ctx.mintConfirm(TOOL, echo);
        return {
          ok: true,
          result: {
            confirmRequired: true,
            ...facts,
            ...approval,
            confirmToken: token,
            expiresAt,
            message: "Nothing was sent or changed. Show the person every row with its whole letter, who the letters come from and where answers go, the rows that cannot go, and what is said beside a row. A letter cannot be taken back, and a close is a no. Only after their yes, call send_applicant_letters again with the same arguments and this confirmToken.",
          },
        };
      }

      const check = ctx.verifyConfirm(TOOL, args.confirmToken, echo, { again: true });
      if (!check.ok) return { ok: false, error: check.sentence, detail: { reason: check.reason } };
      const done: Array<Record<string, unknown> & { outcome: AgentLetterOutcome }> = [];
      for (let n = 0; n < reads.length; n++) {
        const r = reads[n]!;
        const who = { row: n + 1, ref: r.row.ref, first: r.view?.first ?? null, act: r.row.act };
        if (!r.view || r.view.blocked) done.push({ ...who, outcome: "skipped", says: String(shown[n]!.why) });
        else if (Date.now() - started > LETTERS_BUDGET_MS) done.push({ ...who, outcome: "not_tried", says: AGENT_LETTER_WORDS.notTried });
        else done.push({ ...who, ...(await actOne(ctx, r, approval)) });
      }
      const count = (...of: AgentLetterOutcome[]) => done.filter((d) => of.includes(d.outcome)).length;
      // Always all of them, zeros included, so nobody reads a missing count as none.
      const counts = { sent: count("sent", "closed_and_sent"), skipped: count("skipped"), failed: count("failed", "closed_not_sent"), notTried: count("not_tried"), notKnown: count("unknown") };
      // `unknown` counts as written: something may have gone, and the audit line should never say that nothing did.
      if (done.some((d) => DONE.has(d.outcome) || d.outcome === "unknown")) return { ok: true, result: { written: true, rows: done, message: "Tell the person what became of each row, the ones that did not go first, and then the counts.", counts } };
      return { ok: false, error: "Nothing was sent or changed.", detail: { rows: done, counts } };
    },
  },
];
