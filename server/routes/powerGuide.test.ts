/**
 * ASK THE GUIDE WHICH POWER FITS (server/routes/powerGuide.ts), against a fake Express. The engine is real; its
 * Anthropic wire is mocked.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { register } from "./powerGuide";
import { wireAssistant } from "../lib/assistant";
import type { PowerGuideRow } from "../../shared/powerGuide";

const ROWS: PowerGuideRow[] = [
  { key: "story.tell", label: "Tell the village's story", held: false, opens: { via: "appointment" }, recommended: true },
  { key: "ballot.vote", label: "Vote on village decisions", held: true, opens: { via: "stage", stage: "member" } },
  { key: "org.seat", label: "Fill roles", held: false, opens: { via: "appointment" } },
];

type Handler = (req: any, res: any) => Promise<unknown> | unknown;
let reply = "";
const sent: any[] = [];
function setup(user: any) {
  const handlers = new Map<string, Handler>();
  const app = { post: (p: string, h: Handler) => handlers.set(`POST ${p}`, h) } as any;
  const usage: string[] = [];
  register(app, {
    authedUser: async () => user,
    clientIp: () => "127.0.0.1",
    overLimit: async () => false,
    villageName: () => "North Wind",
    villageGuideName: () => "Maia",
    port: () => 0,
    read: async (_req: any, path: string) =>
      path === "/api/game/progression"
        ? { capabilityCatalogue: ROWS.map((r) => ({ key: r.key, label: r.label, held: r.held, opens: r.opens, recommended: r.recommended ?? false })) }
        : { roles: [{ name: "Storyteller", aim: "Tell what the village does." }, { name: "Hidden", aim: "x", listed: false }] },
    noteAssistantUsage: async (mode: string) => void usage.push(mode),
  } as any);
  const call = async (body: any) => {
    const out: { status: number; body: any } = { status: 200, body: undefined };
    const res: any = { status(c: number) { out.status = c; return res; }, json(b: any) { out.body = b; return res; } };
    await handlers.get("POST /api/guide/powers")!({ body, headers: {} }, res);
    return out;
  };
  return { call, usage };
}

beforeEach(() => {
  sent.length = 0;
  process.env.ANTHROPIC_API_KEY = "";
  wireAssistant({
    villageKey: () => "village-key",
    rateLimited: async () => false,
    fetchImpl: (async (_u: string, init: any) => {
      sent.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ content: [{ type: "text", text: reply }], stop_reason: "end_turn" }), text: async () => "" };
    }) as unknown as typeof fetch,
  });
});
afterEach(() => wireAssistant({ villageKey: () => "", rateLimited: async () => false }));

const member = { id: "u-1", role: "member", prefs: {} };
const ask = { messages: [{ role: "user", content: "I'd like to write the village's news." }] };

describe("POST /api/guide/powers", () => {
  it("refuses a visitor", async () => {
    expect((await setup(null).call(ask)).status).toBe(401);
  });

  it("reads the member's own catalogue, says she never grants, and names only powers and roles the lists hold", async () => {
    reply = JSON.stringify({ reply: "Telling the story fits. Raise your hand for it on /powers.", powers: ["story.tell", "treasury.mint", "story.tell"], roles: ["storyteller", "Queen"] });
    const { call, usage } = setup(member);
    const out = await call(ask);
    expect(out.status).toBe(200);
    expect(out.body.reply).toMatch(/powers/);
    // A key the catalogue does not hold is dropped, and one named twice is kept once; a role by the village's spelling.
    expect(out.body.powers).toEqual([{ key: "story.tell", label: "Tell the village's story", held: false, recommended: true, handUp: false }]);
    expect(out.body.roles).toEqual(["Storyteller"]);
    expect(out.body.guide).toEqual({ id: "village", name: "Maia" });
    expect(sent[0].system).toContain("story.tell | Tell the village's story | it is put to them: they can raise their hand for it on /powers");
    expect(sent[0].system).toContain("ballot.vote | Vote on village decisions | they hold it already");
    expect(sent[0].system).toContain("never grant a power, never raise a hand for them");
    expect(sent[0].tools ?? []).toEqual([]);
    expect(sent[0].system).toContain("- Storyteller: Tell what the village does.");
    expect(sent[0].system).not.toContain("Hidden");
    expect(usage).toEqual(["powerHelp"]);
  });

  it("a reply with no lists still answers, and names nothing", async () => {
    reply = "Tell me more about what you want to do.";
    const out = await setup(member).call(ask);
    expect(out.status).toBe(200);
    expect(out.body.powers).toEqual([]);
    expect(out.body.roles).toEqual([]);
    expect(out.body.reply).toMatch(/more/);
  });
});
