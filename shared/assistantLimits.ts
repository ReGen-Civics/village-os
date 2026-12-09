/**
 * THE LONGEST MESSAGE A GUIDE IS SENT, shared so the box a person types in and the server agree.
 *
 * The server keeps at most this many characters of each message (server/lib/assistant.ts `sanitizeMessages`). The
 * admin guide's box (client/src/components/admin/dock/GuideDock.tsx) counts toward the same number and holds Send past
 * it, so a pasted question is never cut on its way: the person sees the count and trims it themselves (the lead,
 * 8 Dec 2026).
 */
export const MAX_MESSAGE_CHARS = 4000;
