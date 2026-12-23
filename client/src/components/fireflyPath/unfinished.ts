/**
 * THE PROPOSALS THIS DEVICE KEEPS AND NOBODY HAS SENT, read from the drafts alone, so the pages around the form can offer
 * them (UnfinishedProposals.tsx) without loading how a proposal starts (applyStart.ts).
 */
import { readStoredJson } from "@/lib/safeStorage";
import { fromDraft, type ApplyDraft } from "./applyDraft";
import { DRAFT_KEY_START } from "./draftKeyStart";

/** Whether somebody wrote anything here. A name, an email and a commitment can arrive without them, so none of those count. */
export function hasWords(d: ApplyDraft): boolean {
  const said = (...v: Array<string | undefined>) => v.some((x) => Boolean(x?.trim()));
  return (
    said(d.why, d.aim, d.selfKnowledge, d.about.based, d.about.languages, d.about.story, d.about.location, d.about.wouldLive, d.practical.earliestStart) ||
    d.about.experienceYears != null ||
    d.knowUs.length > 0 ||
    d.practical.windows.length > 0 ||
    d.pieceSuggestions.length > 0 ||
    d.links.some((l) => said(l.label, l.url)) ||
    (d.socials ?? []).some((s) => said(s)) ||
    (d.attached ?? []).length > 0 ||
    d.items.some((g) => said(g.title, g.doneWhen))
  );
}

/** When a draft was last changed, for telling the newest: 0 for none. */
export const at = (d: { savedAt: string } | null | undefined): number => (d ? Date.parse(d.savedAt) || 0 : 0);

/** One proposal somebody began and has not sent. */
export interface Unfinished {
  roleId: string;
  link: string;
  draft: ApplyDraft;
}

const LINK_PREFIX = "link:";

/** The role and the personal link a draft's key names, or null for a key that is no draft's. */
function readKey(key: string): { roleId: string; link: string } | null {
  if (!key.startsWith(DRAFT_KEY_START)) return null;
  const rest = key.slice(DRAFT_KEY_START.length);
  if (rest.startsWith("public:")) return { roleId: rest.slice("public:".length), link: "" };
  if (!rest.startsWith(LINK_PREFIX)) return null;
  const end = rest.indexOf(":", LINK_PREFIX.length);
  return end < 0 ? null : { link: rest.slice(LINK_PREFIX.length, end), roleId: rest.slice(end + 1) };
}

/** Every unfinished proposal this device keeps, newest first. Never throws. */
export function unfinishedOnDevice(lastStep: number, now = new Date()): Unfinished[] {
  const keys: string[] = [];
  try {
    const store = typeof window === "undefined" ? null : window.localStorage;
    for (let i = 0; store && i < store.length; i += 1) keys.push(store.key(i) ?? "");
  } catch {
    return [];
  }
  const out: Unfinished[] = [];
  for (const key of keys) {
    const named = readKey(key);
    if (!named?.roleId) continue;
    const read = readStoredJson("local", key);
    const draft = fromDraft(read.status === "value" ? read.value : null, now, lastStep);
    if (draft && hasWords(draft)) out.push({ ...named, draft });
  }
  return out.sort((a, b) => at(b.draft) - at(a.draft));
}
