/**
 * ONE YES FOR A BATCH (the lead, 8 Dec 2026; server/lib/agentMcpBatch.ts), through the tool table, against a fake
 * holder's routes and a fake of the person's press (server/db/personYesFixture.ts).
 *
 *   one card     several full-access writes ask ONE yes, listing every write in full, and write nothing until it is pressed
 *   one press    the press makes every write in order, each recorded with the card's id, who pressed it and when
 *   refused      a write the floor refuses refuses the batch whole, and nobody is asked
 *   stops        a route that refuses write two stops write three, and the answer names what was made
 *   moved        a batch whose writes changed since the first call is not the yes the person gave
 *   alone        an email send goes alone, through admin_request
 */
import { describe, expect, it } from "vitest";
import { fakePersonYes } from "../db/personYesFixture";
import { handleMcpMessage, MCP_TOOLS, toolsFor, type RouteAnswer, type ToolContext } from "./agentMcp";
import { CONFIRM_REASON_SENTENCE, createConfirmSpendBook, mintConfirmToken, verifyConfirmToken, type AgentScope } from "./agentTokens";
import { DEFAULT_AGENT_ADMIN_PATHS } from "../../shared/agentAdmin";
import { AGENT_CONFIRM_HREF, BATCH_MAX } from "../../shared/agentWriteConfirm";

const SECRET = "test-secret-for-one-yes"; // module-review-ok: a throwaway confirm-token key; every route here is a stand-in
const info = { name: "Example Village", version: "1.3.0" };
const rpc = (name: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
const ask = (name: string, args: Record<string, unknown>, scopes: AgentScope[], ctx: ToolContext) => handleMcpMessage(rpc(name, args), { scopes, info, ctx }) as Promise<any>;
const out = (r: any) => r.result.structuredContent;

type Route = (method: string, path: string, body?: any) => RouteAnswer | undefined;

function holder(route: Route, opts: { full?: boolean; pressed?: "yes" | "no" | "waiting"; recipients?: NonNullable<ToolContext["fullAccess"]>["recipients"] } = {}) {
  const sw = { full: opts.full !== false };
  const yes = fakePersonYes(opts.pressed ?? "waiting");
  const calls: Array<{ method: string; path: string; body?: any }> = [];
  const audits: Array<Record<string, unknown>> = [];
  const actions: Array<{ tool: string; state: string }> = [];
  const spend = createConfirmSpendBook();
  const ctx: ToolContext = {
    dispatch: async (method, path, body) => {
      calls.push({ method, path, body });
      return route(method, path, body) ?? { status: 404, body: { error: "Not found" } };
    },
    mintConfirm: (tool, echo) => mintConfirmToken(SECRET, { action: `mcp:${tool}`, userId: "u-ops", echo }),
    verifyConfirm: (tool, token, echo) => {
      const c = verifyConfirmToken(SECRET, token, { action: `mcp:${tool}`, userId: "u-ops", echo });
      if (!c.ok) return { ok: false, reason: c.reason, sentence: CONFIRM_REASON_SENTENCE[c.reason] };
      return spend.spend(String(token)) ? { ok: true } : { ok: false, reason: "spent", sentence: CONFIRM_REASON_SENTENCE.spent };
    },
    holderId: "u-ops",
    adminPaths: async () => DEFAULT_AGENT_ADMIN_PATHS,
    applicantDataOpen: async () => false,
    recordAction: async (a) => {
      actions.push({ tool: a.tool, state: a.state });
    },
    personYes: yes.personYes,
    leadApproved: { on: async () => false, seat: async () => null, recorded: async () => undefined, settled: async () => undefined },
    fullAccess: {
      on: async () => sw.full,
      // A power group the door can read, so a group write reaches the batch's own refusal.
      powerFacts: async (groupId) => ({ group: { found: groupId === "g-garden", id: "g-garden", name: "Garden Keepers", capabilities: ["event.manage"], grantsAdmin: false, isExample: false } }),
      recorded: async (a) => {
        audits.push(a);
      },
      ...(opts.recipients ? { recipients: opts.recipients } : {}),
    },
  };
  return { ctx, calls, audits, actions, yes, sw };
}

const approval = { approvedBy: "The lead", approvalNote: "Yes, publish these five role cards tonight." };
const faq = (n: number) => ({ summary: `Replace the questions on pathway ${n}.`, method: "PUT", path: `/api/admin/faqs/path-${n}`, body: { faqs: [{ q: `Question ${n}?`, a: "The circle decides." }], ...approval } });
const ok: Route = (method, path) => (method === "PUT" && path.startsWith("/api/admin/faqs/") ? { status: 200, body: { ok: true } } : undefined);
const batch = (writes: unknown[]) => ({ summary: "Replace the questions on three pathways.", writes });

describe("one yes for a batch of admin writes (8 Dec 2026)", () => {
  it("is listed for an admin token beside admin_request", () => {
    expect(toolsFor(["admin"]).map((t) => t.name)).toContain("admin_batch");
    expect(MCP_TOOLS.filter((t) => t.name === "admin_batch")).toHaveLength(1);
  });

  it("asks ONE yes that lists every write in full, and writes nothing until it is pressed", async () => {
    const h = holder(ok);
    const args = batch([faq(1), faq(2), faq(3)]);
    const first = out(await ask("admin_batch", args, ["admin"], h.ctx));
    expect(first.confirmRequired).toBe(true);
    expect(first.personYes).toMatchObject({ status: "waiting", where: AGENT_CONFIRM_HREF });
    expect(h.yes.rows).toHaveLength(1);
    const row = h.yes.rows[0]!;
    expect(row.asked).toMatchObject({ tool: "admin_batch", kind: "batch", summary: "Replace the questions on three pathways." });
    const shown = row.asked.detail?.writes ?? [];
    expect(shown.map((w) => w.path)).toEqual(["/api/admin/faqs/path-1", "/api/admin/faqs/path-2", "/api/admin/faqs/path-3"]);
    // Exactly what is sent, without the approval the connector keeps for itself, and the approval the agent quotes.
    expect(shown[1]).toMatchObject({ method: "PUT", body: { faqs: [{ q: "Question 2?", a: "The circle decides." }] }, agentSays: { by: "The lead" } });
    expect(JSON.stringify(shown[1]!.body)).not.toContain("approvalNote");
    expect(h.calls).toEqual([]);
    // The token alone writes nothing while the yes waits, and is not burned by trying.
    const early = out(await ask("admin_batch", { ...args, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(early.detail.code).toBe("person_yes_waiting");
    expect(h.calls).toEqual([]);

    // One press makes all three, in order, each recorded with the card, who pressed it and when.
    h.yes.press(row.id, true);
    const second = out(await ask("admin_batch", { ...args, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(second).toMatchObject({ written: true, confirmation: row.id });
    expect(second.made).toHaveLength(3);
    expect(h.calls.map((c) => c.path)).toEqual(["/api/admin/faqs/path-1", "/api/admin/faqs/path-2", "/api/admin/faqs/path-3"]);
    expect(h.calls[0]!.body).not.toHaveProperty("approvedBy");
    expect(h.audits).toHaveLength(3);
    for (const a of h.audits) expect(a).toMatchObject({ confirmed: { userId: "u-holder", at: "2026-11-30T12:00:00.000Z", id: row.id } });
    // Only one card was ever asked for, and it is spent: the same call again writes nothing more.
    expect(h.yes.rows).toHaveLength(1);
    const again = out(await ask("admin_batch", { ...args, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(again.detail.code).toBe("person_yes_missing");
    expect(h.calls).toHaveLength(3);
    expect(h.actions.filter((a) => a.tool === "admin_batch").map((a) => a.state)).toEqual(["asked", "refused", "done", "refused"]);
  });

  it("sets up a camp with one yes: the card shows the guest list, and the audit names no guest (the lead, 29 Dec 2026)", async () => {
    const says = { approvedBy: "The lead, for Fila Brook", approvalNote: "You do it, and leave Fila Brook out." };
    const writes = [
      { summary: "Switch the camp on, for admins only.", method: "PUT", path: "/api/admin/modules/camp/lifecycle", body: { lifecycle: "preview", ...says } },
      { summary: "Start the winter camp.", method: "POST", path: "/api/camp/desk/start", body: { title: "Winter Camp", startsOn: "2027-01-25", endsOn: "2027-01-29", ...says } },
      { summary: "Bring in Gale Winds and the rest of the list.", method: "POST", path: "/api/camp/desk/import", body: { file: { people: [{ name: "Gale Winds", email: "gale@example.test" }] }, ...says } },
    ];
    const args = { summary: "Set the winter camp up.", writes };
    const h = holder((_m, path) => (path.startsWith("/api/camp/desk/") || path.startsWith("/api/admin/modules/") ? { status: 200, body: { ok: true } } : undefined));
    const first = out(await ask("admin_batch", args, ["admin"], h.ctx));
    expect(first.writes[2]).toMatchObject({ body: { file: { people: [{ name: "Gale Winds", email: "gale@example.test" }] } }, platformSays: expect.stringContaining("bring in a prepared camp") });
    expect(h.calls).toEqual([]);
    h.yes.press(first.personYes.id, true);
    expect(out(await ask("admin_batch", { ...args, confirmToken: first.confirmToken }, ["admin"], h.ctx))).toMatchObject({ written: true });
    expect(h.calls.map((c) => [c.path, c.body.approvalNote])).toEqual([["/api/admin/modules/camp/lifecycle", undefined], ["/api/camp/desk/start", undefined], ["/api/camp/desk/import", undefined]]);
    expect(h.audits.map((a) => a.path)).toEqual(["/api/admin/modules/camp/lifecycle", "/api/camp/desk/start", "/api/camp/desk/import"]);
    expect(JSON.stringify(h.audits)).not.toMatch(/Gale|gale@|Fila/);
    expect(h.audits[2]).toMatchObject({ approvedBy: "its holder", confirmed: expect.anything() });
  });

  it("gathers nothing unrelated with the camp's set-up, so every other audit keeps its quote (the coordinator, 30 Dec 2026)", async () => {
    const start = { summary: "Start the winter camp.", method: "POST", path: "/api/camp/desk/start", body: { title: "Winter Camp", startsOn: "2027-01-25", endsOn: "2027-01-29", ...approval } };
    for (const other of [faq(1), { summary: "Switch quests off.", method: "PUT", path: "/api/admin/modules/quests/lifecycle", body: { lifecycle: "off", ...approval } }]) {
      for (const writes of [[start, other], [other, start]]) {
        const h = holder(ok);
        const r = (await ask("admin_batch", batch(writes), ["admin"], h.ctx)).result;
        expect(r.isError).toBe(true);
        expect(JSON.stringify(r)).toContain("The camp's set-up goes under its own yes");
        expect(h.yes.rows).toEqual([]);
        expect(h.calls).toEqual([]);
      }
    }
  });

  it("refuses in words what is too long for a card (30 Dec 2026)", async () => {
    const people = Array.from({ length: 200 }, (_, i) => ({ name: `Guest ${i}`, email: `guest-${i}@example.test`, note: "n".repeat(300) }));
    const write = { summary: "Bring in a long list.", method: "POST", path: "/api/camp/desk/import", body: { file: { people }, ...approval } };
    const h = holder(ok);
    for (const r of [await ask("admin_request", write, ["admin"], h.ctx), await ask("admin_batch", batch([write, { ...write, path: "/api/camp/desk/start", body: { title: "Camp", ...approval } }]), ["admin"], h.ctx)]) {
      expect(r.result.isError).toBe(true);
      expect(JSON.stringify(r)).toContain("too long for one approval card");
    }
    expect(h.yes.rows).toEqual([]);
  });

  it("a camp write the route refuses, for a holder without the camp's power, is refused (29 Dec 2026)", async () => {
    const args = { summary: "Start the winter camp.", method: "POST", path: "/api/camp/desk/start", body: { title: "Winter Camp", startsOn: "2027-01-25", endsOn: "2027-01-29", ...approval } };
    const h = holder(() => ({ status: 403, body: { error: "Only a host starts a camp." } }), { pressed: "yes" });
    const first = out(await ask("admin_request", args, ["admin"], h.ctx));
    const second = (await ask("admin_request", { ...args, confirmToken: first.confirmToken }, ["admin"], h.ctx)).result;
    expect(second.isError).toBe(true);
    const off = holder(ok, { full: false });
    expect((await ask("admin_request", args, ["admin"], off.ctx)).result.isError).toBe(true);
    expect(off.calls).toEqual([]);
  });

  it("a No writes nothing", async () => {
    const h = holder(ok);
    const args = batch([faq(1), faq(2)]);
    const first = out(await ask("admin_batch", args, ["admin"], h.ctx));
    h.yes.press(h.yes.rows[0]!.id, false);
    const second = out(await ask("admin_batch", { ...args, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(second.detail.code).toBe("person_said_no");
    expect(h.calls).toEqual([]);
  });

  it("one write the floor refuses refuses the batch whole, and nobody is asked", async () => {
    const h = holder(ok);
    const r = out(await ask("admin_batch", batch([faq(1), { summary: "Change the village's Stripe key now.", method: "PUT", path: "/api/admin/secrets/stripe", body: { value: "x", ...approval } }, faq(3)]), ["admin"], h.ctx));
    expect(r.detail).toMatchObject({ code: "batch_refused", index: 1 });
    expect(r.error).toContain("Write 2 of 3");
    expect(h.yes.rows).toEqual([]);
    expect(h.calls).toEqual([]);
  });

  it("a write a route refuses stops the rest, and the answer names what was made", async () => {
    const route: Route = (method, path) => (path === "/api/admin/faqs/path-2" ? { status: 400, body: { error: "That pathway is resting." } } : ok(method, path));
    const h = holder(route, { pressed: "yes" });
    const args = batch([faq(1), faq(2), faq(3)]);
    const first = out(await ask("admin_batch", args, ["admin"], h.ctx));
    const second = out(await ask("admin_batch", { ...args, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(second.detail).toMatchObject({ code: "batch_stopped", stoppedAt: 1 });
    expect(second.detail.made.map((m: any) => m.index)).toEqual([0]);
    expect(second.error).toContain("That pathway is resting.");
    expect(second.error).toContain("Made before it: 1");
    expect(h.calls.map((c) => c.path)).toEqual(["/api/admin/faqs/path-1", "/api/admin/faqs/path-2"]);
  });

  it("a batch that changed since the first call is not the yes the person gave", async () => {
    const h = holder(ok, { pressed: "yes" });
    const first = out(await ask("admin_batch", batch([faq(1), faq(2)]), ["admin"], h.ctx));
    const swapped = out(await ask("admin_batch", { ...batch([faq(1), faq(3)]), confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(swapped.detail.code).toBe("person_yes_missing");
    expect(h.calls).toEqual([]);
  });

  it("an email send goes alone, through admin_request", async () => {
    const recipients: NonNullable<ToolContext["fullAccess"]>["recipients"] = async () => ({ to: "every member", count: 12, names: [] });
    const h = holder(ok, { recipients });
    const send = { summary: "Send the welcome email to the new members.", method: "POST", path: "/api/admin/email/campaigns/welcome/send", body: { ...approval } };
    const r = out(await ask("admin_batch", batch([faq(1), send]), ["admin"], h.ctx));
    expect(r.detail.code).toBe("batch_refused");
    expect(h.yes.rows).toEqual([]);
    expect(h.calls).toEqual([]);
  });

  it(`takes between two and ${BATCH_MAX} writes, and never a read`, async () => {
    const h = holder(ok);
    expect(out(await ask("admin_batch", batch([faq(1)]), ["admin"], h.ctx)).detail.code).toBe("batch_unreadable");
    expect(out(await ask("admin_batch", batch(Array.from({ length: BATCH_MAX + 1 }, (_, i) => faq(i))), ["admin"], h.ctx)).detail.code).toBe("batch_unreadable");
    expect(out(await ask("admin_batch", batch([faq(1), { summary: "Read the questions.", method: "GET", path: "/api/admin/faqs/path-1" }]), ["admin"], h.ctx)).detail.code).toBe("batch_unreadable");
    expect(h.yes.rows).toEqual([]);
  });
  it("a power-group write goes alone, and nobody is asked (review, 9 Dec 2026)", async () => {
    const h = holder(ok);
    const give = { summary: "Give Garden Keepers the power to tell the village's story.", method: "PUT", path: "/api/admin/roles/g-garden/capabilities", body: { capabilities: ["event.manage", "story.tell"], ...approval } };
    const r = out(await ask("admin_batch", batch([faq(1), give]), ["admin"], h.ctx));
    expect(r.detail).toMatchObject({ code: "batch_refused", index: 1 });
    expect(r.error).toContain("goes alone");
    expect(h.yes.rows).toEqual([]);
    expect(h.calls).toEqual([]);
  });

  it("full access turned off between the Yes and the second call writes nothing (review, 9 Dec 2026)", async () => {
    const h = holder(ok, { pressed: "yes" });
    const args = batch([faq(1), faq(2)]);
    const first = out(await ask("admin_batch", args, ["admin"], h.ctx));
    expect(first.confirmRequired).toBe(true);
    h.sw.full = false;
    const second = out(await ask("admin_batch", { ...args, confirmToken: first.confirmToken }, ["admin"], h.ctx));
    expect(second.detail).toMatchObject({ code: "batch_refused", index: 0 });
    expect(h.calls).toEqual([]);
    expect(h.audits).toEqual([]);
    // The card was not spent: nothing was made on it.
    expect(h.yes.rows[0]!.status).toBe("confirmed");
  });

  it("a write that needs no press of its own goes through admin_request, so every batched record names the card (review, 9 Dec 2026)", async () => {
    const h = holder((method, path) => (path.startsWith("/api/admin/member-tasks/access/") ? { status: 200, body: { ok: true } } : undefined), { full: false });
    const access = (u: string) => ({ summary: `Open the task board to member ${u}.`, method: "PUT", path: `/api/admin/member-tasks/access/${u}`, body: { on: true } });
    const r = out(await ask("admin_batch", batch([access("u-2"), access("u-3")]), ["admin"], h.ctx));
    expect(r.detail).toMatchObject({ code: "batch_refused", index: 0 });
    expect(r.error).toContain("needs no press of its own");
    expect(h.yes.rows).toEqual([]);
    expect(h.calls).toEqual([]);
  });
});
