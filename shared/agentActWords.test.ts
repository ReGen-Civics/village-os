import { describe, expect, it } from "vitest";
import { plainAgentAct } from "./agentActWords";

describe("plainAgentAct: what an agent did, in plain words", () => {
  it("says a connector's tool use and its outcome", () => {
    expect(plainAgentAct("agent_mcp", "mark_my_task through the connector (vat_ab12...): asked, echo 3f9c2a1b7d0e")).toBe("Through the connector: mark my task, it asked for your yes first.");
    expect(plainAgentAct("agent_mcp", "add_agenda_item through the connector (vat_ab12...): written, echo 3f9c2a1b7d0e")).toBe("Through the connector: add agenda item, done.");
    expect(plainAgentAct("agent_mcp", "get_roles through the connector (vat_ab12...): read (open), echo 3f9c2a1b7d0e")).toBe("Through the connector: get roles, read (open).");
    // A read of an admin path keeps its line (admin_read), and never reads as having asked for a yes.
    expect(plainAgentAct("agent_mcp", "admin_read through the connector (vat_ab12...): read, echo 000000000000")).toBe("Through the connector: admin read, it was read.");
    expect(plainAgentAct("agent_mcp", "admin_read through the connector (vat_ab12...): refused, echo 000000000000")).toBe("Through the connector: admin read, it was not done.");
  });

  it("says tokens made and ended, and a connector allowed", () => {
    expect(plainAgentAct("agent_token", "minted agent token vat_ab12... (moon.read, sessions.write), expires 2027-03-08")).toBe("Made a token (vat_ab12) that may: moon.read, sessions.write. It lasts until 2027-03-08.");
    expect(plainAgentAct("agent_token", "revoked agent token at-123")).toBe("Ended a token.");
    expect(plainAgentAct("agent_token", 'allowed the connector "Claude" (moon.read)')).toBe('Allowed the connector "Claude" to: moon.read.');
  });

  it("says the member's own key saved and removed", () => {
    expect(plainAgentAct("agent_key", "set their own assistant key (anthropic)")).toBe("Saved your own assistant key (anthropic).");
    expect(plainAgentAct("agent_key", "removed their own assistant key")).toBe("Removed your own assistant key.");
  });

  it("shows a line it does not know exactly as written, never hidden or invented", () => {
    expect(plainAgentAct("event_rsvp", 'answered "yes" to a gathering, confirming the assistant\'s draft')).toBe('answered "yes" to a gathering, confirming the assistant\'s draft');
    expect(plainAgentAct("agent_mcp", "something new")).toBe("something new");
  });
});
