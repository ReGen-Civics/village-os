/**
 * THE SMALL PRINT ON MAIL AN AGENT SENDS (Rye, item 20: mail an agent sends through the connector says so).
 *
 * An email posted while the connector is making one of the sends full access opens (`FULL_ACCESS_EMAIL_SENDS`,
 * shared/agentFullAccess.ts) carries one line at its foot: it was sent automatically by an agent, on its holder's
 * behalf, named by first name. The words are here once; the server says them in Spanish from the compiled catalog,
 * which carries them through client/src/lib/agentMailSmallPrintI18n.ts.
 */
export const AGENT_MAIL_SMALL_PRINT = {
  message: "An agent sent this email automatically, on behalf of {name}.",
  context: "email small print: mail an agent sent through the connector, {name} is its holder's first name",
} as const;

/** The holder's first name, or a neutral phrase when there is none to give. */
export const smallPrintName = (name: unknown): string => String(name ?? "").trim().split(/\s+/)[0] || "a member of this village";
