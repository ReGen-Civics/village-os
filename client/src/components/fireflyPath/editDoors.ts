/**
 * CHANGING A SENT APPLICATION: THE DOORS (the lead, 8 Dec 2026; fireflyPath/applyEdit.ts is the form's side). Where an
 * edit reads and saves, the address that opens the form on one, and the reader of what the answers door serves. The
 * profile pages and the status page import these, so this file imports no part of the form.
 *
 *   /propose-a-role?edit=<ref>           from the profile: signed in, or this device's verified visit
 *   /propose-a-role?edit=<ref>&token=…   from the status page's emailed link
 */
import type { ProposalEdit } from "@shared/proposalEdits";
import { authToken } from "@/lib/gameApi";

/**
 * A fetch that carries the sign-in when there is one and leaves the body's own type alone: a long edit goes as a
 * multipart post, whose type names its boundary (client/src/components/voice/VoiceInvite.tsx).
 */
export function editFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = authToken();
  const headers = new Headers(init.headers ?? {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(url, { ...init, headers });
}

/** `?edit=<ref>` and its emailed link's `token`, from the address: null when this is a new application. */
export function editingOf(search: string): { ref: string; token: string | null } | null {
  const q = new URLSearchParams(search);
  const ref = (q.get("edit") ?? "").trim();
  return ref ? { ref, token: q.get("token") } : null;
}

/** What the answers door serves: the applicant's own answers and their own record of edits. */
export interface OwnAnswers {
  open: boolean;
  name: string;
  email: string;
  answers: Record<string, unknown>;
  files: Array<{ id: string; name: string; size: number }>;
  voice: { transcript: string; recordings: number } | null;
  termsFixed: boolean;
  edits: ProposalEdit[];
  /** Their social links and whether they sent a photo; null when the server keeps them back (never to an agent). */
  faces?: { socials: string[]; photo: boolean } | null;
}

/** Where an edit of this application reads and saves: the emailed link's door, or the signed-in one. */
export function editDoors(ref: string, token: string | null, signedIn: boolean): { answers: string; save: string } {
  const r = encodeURIComponent(ref);
  if (token) {
    const q = `?token=${encodeURIComponent(token)}`;
    return { answers: `/api/application-status/${r}/answers${q}`, save: `/api/application-status/${r}/edit${q}` };
  }
  // Signed in as a member or a guest: the member's door. A visitor from the portal proves the address by the visit.
  return signedIn
    ? { answers: `/api/governance/applications/${r}/answers`, save: `/api/governance/applications/${r}/edit` }
    : { answers: `/api/application-status/${r}/answers`, save: `/api/application-status/${r}/edit` };
}

/** Where the applicant goes back to: the status page by its link, else their profile. */
export function editBackHref(ref: string, token: string | null, signedIn: boolean): string {
  if (token) return `/application-status/${encodeURIComponent(ref)}?token=${encodeURIComponent(token)}`;
  return signedIn ? `/application-status/${encodeURIComponent(ref)}` : "/visitor";
}

/** The address that opens this form on a sent application, from the profile or the status page. */
export function editPath(ref: string, token?: string | null): string {
  return `/propose-a-role?edit=${encodeURIComponent(ref)}${token ? `&token=${encodeURIComponent(token)}` : ""}`;
}

/** The answers door's reply, read leniently: anything not in its shape is null. */
export function ownAnswersOf(raw: unknown): OwnAnswers | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, any>) : null;
  if (!o || typeof o.answers !== "object" || !o.answers) return null;
  return {
    open: o.open === true,
    name: typeof o.name === "string" ? o.name : "",
    email: typeof o.email === "string" ? o.email : "",
    answers: o.answers,
    files: Array.isArray(o.files) ? o.files.filter((f: any) => f && typeof f.id === "string").map((f: any) => ({ id: f.id, name: String(f.name ?? ""), size: Number(f.size) || 0 })) : [],
    voice: o.voice && typeof o.voice === "object" ? { transcript: String(o.voice.transcript ?? ""), recordings: Number(o.voice.recordings) || 0 } : null,
    termsFixed: o.termsFixed === true,
    edits: Array.isArray(o.edits) ? o.edits : [],
    faces: o.faces && typeof o.faces === "object" ? { socials: Array.isArray(o.faces.socials) ? o.faces.socials.filter((x: unknown): x is string => typeof x === "string") : [], photo: o.faces.photo === true } : null,
  };
}
