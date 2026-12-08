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
};

/** A tool's id as words: `mark_my_task` reads "mark my task". */
const toolWords = (tool: string) => tool.replace(/_/g, " ").trim();

export function plainAgentAct(kind: string, text: string): string {
  if (kind === "agent_mcp") {
    const m = /^([a-z0-9_]+) through the connector \([^)]*\): ([^,]+)/.exec(text);
    if (m) {
      const outcome = OUTCOME[m[2].trim()] ?? m[2].trim();
      return `Through the connector: ${toolWords(m[1])}, ${outcome}.`;
    }
  }
  if (kind === "agent_token") {
    const minted = /^minted agent token (\S+?)\.{3} \(([^)]*)\), expires (\d{4}-\d{2}-\d{2})/.exec(text);
    if (minted) return `Made a token (${minted[1]}) that may: ${minted[2]}. It lasts until ${minted[3]}.`;
    if (/^revoked agent token /.test(text)) return "Ended a token.";
    const allowed = /^allowed the connector "(.*)" \(([^)]*)\)$/.exec(text);
    if (allowed) return `Allowed the connector "${allowed[1]}" to: ${allowed[2]}.`;
  }
  if (kind === "agent_key") {
    const set = /^set their own assistant key \((.+)\)$/.exec(text);
    if (set) return `Saved your own assistant key (${set[1]}).`;
    if (/^removed their own assistant key$/.test(text)) return "Removed your own assistant key.";
  }
  return text;
}
