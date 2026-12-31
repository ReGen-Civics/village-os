/**
 * THE GUIDE'S ACTS ON APPLICATIONS, ALWAYS WITH THE PERSON'S PRESS (Rye, 11 Dec 2026; server/routes/adminHelper.ts,
 * shared/guideActs.ts, server/lib/guideActs.ts).
 *
 * The controls, each against the route itself:
 *   - an act she prepared does nothing until Approve: the ask calls no Gate route;
 *   - Approve runs it once, as the person, through the page's own route, and marks the story; a second press does not;
 *   - a person without the power to decide is refused by the page's own route, and nothing is marked;
 *   - an agent account, the connector, another person's ticket, a forged ticket and the dock switched off do nothing;
 *   - an edit changes the words and never the act or the application;
 *   - the comments reader is not offered with the dock off, and the act prompt names the rules.
 */
import { afterEach, describe, expect, it } from "vitest";
import { ACT_RULE_LINES, COMMENTS_TOOL, register } from "./adminHelper";
import { wireAssistant } from "../lib/assistant";
import { actRoute, readGuideActTicket, signGuideAct } from "../lib/guideActs";
import { VARIABLES, type VariableDef } from "../../shared/gameVariables";
import type { HelperDial } from "../../shared/adminHelper";
import type { GuideComments } from "../lib/guideComments";
import { inventedCall } from "../../shared/wholeCall.fixture";

type Handler = (req: any, res: any) => Promise<unknown> | unknown;

const REF = "op-0123456789abcdef0123";
const dials = (): HelperDial[] => VARIABLES.map((v: VariableDef) => ({ key: v.key, label: v.label, category: v.category, description: v.description, type: v.type, value: v.default, isDefault: true }));
const PERMITS = { mayReview: true, mayDecline: true, mayShortlist: true, mayAskReferences: true, mayWrite: true, mayNote: true };

function comments(may = PERMITS): GuideComments {
  return {
    ok: true,
    more: 0,
    note: "",
    applications: [
      {
        ref: REF,
        name: "Ana",
        language: "es",
        stage: "review",
        comments: [{ id: `${REF}#1`, kind: "team", by: "Bea", at: "2026-12-09T10:00:00.000Z", text: "We agreed to invite Ana; Rye sends the letter." }],
        story: [],
        youMay: may,
      },
    ],
  };
}

function setup(o: { dock?: boolean; user?: string; agent?: boolean; route?: (path: string, body: any) => { status: number; body: any }; may?: typeof PERMITS; read?: Partial<Extract<GuideComments, { ok: true }>> } = {}) {
  const handlers = new Map<string, Handler>();
  const record = (method: string) => (path: string, h: Handler) => handlers.set(`${method} ${path}`, h);
  const routed: Array<{ path: string; body: any }> = [];
  const marked: Array<{ act: any; by: string; guide: string }> = [];
  const spent = new Map<string, number>();
  register({ get: record("GET"), put: record("PUT"), post: record("POST") } as any, {
    isAdmin: async () => true,
    authedUser: async () => ({ id: o.user ?? "u-rye", name: "Rye Ashby", role: "admin" }),
    clientIp: () => "127.0.0.1",
    // The real once-only rule: a bucket's second hit is over a limit of one.
    overLimit: async (bucket: string, max: number) => {
      const n = (spent.get(bucket) ?? 0) + 1;
      spent.set(bucket, n);
      return n > max;
    },
    villageName: () => "Testvale",
    guideSource: () => "Scarlet",
    dials,
    readOrgStructure: async () => ({ roles: [], circles: [] }),
    switchOn: () => true,
    noteAssistantUsage: async () => undefined,
    keyOwner: () => "own",
    dockOn: () => o.dock ?? true,
    moneyDialsOn: () => false,
    readApplications: async () => ({ ok: false, error: "not used" }),
    readComments: async () => ({ ...comments(o.may), ...o.read }),
    callRoute: () => async (path: string, body: any) => {
      routed.push({ path, body });
      return o.route ? o.route(path, body) : { status: 200, body: { success: true, message: "Invited. The letter went." } };
    },
    markHelp: async (act: any, by: string, guide: string) => void marked.push({ act, by, guide }),
    isAgent: async () => o.agent ?? false,
  } as any);
  const call = async (path: string, body: any, headers: Record<string, string> = {}) => {
    const out: { status: number; body: any } = { status: 200, body: undefined };
    const res: any = {
      status(c: number) {
        out.status = c;
        return res;
      },
      json(b: any) {
        out.body = b;
        return res;
      },
      set() {
        return res;
      },
    };
    await handlers.get(`POST ${path}`)!({ body, headers }, res);
    return out;
  };
  return { call, routed, marked };
}

/** Scripted model turns: read the comments, then answer with the acts given. */
function wire(acts: unknown[], reply = "Here is what the comments promise.") {
  const sent: any[] = [];
  const replies = [
    { content: [{ type: "tool_use", id: "tu_1", name: "application_notes", input: {} }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } },
    { content: [{ type: "text", text: JSON.stringify({ reply, open: null, propose: null, acts }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } },
  ];
  wireAssistant({
    villageKey: () => ["test", "village", "key"].join("_"),
    rateLimited: async () => false,
    fetchImpl: (async (_u: string, init: any) => {
      sent.push(JSON.parse(init.body));
      const next = replies.shift() ?? replies[replies.length - 1];
      return { ok: true, status: 200, json: async () => next, text: async () => "" };
    }) as unknown as typeof fetch,
  });
  return sent;
}
afterEach(() => wireAssistant({ villageKey: () => "", rateLimited: async () => false }));

const ask = (content: string) => ({ messages: [{ role: "user", content }], tabs: [], tab: null });

describe("acts on applications, with the person's press", () => {
  it("prepares cards and runs nothing until Approve", async () => {
    wire([
      { kind: "invite", ref: REF, because: `${REF}#1`, text: "Nos alegra mucho conocerle." },
      { kind: "letter", ref: REF, subject: "Su conversación", text: "Estimada Ana, ..." },
    ]);
    const { call, routed, marked } = setup();
    const out = await call("/api/admin/helper/ask", ask("What follow-ups did we promise, and who owns them?"));
    expect(out.status).toBe(200);
    expect(out.body.acts).toHaveLength(2);
    expect(out.body.acts[0]).toMatchObject({ kind: "invite", ref: REF, name: "Ana", language: "es", basis: { kind: "comment", by: "Bea" }, text: "Nos alegra mucho conocerle." });
    expect(out.body.acts[1]).toMatchObject({ kind: "letter", subject: "Su conversación", language: "es" });
    // The control: nothing moved and nothing went.
    expect(routed).toEqual([]);
    expect(marked).toEqual([]);
  });

  it("Approve runs it once, as the person, through the page's own route, and marks the story", async () => {
    wire([{ kind: "invite", ref: REF, because: `${REF}#1` }]);
    const { call, routed, marked } = setup();
    const card = (await call("/api/admin/helper/ask", ask("do the follow-ups"))).body.acts[0];
    const done = await call("/api/admin/helper/act", { ticket: card.ticket });
    expect(done).toEqual({ status: 200, body: { done: true, message: "Invited. The letter went." } });
    expect(routed).toEqual([{ path: `/api/governance/open-proposals/${REF}/invite`, body: {} }]);
    expect(marked).toEqual([{ act: { kind: "invite", ref: REF, note: null }, by: "u-rye", guide: "Scarlet" }]);
    // A second press of the same card does nothing twice.
    const again = await call("/api/admin/helper/act", { ticket: card.ticket });
    expect(again.status).toBe(409);
    expect(routed).toHaveLength(1);
  });

  it("a non-decider: the page's own route refuses, the refusal is said, and nothing is marked", async () => {
    wire([{ kind: "decline", ref: REF, because: `${REF}#1` }]);
    const { call, routed, marked } = setup({ route: () => ({ status: 403, body: { error: "not_a_holder", message: "Only the people who decide this may." } }) });
    const card = (await call("/api/admin/helper/ask", ask("decline Ana"))).body.acts[0];
    const out = await call("/api/admin/helper/act", { ticket: card.ticket });
    expect(out).toEqual({ status: 403, body: { error: "not_a_holder", message: "Only the people who decide this may." } });
    expect(routed).toHaveLength(1);
    expect(marked).toEqual([]);
  });

  it("a person the Gate's reads gave no power there gets no card at all", async () => {
    wire([{ kind: "decline", ref: REF, because: `${REF}#1` }]);
    const none = { mayReview: false, mayDecline: false, mayShortlist: false, mayAskReferences: false, mayWrite: false, mayNote: false };
    const out = await setup({ may: none }).call("/api/admin/helper/ask", ask("decline Ana"));
    expect(out.body.acts).toBeUndefined();
    expect(out.body.actsRefused).toHaveLength(1);
  });

  it("never for an agent account or the connector, never with another person's or a forged ticket, never with the dock off", async () => {
    wire([{ kind: "note", ref: REF, text: "Bea, could you write up your conversation with Ana?" }]);
    const rye = setup();
    const card = (await rye.call("/api/admin/helper/ask", ask("ask Bea to write it up"))).body.acts[0];
    expect((await setup({ agent: true }).call("/api/admin/helper/act", { ticket: card.ticket })).status).toBe(403);
    expect((await rye.call("/api/admin/helper/act", { ticket: card.ticket }, { "x-village-connector": "1" })).status).toBe(403);
    expect((await setup({ user: "u-other" }).call("/api/admin/helper/act", { ticket: card.ticket })).status).toBe(400);
    expect((await rye.call("/api/admin/helper/act", { ticket: card.ticket.slice(0, -1) + (card.ticket.endsWith("0") ? "1" : "0") })).status).toBe(400);
    expect((await setup({ dock: false }).call("/api/admin/helper/act", { ticket: card.ticket })).status).toBe(404);
    expect(rye.routed).toEqual([]);
  });

  it("an edit changes the words that go, and never the act or the application", async () => {
    wire([{ kind: "note", ref: REF, text: "first words" }]);
    const { call, routed } = setup();
    const card = (await call("/api/admin/helper/ask", ask("leave a note"))).body.acts[0];
    await call("/api/admin/helper/act", { ticket: card.ticket, edit: { text: "my own words", kind: "decline", ref: "op-ffffffffffffffffffff" } });
    expect(routed).toEqual([{ path: `/api/admin/gate-cards/${REF}/comments`, body: { body: "my own words" } }]);
  });

  it("with the dock off, the comments reader is not offered and no act is drawn", async () => {
    const sent = wire([{ kind: "note", ref: REF, text: "x" }]);
    const out = await setup({ dock: false }).call("/api/admin/helper/ask", ask("what follow-ups?"));
    expect(sent[0].tools.map((t: any) => t.name)).not.toContain(COMMENTS_TOOL.name);
    expect(out.body.acts).toBeUndefined();
  });

  it("says which long notes she read in part, whatever her answer says; and nothing when she read every word", async () => {
    // A whole call can be one note (the lead, 23 Dec 2026). The server counts what was left out, so it is not hers to forget.
    const inPart = [{ name: "Ana", by: "Bea", read: 29, of: 67 }];
    const sent = wire([], "Bea wrote that Ana sends the planting list by Friday.");
    const out = await setup({ read: { inPart } }).call("/api/admin/helper/ask", ask("what did we promise Ana?"));
    expect(out.body.inPart).toEqual(inPart);
    // She is told on the comment itself (`part`, guideComments.test.ts), and by rule to say it; the count is the page's.
    expect(JSON.stringify(sent[1].messages)).not.toContain("inPart");
    expect(sent[0].system).toContain('A long comment may carry "part"');
    wire([]);
    expect((await setup().call("/api/admin/helper/ask", ask("what did we promise Ana?"))).body.inPart).toBeUndefined();
  });

  it("an edited note may hold a whole conversation; past the limit it is refused in words and nothing goes", async () => {
    wire([{ kind: "note", ref: REF, text: "first words" }]);
    const { call, routed } = setup();
    const card = (await call("/api/admin/helper/ask", ask("leave a note"))).body.acts[0];
    const over = await call("/api/admin/helper/act", { ticket: card.ticket, edit: { text: inventedCall(200_001) } });
    expect(over.status).toBe(400);
    expect(JSON.stringify(over.body)).toContain("A note is up to 200,000 characters.");
    expect(routed).toEqual([]);
    wire([{ kind: "note", ref: REF, text: "first words" }]);
    const again = (await call("/api/admin/helper/ask", ask("leave a note"))).body.acts[0];
    expect((await call("/api/admin/helper/act", { ticket: again.ticket, edit: { text: inventedCall(65_000) } })).status).toBe(200);
    expect(routed).toEqual([{ path: `/api/admin/gate-cards/${REF}/comments`, body: { body: inventedCall(65_000) } }]);
  });

  it("tells her the rules: she prepares, the person approves, and decisions are the people's", async () => {
    const sent = wire([]);
    await setup().call("/api/admin/helper/ask", ask("what follow-ups?"));
    for (const line of ACT_RULE_LINES) expect(sent[0].system).toContain(line);
    expect(sent[0].system).toContain("never yours");
    expect(sent[0].system).not.toContain("You cannot send email or messages for anyone.");
  });
});

describe("the ticket", () => {
  it("is the person's own, for an hour", () => {
    const t = signGuideAct("u-1", { kind: "note", ref: REF, body: "x" }, 1_000);
    expect(readGuideActTicket(t, "u-1", 2_000)?.act).toEqual({ kind: "note", ref: REF, body: "x" });
    expect(readGuideActTicket(t, "u-2", 2_000)).toBeNull();
    expect(readGuideActTicket(t, "u-1", 1_000 + 60 * 60 * 1000 + 1)).toBeNull();
  });

  it("names the page's own route for every act", () => {
    expect(actRoute({ kind: "not_invited", ref: REF, note: "Gracias" })).toEqual({ path: `/api/governance/open-proposals/${REF}/not-invited`, body: { note: "Gracias" } });
    expect(actRoute({ kind: "shortlist", ref: REF })).toEqual({ path: `/api/governance/applications/${REF}/shortlist`, body: { answer: "yes" } });
    expect(actRoute({ kind: "ask_references", ref: REF }).path).toBe(`/api/governance/applications/${REF}/references/ask`);
    expect(actRoute({ kind: "letter", ref: REF, subject: "s", body: "b", nonce: "abcdefgh" })).toEqual({ path: `/api/governance/applications/${REF}/write`, body: { subject: "s", body: "b", nonce: "abcdefgh" } });
  });
});
