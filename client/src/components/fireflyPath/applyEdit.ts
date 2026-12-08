/**
 * CHANGING A SENT APPLICATION ON ITS OWN FORM (the lead, 8 Dec 2026: "Can we change it that they can edit EVERYTHING
 * and this is accessible in their profile - and that any edits are noted"). The form opens on the applicant's own
 * answers (GET .../answers, server/lib/applicantOnboarding.ts `ownAnswersOf`) the way it opens on a draft a resume link
 * kept, so every step, check and limit is the one they met when they sent it. This file is the faithful way back from
 * what was sent to what the form holds; the save goes to the edit door (shared/proposalEdits.ts).
 *
 *   /propose-a-role?edit=<ref>           from the profile: signed in, or this device's verified visit
 *   /propose-a-role?edit=<ref>&token=…   from the status page's emailed link
 */
import type { DraftOpened } from "@shared/applicationDrafts";
import type { ProposalEdit } from "@shared/proposalEdits";
import type { ServerExtras } from "@/components/fireflyPath/applySaveLater";
import { aboutYouOf } from "@/components/openProposal/AboutYou";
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
  };
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/** A stored split's proposed percents, as the draft keeps a split. */
function splitPercents(raw: unknown): Array<{ label: string; pct: number }> | null {
  const shares = arr((raw as any)?.proposed?.shares);
  return shares.length ? shares.map((s) => ({ label: str(s?.label), pct: Number(s?.pct) || 0 })) : null;
}

/**
 * THE FORM'S DRAFT, FROM WHAT WAS SENT: every answer the form asks, back in the place it was asked, so a save that
 * changes nothing changes nothing. Opens on Review & submit, every step reached, so the whole application is there to
 * read and each step one press away.
 */
export function draftFromSent(own: OwnAnswers, lastStep: number, now: Date): { opened: DraftOpened; extras: ServerExtras } {
  const a = own.answers;
  const roles = arr(a.roles);
  const first = roles[0] ?? {};
  const card = (a.card && typeof a.card === "object" ? a.card : {}) as Record<string, any>;
  const cardRole = arr(card.roles).find((r) => r?.roleId === first.roleId) ?? arr(card.roles)[0] ?? {};
  const roleId = str(first.roleId);
  const termsOf = (r: any, top: boolean) => ({
    answers: top ? (card.terms?.answers ?? {}) : {},
    commitmentPct: typeof r?.commitmentPct === "number" ? r.commitmentPct : top && typeof card.commitmentPct === "number" ? card.commitmentPct : null,
    payAsk: (top ? (a.payAsk ?? r?.payAsk) : r?.payAsk) ?? null,
    paySplit: splitPercents(top ? (a.paySplit ?? r?.paySplit) : r?.paySplit),
  });
  const about = (a.about && typeof a.about === "object" ? a.about : {}) as Record<string, unknown>;
  const draft: Record<string, unknown> = {
    savedAt: now.toISOString(),
    step: lastStep,
    reached: lastStep,
    knowUs: arr(a.knowUs).map(String),
    why: str(a.why),
    name: own.name,
    email: own.email,
    about: { based: str(about.based), languages: str(about.languages), story: str(about.story), location: about.location, experienceYears: about.experienceYears, wouldLive: about.wouldLive },
    selfKnowledge: str(a.selfKnowledge),
    links: arr(a.links).map((l) => ({ label: str(l?.label), url: str(l?.url) })),
    aim: str(a.aim),
    items: arr(cardRole.firstMoon).map((g) => ({ title: str(g?.quest), doneWhen: str(g?.doneWhen), serves: str(g?.serves), roleId })),
    marks: {},
    terms: termsOf(first, true),
    rampUp: a.rampUp === true,
    practical: { timeZone: str(card.timeZone), windows: arr(card.windows).map(String), earliestStart: str(card.earliestStart) },
    pieceSuggestions: arr(a.pieceSuggestions),
    ...(roles.length > 1 ? { extras: roles.slice(1).map((r) => ({ roleId: str(r?.roleId), terms: termsOf(r, false) })) } : {}),
  };
  const refs = aboutYouOf({ references: a.references }).references;
  return {
    opened: { roleId, link: null, step: lastStep, savedAt: now.toISOString(), draft, files: [] },
    extras: { references: refs, consent: a.checkConsent === true, agreed: { nda: card.agreed?.nda === true }, early: first.early === true },
  };
}
