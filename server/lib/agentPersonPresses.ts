/**
 * PRESSES THAT ARE A PERSON'S, WHATEVER A VILLAGE'S AGENT PATHS LIST HOLDS.
 *
 * The connector's `admin_request` reaches the paths a person saved on the village's agent paths list, under the
 * always-a-person rules (`ALWAYS_A_PERSON`, shared/agentAdmin.ts). The presses below are held beside those rules, by
 * the server, in the three places that list meets an agent:
 *
 *   at a save   `parseAgentAdminPathsForSave`: a list that names one, or holds a pattern that would open one, is
 *               refused, with "Path N: " and the sentence
 *   at a read   `agentAdminPathsAsRead`: a stored list that names one reads without it and keeps every other path
 *   at a call   `personPress`: `admin_request` asks it before any other decision, so no token is minted and no
 *               route runs (server/lib/agentMcp.ts)
 *
 * Each is refused for every method and under every switch, with the code the rules answer with (`always_a_person`).
 * The three doors hold it as well: sending a recap, taking one back, and a member's answer to a change in their token
 * pay each refuse any request that came through an agent (server/routes/moonRecaps.ts, which asks
 * `personPressRefused` in ./personPressDoors.ts).
 * This list is the server's alone: nothing under client/ or shared/ imports this file, and every server file reads a
 * stored list through `agentAdminPathsAsRead` (server/recapPersonOnly.test.ts holds both).
 */
import { effectiveAgentAdminPaths, parseAgentAdminPaths, pathMatches, type AgentAdminPathsDoc } from "../../shared/agentAdmin";

/** What an agent is told at the connector, and at the two doors. */
export const RECAP_PRESS_WORDS = "Sending a recap and taking one back are always a person's act.";
/** What an agent is told at the connector, and at the door where a member answers a change to their token pay. */
export const PAY_REPLY_PRESS_WORDS = "A member's answer to a change in their token pay is always a person's act.";

export const PERSON_PRESSES: ReadonlyArray<{ key: string; words: string; test: (path: string) => boolean; examples: readonly string[] }> = [
  {
    // Sending a recap starts its review and tells the people it thanks. Taking one back clears the approvals it had.
    key: "recap",
    words: RECAP_PRESS_WORDS,
    test: (p) => /\/moon\/[^/]+\/(send-recap|take-back)(\/|$)/i.test(p),
    // One plain path for each press, so a list's pattern can be asked whether it would open one.
    examples: ["/api/me/moon/x/send-recap", "/api/me/moon/x/take-back"],
  },
  {
    // The member's own word to whoever changed their token pay, kept beside the change and sent to that person.
    // It moves no value, so the interim on value routes (shared/valueRoutes.ts) does not speak of it. The connector
    // already tells every member that it approves nothing, and a member's answer to a proposed amount is their own
    // yes or no to it.
    key: "pay_reply",
    words: PAY_REPLY_PRESS_WORDS,
    test: (p) => /\/moon\/rewards\/reply(\/|$)/i.test(p),
    examples: ["/api/me/moon/rewards/reply"],
  },
];

/** The press this path names, with its words, or null. A `:name` in a list's pattern reads as any one part. */
export function personPress(path: unknown): { key: string; words: string } | null {
  const p = typeof path === "string" ? path : "";
  const hit = PERSON_PRESSES.find((r) => r.test(p));
  return hit ? { key: hit.key, words: hit.words } : null;
}

/**
 * The press a list's pattern would open, or null: one it names, or one it matches where a `:name` stands for the
 * route's own word, as `/api/me/moon/:cycle/:act` does.
 */
export function pressAListOpens(pattern: unknown): { key: string; words: string } | null {
  const p = typeof pattern === "string" ? pattern : "";
  const hit = PERSON_PRESSES.find((r) => r.test(p) || r.examples.some((c) => pathMatches(p, c)));
  return hit ? { key: hit.key, words: hit.words } : null;
}

/**
 * The list as the server saves it: the shared parser, then the presses. An entry that would open one is refused the
 * way the parser refuses a rule: "Path N: " and the rule's sentence.
 */
export function parseAgentAdminPathsForSave(raw: unknown, opts: { leadApprovedWrites?: boolean } = {}): ReturnType<typeof parseAgentAdminPaths> {
  const parsed = parseAgentAdminPaths(raw, opts);
  if (!parsed.ok) return parsed;
  for (let i = 0; i < parsed.value.paths.length; i++) {
    const press = pressAListOpens(parsed.value.paths[i]?.path);
    if (press) return { ok: false, error: `Path ${i + 1}: ${press.words}` };
  }
  return parsed;
}

/**
 * A stored list as the server reads it: the shared reading (`effectiveAgentAdminPaths`), less any entry a press
 * names. It takes entries out of what the shared reading gives and adds none, so a list that names a press reads
 * with every other path it has, and a list that held nothing else reads as an empty list. A stored pattern that only
 * matches a press beside other doors stays, with those doors: the call and the press's own door are what refuse it.
 */
export function agentAdminPathsAsRead(stored: unknown): AgentAdminPathsDoc {
  return { paths: effectiveAgentAdminPaths(stored).paths.filter((e) => personPress(e.path) === null) };
}
