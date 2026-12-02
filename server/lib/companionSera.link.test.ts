/**
 * The real link over a fake fetch: each method, a refusal, and an unreadable
 * reply. Ids are made up; nothing here is a real village's.
 */
import { describe, expect, it } from "vitest";
import { NOT_CONNECTED, seraLink, SERA_TOOLS } from "./companionSera";
import type { FetchLike } from "./saberraClient";

const frame = (payload: unknown) => `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
const textResult = (value: unknown) => frame({ jsonrpc: "2.0", id: 4, result: { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] } });

/** A service that opens a session and answers each tool by name with whatever `answers` returns. */
function service(answers: Record<string, (args: any, n: number) => string | { error: true }>) {
  const calls: { tool: string; args: any }[] = [];
  const counts: Record<string, number> = {};
  const fetchImpl: FetchLike = async (_url, init) => {
    const body = JSON.parse(String(init.body));
    if (body.method === "initialize") return new Response("", { status: 200, headers: { "mcp-session-id": "sess-1" } });
    const tool = body.params.name as string;
    calls.push({ tool, args: body.params.arguments });
    counts[tool] = (counts[tool] ?? 0) + 1;
    const a = answers[tool]?.(body.params.arguments, counts[tool]);
    if (a === undefined || (typeof a === "object" && a.error)) return new Response("nope", { status: 500 });
    return new Response(a as string, { status: 200 });
  };
  return { link: seraLink({ baseUrl: "https://example.test/", token: "t", fetchImpl }), calls };
}

const rec = (id: string) => ({ id, updated_at: "2026-12-01T10:00:00Z", status: "Open", item_type: "Question", scope: "Role", scope_ref: "role-page", title: "t", source_quote: "q", source_ref: "r" });

describe("seraLink", () => {
  it("is connected, and NOT_CONNECTED is not", () => {
    expect(seraLink({ baseUrl: "x", token: "t", fetchImpl: async () => new Response("") }).connected).toBe(true);
    expect(NOT_CONNECTED.connected).toBe(false);
  });

  it("polls list_records for companion_item, passing since, and follows next_cursor", async () => {
    const s = service({ [SERA_TOOLS.poll]: (_a, n) => textResult(n === 1 ? { records: [rec("a")], next_cursor: "c2" } : { records: [rec("b")], next_cursor: null }) });
    const out = await s.link.listItems("2026-12-01T00:00:00Z");
    expect(out.map((r) => r.id)).toEqual(["a", "b"]);
    expect(s.calls[0].args).toMatchObject({ entity: "companion_item", since: "2026-12-01T00:00:00Z", page_size: 100 });
    expect(s.calls[0].args.cursor).toBeUndefined();
    expect(s.calls[1].args.cursor).toBe("c2");
  });

  it("sends no since on a first poll", async () => {
    const s = service({ [SERA_TOOLS.poll]: () => textResult({ records: [], next_cursor: null }) });
    expect(await s.link.listItems(null)).toEqual([]);
    expect("since" in s.calls[0].args).toBe(false);
  });

  it("answers an empty list for an unreadable or refused poll, never a throw", async () => {
    expect(await service({ [SERA_TOOLS.poll]: () => textResult("not json at all") }).link.listItems(null)).toEqual([]);
    expect(await service({ [SERA_TOOLS.poll]: () => textResult({ nothing: 1 }) }).link.listItems(null)).toEqual([]);
    expect(await service({ [SERA_TOOLS.poll]: () => ({ error: true }) }).link.listItems(null)).toEqual([]);
    const down: FetchLike = async () => { throw new Error("offline"); };
    expect(await seraLink({ baseUrl: "x", token: "t", fetchImpl: down }).listItems(null)).toEqual([]);
  });

  it("keeps the pages it read when a later page fails", async () => {
    const s = service({ [SERA_TOOLS.poll]: (_a, n) => (n === 1 ? textResult({ records: [rec("a")], next_cursor: "c2" }) : { error: true }) });
    expect((await s.link.listItems(null)).map((r) => r.id)).toEqual(["a"]);
  });

  it("returns ok only when the service says ok, and sends the outcome as given", async () => {
    const ok = service({ [SERA_TOOLS.outcome]: () => textResult({ ok: true, companion_item_id: "x", outcome: "declined" }) });
    expect(await ok.link.upsertOutcome({ companion_item_id: "x", outcome: "declined" })).toEqual({ ok: true });
    expect(ok.calls[0].args).toEqual({ companion_item_id: "x", outcome: "declined" });
    expect(await service({ [SERA_TOOLS.outcome]: () => textResult({ ok: false, error: "no" }) }).link.upsertOutcome({ companion_item_id: "x", outcome: "expired" })).toEqual({ ok: false });
    expect(await service({ [SERA_TOOLS.outcome]: () => textResult("garbled") }).link.upsertOutcome({ companion_item_id: "x", outcome: "expired" })).toEqual({ ok: false });
    expect(await service({ [SERA_TOOLS.outcome]: () => ({ error: true }) }).link.upsertOutcome({ companion_item_id: "x", outcome: "expired" })).toEqual({ ok: false });
  });

  it("chat sends the contract's fields, trims history to ten, and takes reply_text with no proposed items", async () => {
    const s = service({ [SERA_TOOLS.chat]: () => textResult({ reply_text: "Here is what the role holds.", proposed_items: [rec("z")] }) });
    const history = Array.from({ length: 14 }, (_, i) => ({ speaker: (i % 2 ? "companion" : "member") as "member" | "companion", text: `m${i}` }));
    const r = await s.link.chat({ scope: "Role", scope_ref: "role-page", message: "hello", history });
    expect(r).toEqual({ reply_text: "Here is what the role holds.", proposed_items: [] });
    expect(s.calls[0].args.history).toHaveLength(10);
    expect(s.calls[0].args).toMatchObject({ scope: "Role", scope_ref: "role-page", message: "hello" });
  });

  it("chat answers null for a blank, unreadable or refused reply, so the village guide answers", async () => {
    const ask = (a: string | { error: true }) => service({ [SERA_TOOLS.chat]: () => a }).link.chat({ scope: "Role", scope_ref: "r", message: "hi", history: [] });
    expect(await ask(textResult({ reply_text: "  " }))).toBeNull();
    expect(await ask(textResult("prose"))).toBeNull();
    expect(await ask({ error: true })).toBeNull();
  });

  it("opens one session and reuses it", async () => {
    let initialized = 0;
    const fetchImpl: FetchLike = async (_u, init) => {
      const body = JSON.parse(String(init.body));
      if (body.method === "initialize") { initialized += 1; return new Response("", { headers: { "mcp-session-id": "s" } }); }
      return new Response(textResult({ ok: true }), { status: 200 });
    };
    const link = seraLink({ baseUrl: "x", token: "t", fetchImpl });
    await link.upsertOutcome({ companion_item_id: "a", outcome: "declined" });
    await link.upsertOutcome({ companion_item_id: "b", outcome: "declined" });
    expect(initialized).toBe(1);
  });
});
