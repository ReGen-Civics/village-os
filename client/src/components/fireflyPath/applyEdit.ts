/**
 * CHANGING A SENT APPLICATION ON ITS OWN FORM (the lead, 8 Dec 2026: "Can we change it that they can edit EVERYTHING
 * and this is accessible in their profile - and that any edits are noted"). The form opens on the applicant's own
 * answers (GET .../answers, server/lib/applicantOnboarding.ts `ownAnswersOf`) the way it opens on a draft a resume link
 * kept, so every step, check and limit is the one they met when they sent it. This file is the faithful way back from
 * what was sent to what the form holds; the save goes to the edit door (shared/proposalEdits.ts). The doors, and the
 * reader of what the answers door serves, are in fireflyPath/editDoors.ts, which the profile pages share.
 *
 *   /propose-a-role?edit=<ref>           from the profile: signed in, or this device's verified visit
 *   /propose-a-role?edit=<ref>&token=…   from the status page's emailed link
 */
import type { DraftOpened } from "@shared/applicationDrafts";
import type { ServerExtras } from "@/components/fireflyPath/applySaveLater";
import { aboutYouOf } from "@/components/openProposal/AboutYou";
import type { OwnAnswers } from "@/components/fireflyPath/editDoors";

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
