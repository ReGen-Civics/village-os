/**
 * A TOKEN MADE FOR CLAUDE OPENS THE CONNECTOR (the Macaw Nest audit, F3).
 *
 * Pinned against the server's own lists, so a change there shows up here. The read scopes the panel used to start every
 * token on open only the consent-proposal reads (me.read, server/lib/agentMcpConsent.ts), so Claude given such a token
 * could not read the member's moon, roles or board. A token for Claude now starts where the connector's sign-in page
 * starts, which opens those reads.
 */
import { describe, expect, it } from "vitest";
import { toolsFor } from "../../../../server/lib/agentMcp";
import { OAUTH_DEFAULT_SCOPES, OAUTH_SCOPES } from "../../../../server/lib/agentOAuth";
import { AGENT_SCOPES, READ_SCOPES, type AgentScope } from "../../../../server/lib/agentTokens";
import { CONNECTOR_TICKS, ticksFor } from "./tokenPurpose";

const ALL = [...AGENT_SCOPES] as string[];

describe("what a token is for", () => {
  it("starts a token for Claude on ticks that read the member's moon, roles and board", () => {
    const names = toolsFor(ticksFor("connector", ALL, READ_SCOPES) as AgentScope[]).map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["get_my_moon", "get_my_seats", "get_season"]));
  });

  it("the read scopes alone, where every token used to start, never read the moon", () => {
    const names = toolsFor([...READ_SCOPES]).map((t) => t.name);
    expect(names).not.toContain("get_my_moon");
  });

  it("starts a token for Claude only on scopes the connector offers, and on all it ticks by default", () => {
    for (const s of CONNECTOR_TICKS) expect(OAUTH_SCOPES as readonly string[], s).toContain(s);
    for (const s of OAUTH_DEFAULT_SCOPES) expect(CONNECTOR_TICKS, s).toContain(s);
  });

  it("starts a token for a script on the read scopes, as before", () => {
    expect(ticksFor("script", ALL, READ_SCOPES)).toEqual([...READ_SCOPES]);
  });

  it("never ticks a scope this member is not offered", () => {
    expect(ticksFor("connector", ["moon.read", "calendar.read"], READ_SCOPES)).toEqual(["moon.read"]);
    expect(ticksFor("script", ["moon.read"], READ_SCOPES)).toEqual([]);
  });
});
