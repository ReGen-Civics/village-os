/**
 * A STOP THAT HOLDS (Rye, 28 Nov 2026, item 22: "Let's go with yes"; docs/admin-garden/designs/AGENTS.md, "Held stop").
 *
 * A person stops one agent account. Until a person lifts the stop it gets no new key, it cannot sign in, and no key
 * of its resolves: the key mint, every sign-in and every session, and the one place a key is resolved
 * (`verifyToken`) each ask. Stopping also ends the keys and sessions it holds, so lifting the stop opens nothing old:
 * it can make a key and sign in again. "Sign out everywhere" still only ends the keys and sessions, and holds nothing.
 * An agent account never stops or lifts a stop, its own or another's: the route is a person's (`ALWAYS_A_PERSON`,
 * the `agents` rule, keeps it from the connector).
 */
export const AGENT_STOP_WORDS = {
  stopped: "This agent account is stopped. It gets no new key and cannot sign in until a person lifts the stop.",
  notAnAgent: "Only an agent account is stopped here. A person's sessions end with Sign out everywhere.",
  reasonTooLong: "Keep the reason under 400 characters.",
} as const;

export const AGENT_STOP_REASON_MAX = 400;
