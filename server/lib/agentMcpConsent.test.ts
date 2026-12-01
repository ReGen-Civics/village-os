/**
 * Consent between meetings through the person's own agent (server/lib/agentMcpConsent.ts).
 * Pinned: the reads ride me.read and answering rides its own opt-in scope; an answer is
 * never sent without the confirm token, and the token covers exactly what is sent; an
 * objection or advice needs the person's words; a bad id never reaches a route.
 */
import { describe, expect, it } from "vitest";
import { handleMcpMessage, toolsFor, type RouteAnswer, type ToolContext } from "./agentMcp";
import { CONFIRM_REASON_SENTENCE, mintConfirmToken, verifyConfirmToken } from "./agentTokens";

const SECRET = "s".repeat(32);
const ID = "cp0123456789abcdef012345";

function harness() {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  const dispatch: ToolContext["dispatch"] = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === "GET" && path === "/api/consent/mine") return { status: 200, body: { trial: true, asks: [{ id: ID, title: "Fence the orchard" }] } };
    if (method === "GET" && path === `/api/consent/${ID}`) return { status: 200, body: { proposal: { id: ID, title: "Fence the orchard" } } };
    if (method === "POST" && path === `/api/consent/${ID}/answer`) return { status: 200, body: { answer: (body as any).answer, settled: null } };
    return { status: 404, body: { error: "not_found" } } as RouteAnswer;
  };
  const ctx: ToolContext = {
    dispatch,
    mintConfirm: (tool, echo) => mintConfirmToken(SECRET, { action: `mcp:${tool}`, userId: "u-1", echo }),
    verifyConfirm: (tool, token, echo) => {
      const c = verifyConfirmToken(SECRET, token, { action: `mcp:${tool}`, userId: "u-1", echo });
      return c.ok ? { ok: true } : { ok: false, reason: c.reason, sentence: CONFIRM_REASON_SENTENCE[c.reason] };
    },
  };
  return { calls, ctx };
}

const call = (name: string, args: Record<string, unknown>, scopes: any[], ctx: ToolContext) =>
  handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, { scopes, info: { name: "Example Village", version: "1.0.0" }, ctx }) as Promise<any>;
const result = (r: any) => JSON.parse(r.result.content[0].text);

describe("consent through the person's own agent", () => {
  it("reads with me.read and answers only with consent.answer", () => {
    const names = (s: any[]) => toolsFor(s).map((t) => t.name);
    expect(names(["me.read"])).toEqual(expect.arrayContaining(["list_my_consent_asks", "read_consent_proposal"]));
    expect(names(["me.read"])).not.toContain("answer_consent_ask");
    expect(names(["consent.answer"])).toContain("answer_consent_ask");
  });

  it("lists the asks and reads one proposal from the person's own routes", async () => {
    const h = harness();
    expect(result(await call("list_my_consent_asks", {}, ["me.read"], h.ctx)).asks[0].id).toBe(ID);
    expect(result(await call("read_consent_proposal", { proposalId: ID }, ["me.read"], h.ctx)).proposal.title).toBe("Fence the orchard");
    const bad = await call("read_consent_proposal", { proposalId: "../admin" }, ["me.read"], h.ctx);
    expect(bad.result.isError).toBe(true);
    expect(h.calls.map((c) => c.path)).toEqual(["/api/consent/mine", `/api/consent/${ID}`]);
  });

  it("sends nothing without the confirm token, and the token covers exactly what is sent", async () => {
    const h = harness();
    const first = result(await call("answer_consent_ask", { proposalId: ID, answer: "advise", comment: "Use local timber." }, ["consent.answer"], h.ctx));
    expect(first.confirmRequired).toBe(true);
    expect(first.echo).toEqual({ method: "POST", path: `/api/consent/${ID}/answer`, body: { answer: "advise", comment: "Use local timber." } });
    expect(h.calls).toHaveLength(0);
    // A token for advice does not carry an objection.
    const swapped = await call("answer_consent_ask", { proposalId: ID, answer: "object", comment: "Use local timber.", confirmToken: first.confirmToken }, ["consent.answer"], h.ctx);
    expect(swapped.result.isError).toBe(true);
    expect(h.calls).toHaveLength(0);
    const second = result(await call("answer_consent_ask", { proposalId: ID, answer: "advise", comment: "Use local timber.", confirmToken: first.confirmToken }, ["consent.answer"], h.ctx));
    expect(second.written).toBe(true);
    expect(h.calls).toEqual([{ method: "POST", path: `/api/consent/${ID}/answer`, body: { answer: "advise", comment: "Use local timber." } }]);
  });

  it("asks for the person's words for an objection or advice", async () => {
    const h = harness();
    for (const answer of ["object", "advise"]) {
      const r = await call("answer_consent_ask", { proposalId: ID, answer }, ["consent.answer"], h.ctx);
      expect(r.result.isError).toBe(true);
    }
    const unknown = await call("answer_consent_ask", { proposalId: ID, answer: "yes" }, ["consent.answer"], h.ctx);
    expect(unknown.result?.isError ?? !!unknown.error).toBe(true);
    expect(h.calls).toHaveLength(0);
  });
});
