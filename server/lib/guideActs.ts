/**
 * AN ACT SCARLET PREPARED, RUN WHEN THE PERSON PRESSES APPROVE (Rye, 11 Dec 2026; the rules are shared/guideActs.ts).
 *
 * ONLY WHAT THE SERVER READ. Each card carries a TICKET: the act exactly as this server read and checked it in the turn
 * she prepared it, signed for the person who asked, good for an hour, and good ONCE (the first Approve spends it). The
 * card's Edit sends new words beside the ticket, and only the words change (`readEdit`): never the kind of act, never
 * the application. A browser cannot invent an act, swap an applicant or act as somebody else.
 *
 * THROUGH THE PAGE'S OWN DOOR, AS THE PERSON. Approve is one request to the same Gate route the application's page
 * uses (`ACT_ROUTES`), on this process's loopback, with the person's own authorization. Every rule of that route runs:
 * who may decide or review, recusal, the applicant's own application, the step it stands at, the route's limits, the
 * letter's post office key. Nothing here decides whether the person may: the route answers, and its refusal is said.
 *
 * RECORDED AS THEIRS, WITH HER HELP. When the route took it, one event is kept for the application
 * (`GUIDE_HELP_ENTITY`): the act, by the person. The applicant's story shows it beside the act itself
 * (server/lib/applicantTimeline.ts, event `guide_helped`).
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { GUIDE_ACT_KINDS, type GuideAct } from "../../shared/guideActs";
import { recordEvent } from "./events";

/** The event kind and entity the story reads back (server/repos/applicantTimeline.ts, `guideHelpsFor`). */
export const GUIDE_HELP_KIND = "applicant_guide_help";
export const GUIDE_HELP_ENTITY = "application_guide_help";

/** The Gate route each act runs through, and the body it sends. The page's own requests, word for word. */
export function actRoute(act: GuideAct): { path: string; body: Record<string, unknown> } {
  const ref = encodeURIComponent(act.ref);
  switch (act.kind) {
    case "invite":
      return { path: `/api/governance/open-proposals/${ref}/invite`, body: act.note ? { note: act.note } : {} };
    case "not_invited":
      return { path: `/api/governance/open-proposals/${ref}/not-invited`, body: act.note ? { note: act.note } : {} };
    case "decline":
      return { path: `/api/governance/open-proposals/${ref}/decline`, body: act.note ? { note: act.note } : {} };
    case "shortlist":
      return { path: `/api/governance/applications/${ref}/shortlist`, body: { answer: "yes" } };
    case "ask_references":
      return { path: `/api/governance/applications/${ref}/references/ask`, body: {} };
    case "letter":
      return { path: `/api/governance/applications/${ref}/write`, body: { subject: act.subject, body: act.body, nonce: act.nonce } };
    case "note":
      return { path: `/api/admin/gate-cards/${ref}/comments`, body: { body: act.body } };
  }
}

// ── The ticket ───────────────────────────────────────────────────────────────

/** Made when the process starts; never stored, never sent anywhere. A ticket from before a restart is asked for again. */
const KEY = randomBytes(32);
const sign = (text: string) => createHmac("sha256", KEY).update(text).digest("hex");
const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** How long a prepared act waits for its Approve. */
export const GUIDE_ACT_TTL_MS = 60 * 60 * 1000;

/** The act exactly as it was read, signed for the person who asked. `id` is what makes it good once. */
export function signGuideAct(actor: string, prepared: GuideAct, now: number = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ a: actor, e: now + GUIDE_ACT_TTL_MS, i: randomBytes(9).toString("base64url"), x: prepared }), "utf8").toString("base64url");
  return `${payload}.${sign(`act:${payload}`)}`;
}

/** The act a ticket carries and its one-use id, when this process signed it for this person and it has not lapsed; else null. */
export function readGuideActTicket(ticket: unknown, actor: string, now: number = Date.now()): { id: string; act: GuideAct } | null {
  if (typeof ticket !== "string" || ticket.length > 40_000) return null;
  const dot = ticket.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = ticket.slice(0, dot);
  if (!same(ticket.slice(dot + 1), sign(`act:${payload}`))) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { a?: unknown; e?: unknown; i?: unknown; x?: unknown };
    if (d.a !== actor || typeof d.e !== "number" || d.e < now || typeof d.i !== "string") return null;
    const act = d.x as GuideAct | undefined;
    if (!act || typeof act !== "object" || !(GUIDE_ACT_KINDS as readonly unknown[]).includes(act.kind) || typeof act.ref !== "string") return null;
    return { id: d.i, act };
  } catch {
    return null;
  }
}

// ── Running it ───────────────────────────────────────────────────────────────

export type RouteCall = (path: string, body: Record<string, unknown>) => Promise<{ status: number; body: any }>;

/** Run the act through its Gate route as the person. The route's own answer comes back, refusal and all. */
export async function runGuideAct(call: RouteCall, act: GuideAct): Promise<{ status: number; body: any }> {
  const { path, body } = actRoute(act);
  return call(path, body);
}

/**
 * Keep the mark the story reads: this act, on this application, by this person, with the guide's help, under the name
 * the village gave her that day (`<act>|<guide>`). Never fails the act.
 */
export async function markGuideHelp(pool: Pool, act: GuideAct, actorUserId: string, guide: string): Promise<void> {
  const name = guide.replace(/[|\r\n]/g, " ").trim().slice(0, 60);
  await recordEvent(pool, { kind: GUIDE_HELP_KIND, text: `${act.kind}|${name}`, actorUserId, entityType: GUIDE_HELP_ENTITY, entityRef: act.ref, audience: "admin" });
}
