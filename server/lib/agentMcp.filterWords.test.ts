/**
 * THE FILTER READS FIELD NAMES, AND THE GENERAL SENTENCES SAY WHAT IT DOES, with no database.
 *
 *   the filter      `redactToolResult` decides by a field's name. A text under a name that says no amount comes out
 *                   exactly as it went in, whatever the text holds
 *   the sentences   the connector's instructions, the first numbered line of the moon skill and the OpenAPI file's
 *                   summary of the connector each say "filter on field names", and none promises more than a filter
 *                   on names holds. Each lists what is left out in the same words, and the filter leaves out a field
 *                   named for each thing on that list, for one and for many. A single tool's own description is
 *                   outside this file
 *   the tools       no fixed tool names a route under /api/governance/ballots
 *   the read floor  a list of path patterns (shared/agentAdmin.ts)
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readFloor } from "../../shared/agentAdmin";
import { amountDetector } from "../testkit/amountWords";
import { handleMcpMessage, isRedactedKey, MCP_TOOLS, redactToolResult, type ToolContext } from "./agentMcp";

const ROOT = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\r/g, "");
const detect = amountDetector();

/** The names a long text arrives under: none of them says pay or another amount. */
const TEXT_NAMES = ["docMarkdown", "summary", "body"];

/** A holder nobody calls: initialize answers from the connector's own words. */
const ctx: ToolContext = {
  dispatch: async () => ({ status: 404, body: { error: "Not found" } }),
  mintConfirm: () => ({ token: "unused", expiresAt: "2030-01-01T00:00:00.000Z" }),
  verifyConfirm: () => ({ ok: true }),
};

describe("a text, through the connector's filter", () => {
  it("comes out exactly as it went in under a name that says no amount, at any depth", () => {
    const plain = "## The proposal\n\nThe circle meets on the first day of each moon.\n\n- one\n- two\n";
    for (const name of TEXT_NAMES) {
      expect(isRedactedKey(name), name).toBe(false);
      expect(redactToolResult({ [name]: plain }), name).toEqual({ [name]: plain });
      expect(redactToolResult({ ballot: { id: "b-1", [name]: plain }, rows: [{ [name]: plain }] }), name).toEqual({ ballot: { id: "b-1", [name]: plain }, rows: [{ [name]: plain }] });
    }
  });

  it("is read by its field's name, never by its words: a text that holds a figure beside a currency comes out as written", () => {
    const written = "## What the circle asks\n\nThe line for tools is USD 900 a moon, and 1,500 EUR for the roof.\n";
    expect(detect(written), "the sample holds a figure the detector reads").toMatchObject({ kind: "currency" });
    for (const name of TEXT_NAMES) {
      const out = redactToolResult({ id: "d-1", [name]: written }) as Record<string, unknown>;
      expect(out[name], name).toBe(written);
      expect(Object.keys(out), name).toEqual(["id", name]);
    }
    // The same text under a name that says an amount is left out with its field.
    expect(redactToolResult({ id: "d-1", payNote: written })).toEqual({ id: "d-1" });
  });
});

describe("the general sentences about the filter", () => {
  /** Sentences that promise more than a filter on names holds. */
  const WIDER = ["never shows an amount", "no result carries an amount", "nothing about money passes"];
  /** What each sentence says the filter leaves out, in the sentences' own words. */
  const LEFT_OUT = "a field named for pay, an amount, a currency, a pay route, a legal name or an address";

  it("each say what the filter does, and promise nothing wider", async () => {
    const reply = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, { scopes: [], info: { name: "Example Village", version: "1.0.0" }, ctx })) as any;
    const instructions = String(reply?.result?.instructions ?? "");

    const skill = read("docs/skills/village-moon/SKILL.md").split("\n");
    const heading = skill.findIndex((line) => line.startsWith("## Three lines that never move"));
    expect(heading, "the moon skill keeps its three lines").toBeGreaterThan(-1);
    const firstLine = skill.slice(heading + 1).find((line) => line.startsWith("1. ")) ?? "";

    const openapi = JSON.parse(read("docs/skills/references/openapi.json")) as { paths: Record<string, { post?: { summary?: string } }> };
    const summary = String(openapi.paths["/api/agent/v1/mcp"]?.post?.summary ?? "");

    const sentences: Array<[string, string]> = [
      ["the connector's instructions", instructions],
      ["the moon skill's first numbered line", firstLine],
      ["the OpenAPI summary of the connector", summary],
    ];
    for (const [where, text] of sentences) {
      expect(text.length, where).toBeGreaterThan(80);
      expect(text, where).toContain("filter on field names");
      expect(text, where).toContain(LEFT_OUT);
      for (const wide of WIDER) expect(text.toLowerCase(), `${where}: ${wide}`).not.toContain(wide);
    }
    // What the opening sentence says is held where the value routes are listed: no fixed tool reaches one through a
    // route of its own (server/valueRoutes.test.ts).
    expect(firstLine.startsWith("1. No tool here has a route of its own that moves money."), "the moon skill's first numbered line opens with what no tool does").toBe(true);
  });

  it("the filter leaves out a field named for each thing the sentences list, for one and for many", () => {
    /** Names for each thing on the list, as a route might spell them. */
    const NAMED: Array<[string, string[]]> = [
      ["pay", ["pay", "payCeiling"]],
      ["an amount", ["amount", "amountMinor", "amounts"]],
      ["a currency", ["currency", "currencyCode", "currencies"]],
      ["a pay route", ["payRoute", "pay_route", "payRoutes"]],
      ["a legal name", ["legalName", "legal_name", "legalNames"]],
      ["an address", ["address", "postalAddress", "addresses"]],
    ];
    for (const [thing, names] of NAMED) {
      expect(LEFT_OUT, thing).toContain(thing);
      for (const name of names) {
        expect(isRedactedKey(name), `${thing}: ${name}`).toBe(true);
        expect(redactToolResult({ id: "r-1", [name]: ["USD", "EUR"] }), `${thing}: ${name}`).toEqual({ id: "r-1" });
      }
    }
  });
});

describe("the fixed tools and the read floor", () => {
  it("no fixed tool names a route under /api/governance/ballots", () => {
    const routes = MCP_TOOLS.flatMap((tool) => tool.routes.map((route) => `${tool.name}: ${route}`));
    expect(MCP_TOOLS.length, "the tool table was read").toBeGreaterThan(10);
    expect(routes.length, "the tools name their routes").toBeGreaterThan(10);
    expect(routes.filter((route) => route.includes("/api/governance/ballots"))).toEqual([]);
  });

  it("the read floor answers null for one ballot's path", () => {
    // The floor is a list of path patterns, and this path is on none of them.
    // The address stays open because the text itself leaves the list out: an
    // agent reads a launch vote without its list (ballotTextFor in
    // server/lib/launchProposal.ts, which every ballot's text passes through).
    expect(readFloor("/api/governance/ballots/42")).toBeNull();
  });
});
