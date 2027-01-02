/**
 * WHAT AN AGENT DID, IN PLAIN WORDS (the lead, 8 Dec 2026: the member's Your agents shows "the whole list of all agent
 * actions that their agents have made").
 *
 * The events spine keeps each agent act as a machine line, such as
 * `mark_my_task through the connector (vat_ab12...): asked, echo 3f9c2a1b7d0e`. A member reads the sentence this file
 * makes of it; a line it does not know is shown as written, so nothing is ever hidden or invented. Pure: no database.
 */

const OUTCOME: Readonly<Record<string, string>> = {
  written: "done",
  asked: "it asked for your yes first",
  refused: "it was not done",
  // A read that keeps its line: admin_read (server/lib/agentMcp.ts, `toolCallOutcome`).
  read: "it was read",
};

/** A tool's id as words: `mark_my_task` reads "mark my task". */
const toolWords = (tool: string) => tool.replace(/_/g, " ").trim();

/**
 * WHAT AN ACT WAS, IN PARTS, for a reader to word in their own language (the Macaw Nest words these through its
 * catalog, and names each scope by what it lets a token do, never by its id). Null for a line this file does not know,
 * which is then shown as written. Pure.
 */
export type AgentActParts =
  | { form: "tool"; tool: string; outcome: string }
  | { form: "minted"; prefix: string; scopes: string[]; until: string }
  | { form: "revoked" }
  | { form: "allowed"; connector: string; scopes: string[] }
  | { form: "key-set"; provider: string }
  | { form: "key-removed" };

const scopeList = (raw: string) =>
  raw
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

export function agentActParts(kind: string, text: string): AgentActParts | null {
  if (kind === "agent_mcp") {
    const m = /^([a-z0-9_]+) through the connector \([^)]*\): ([^,]+)/.exec(text);
    if (m) return { form: "tool", tool: m[1], outcome: m[2].trim() };
  }
  if (kind === "agent_token") {
    const minted = /^minted agent token (\S+?)\.{3} \(([^)]*)\), expires (\d{4}-\d{2}-\d{2})/.exec(text);
    if (minted) return { form: "minted", prefix: minted[1], scopes: scopeList(minted[2]), until: minted[3] };
    if (/^revoked agent token /.test(text)) return { form: "revoked" };
    const allowed = /^allowed the connector "(.*)" \(([^)]*)\)$/.exec(text);
    if (allowed) return { form: "allowed", connector: allowed[1], scopes: scopeList(allowed[2]) };
  }
  if (kind === "agent_key") {
    const set = /^set their own assistant key \((.+)\)$/.exec(text);
    if (set) return { form: "key-set", provider: set[1] };
    if (/^removed their own assistant key$/.test(text)) return { form: "key-removed" };
  }
  return null;
}

/** The act in English, for agents and for a reader that words nothing itself. A line it does not know is shown as written. */
export function plainAgentAct(kind: string, text: string): string {
  const p = agentActParts(kind, text);
  if (!p) return text;
  switch (p.form) {
    case "tool":
      return `Through the connector: ${toolWords(p.tool)}, ${OUTCOME[p.outcome] ?? p.outcome}.`;
    case "minted":
      return `Made a token (${p.prefix}) that may: ${p.scopes.join(", ")}. It lasts until ${p.until}.`;
    case "revoked":
      return "Ended a token.";
    case "allowed":
      return `Allowed the connector "${p.connector}" to: ${p.scopes.join(", ")}.`;
    case "key-set":
      return `Saved your own assistant key (${p.provider}).`;
    case "key-removed":
      return "Removed your own assistant key.";
  }
}
