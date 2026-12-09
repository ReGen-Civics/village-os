/**
 * A member's companion chat when the engine fails (7 Dec 2026). Scarlet's
 * panel showed only "That did not send.", most likely because a slow model call outlived
 * the gateway, which answered with its own page instead of the route's JSON.
 * The route now gives the engine one shared deadline, and turns the engine's
 * short codes into a sentence the member can act on.
 */
/**
 * How long a member's chat may take, all provider calls together. Under the
 * gateway's own limit, so a slow answer comes back as a sentence the panel can
 * show instead of the gateway's page (Scarlet's "That did not send.", 7 Dec 2026).
 */
export const CHAT_DEADLINE_MS = 75_000;

/** The engine's short failure code as a sentence the member can act on. */
export function chatFailureSentence(code: string, engine: string): string {
  if (code === "assistant-error") return `${engine} did not answer just now. Send it again in a moment.`;
  if (code === "assistant-unavailable") return `${engine} cannot answer right now. Try again later.`;
  return code;
}
