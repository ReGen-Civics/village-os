/**
 * WHAT A TOKEN IS FOR, AND WHAT IT STARTS WITH (the Macaw Nest audit, F3, 8 Dec 2026).
 *
 * The Your agent panel started every token on the read scopes (calendar.read, directory.read, me.read). None of them
 * opens a connector tool, so a member who minted with the starting ticks and handed the token to Claude met
 * `agent_scope_missing` from the connector. The panel now asks what the token is for first:
 *
 *   connector   Claude, or another assistant, through the village connector: starts on the connector's own starting
 *               ticks, the ones the connector's sign-in page ticks (OAUTH_DEFAULT_SCOPES, server/lib/agentOAuth.ts:
 *               reading your moon, and adding agenda items after your yes, by the lead's words of 7 Dec 2026).
 *   script      a script or another tool on the REST surface: starts on the read scopes, as before.
 *
 * Only ticks the server already offers this member are kept, so this never puts a scope in front of anybody who could
 * not tick it themselves. Every box stays the member's to change.
 */
export const TOKEN_PURPOSES = ["connector", "script"] as const;
export type TokenPurpose = (typeof TOKEN_PURPOSES)[number];

/** The connector's starting ticks, the same as the connector's sign-in page. */
export const CONNECTOR_TICKS: readonly string[] = ["moon.read", "sessions.write"];

/** The ticks a token for this purpose starts with, kept to what this member is offered. */
export function ticksFor(purpose: TokenPurpose, offered: readonly string[], readScopes: readonly string[]): string[] {
  const want = purpose === "connector" ? CONNECTOR_TICKS : readScopes;
  return want.filter((s) => offered.includes(s));
}
