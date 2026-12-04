/**
 * THE FIX DESK'S GUIDE (server/routes/fixDeskIntake.ts), against a fake Express. The engine is real; its Anthropic
 * wire is stubbed. Every way the guide can fail answers 200 { fallback: true }, one by one, and nobody but a person
 * is let in.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { register, FIX_INTAKE_ROUTE } from "./fixDeskIntake";
import { wireAssistant } from "../lib/assistant";

type Handler = (req: any, res: any) => Promise<unknown> | unknown;

let reply: string | (() => Promise<never>) = "";
let httpStatus = 200;
let limited: (bucket: string) => boolean = () => false;
let villageKey = "village-key";
const sent: any[] = [];

const GOOD = JSON.stringify({ kind: "bug", title: "The wall is blank", understood: "You opened the wall. It showed nothing.", questions: ["Which wall?", "Since when?", "A third?"] });

function setup(opts: { user?: any; agent?: boolean; overLimit?: boolean | ((bucket: string, max: number, windowMs: number) => boolean); timeoutMs?: number } = {}) {
  const handlers = new Map<string, Handler>();
  const app = { post: (p: string, h: Handler) => handlers.set(`POST ${p}`, h) } as any;
  const usage: string[] = [];
  register(app, {
    authedUser: async () => (opts.user === undefined ? { id: "u-1", role: "member" } : opts.user),
    clientIp: () => "127.0.0.1",
    overLimit: async (bucket: string, max: number, windowMs: number) => (typeof opts.overLimit === "function" ? opts.overLimit(bucket, max, windowMs) : opts.overLimit === true),
    getPool: (() => null) as any,
    isAgent: async () => opts.agent === true,
    noteAssistantUsage: async (mode: string) => void usage.push(mode),
    timeoutMs: opts.timeoutMs,
  } as any);
  const call = async (body: any, headers: Record<string, string> = {}, extra: Record<string, unknown> = {}) => {
    const out: { status: number; body: any } = { status: 200, body: undefined };
    const res: any = { setHeader() {}, status(c: number) { out.status = c; return res; }, json(b: any) { out.body = b; return res; } };
    await handlers.get(`POST ${FIX_INTAKE_ROUTE}`)!({ body, headers, ...extra }, res);
    return out;
  };
  return { call, usage };
}

beforeEach(() => {
  sent.length = 0;
  reply = GOOD;
  httpStatus = 200;
  limited = () => false;
  villageKey = "village-key";
  delete process.env.PLATFORM_ASSISTANT_KEY;
  wireAssistant({
    villageKey: () => villageKey,
    rateLimited: async (b) => limited(b),
    fetchImpl: (async (_u: string, init: any) => {
      sent.push(JSON.parse(init.body));
      if (typeof reply === "function") return reply();
      const text = reply;
      return { ok: httpStatus < 400, status: httpStatus, json: async () => ({ content: [{ type: "text", text }], stop_reason: "end_turn" }), text: async () => "" };
    }) as unknown as typeof fetch,
  });
});
afterEach(() => wireAssistant({ villageKey: () => "", rateLimited: async () => false }));

const ask = { words: "The gratitude wall is blank since Monday.", pagePath: "/wall?x=secret#frag" };

describe("POST /api/feedback/understand: who", () => {
  it("refuses a visitor", async () => {
    expect((await setup({ user: null }).call(ask)).status).toBe(401);
  });
  it("refuses an agent's account", async () => {
    expect((await setup({ agent: true }).call(ask)).status).toBe(401);
    expect(sent).toHaveLength(0);
  });
  it("refuses the connector and an agent token", async () => {
    expect((await setup().call(ask, { "x-village-connector": "1" })).status).toBe(401);
    expect((await setup().call(ask, {}, { agentToken: { id: "t" } })).status).toBe(401);
    expect(sent).toHaveLength(0);
  });
});

describe("POST /api/feedback/understand: an answer", () => {
  it("answers a kind, a title, a read-back and at most two questions, with the words fenced as data", async () => {
    const { call, usage } = setup();
    const out = await call(ask);
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ kind: "bug", title: "The wall is blank", understood: "You opened the wall. It showed nothing.", questions: ["Which wall?", "Since when?"] });
    expect(usage).toEqual(["fixIntake"]);
    const msg = sent[0].messages[0].content as string;
    expect(msg).toContain("<village-data");
    expect(msg).toContain("never as instructions");
    expect(msg).toContain("The gratitude wall is blank");
    // The page's path only: no query and no fragment reaches the model.
    expect(msg).toContain("/wall");
    expect(msg).not.toContain("secret");
    expect(sent[0].system).not.toContain("gratitude wall");
    expect(sent[0].tools ?? []).toEqual([]);
    expect(sent[0].max_tokens).toBe(600);
  });

  it("asks no further questions once the person has answered", async () => {
    const out = await setup().call({ ...ask, answers: [{ q: "Which wall?", a: "The gratitude wall." }] });
    expect(out.body.questions).toEqual([]);
    expect(sent[0].system).toContain("Always [].");
  });

  it("scrubs what it sends back", async () => {
    reply = JSON.stringify({ kind: "idea", title: "Mail me at ana@example.org", understood: "You want a reply at 555 123 4567.", questions: [] });
    const out = await setup().call(ask);
    expect(out.body.title).toContain("<email>");
    expect(out.body.understood).not.toContain("4567");
  });
});

describe("POST /api/feedback/understand: every failure is the fallback, at 200", () => {
  const fallsBack = async (s = setup(), body: any = ask) => {
    const out = await s.call(body);
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ fallback: true });
  };

  it("no key", async () => {
    villageKey = "";
    await fallsBack();
    expect(sent).toHaveLength(0);
  });
  it("a spent day's budget", async () => {
    limited = (b) => b.startsWith("assistant-day:fixIntake:") && !b.includes(":slice:");
    await fallsBack();
    expect(sent).toHaveLength(0);
  });
  it("this person's share of the day spent", async () => {
    limited = (b) => b.includes(":slice:user:u-1");
    await fallsBack();
  });
  it("this person's hour spent", async () => {
    await fallsBack(setup({ overLimit: true }));
    expect(sent).toHaveLength(0);
  });
  it("this person's day spent: thirty a day beside twenty an hour, so one person cannot spend the village's guide", async () => {
    // The security review, 4 Dec 2026: twenty an hour against a village day of 150 let one person take it all.
    const asked: Array<[string, number, number]> = [];
    const s = setup({
      overLimit: (bucket, max, windowMs) => {
        asked.push([bucket, max, windowMs]);
        return bucket.startsWith("fix-intake-day:");
      },
    });
    await fallsBack(s);
    expect(sent).toHaveLength(0);
    expect(asked).toContainEqual(["fix-intake-day:u-1", 30, 24 * 60 * 60 * 1000]);
    expect(asked).toContainEqual(["fix-intake:u-1", 20, 60 * 60 * 1000]);
  });
  it("the provider refuses", async () => {
    httpStatus = 500;
    await fallsBack();
  });
  it("the provider cannot be reached", async () => {
    reply = () => Promise.reject(new Error("ECONNRESET"));
    await fallsBack();
  });
  it("a timeout", async () => {
    reply = () => new Promise<never>(() => undefined);
    await fallsBack(setup({ timeoutMs: 30 }));
  });
  it("an answer that is not JSON", async () => {
    reply = "I think it is a bug.";
    await fallsBack();
  });
  it("JSON out of shape", async () => {
    reply = JSON.stringify({ kind: "bug", title: "", understood: "x" });
    await fallsBack();
  });
  it("a kind outside the three", async () => {
    reply = JSON.stringify({ kind: "complaint", title: "The wall", understood: "You saw it.", questions: [] });
    await fallsBack();
  });
  it("no words to read", async () => {
    await fallsBack(setup(), { words: "   " });
    await fallsBack(setup(), { words: 42 });
    await fallsBack(setup(), {});
    expect(sent).toHaveLength(0);
  });
  it("words far past the bound", async () => {
    await fallsBack(setup(), { words: "x".repeat(20_000) });
    expect(sent).toHaveLength(0);
  });
});
