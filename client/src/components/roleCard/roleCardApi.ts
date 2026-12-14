/**
 * The two public reads behind the founding team section and the full card
 * (server/routes/roleEdit.ts): which roles the founding team features, and one
 * role's founding sections with who last edited it. Both read with the
 * member's token when there is one, so an editor reads an unlisted role too.
 */
import { gameFetch } from "@/lib/gameApi";
import { readerLanguage } from "@/lib/readerLanguage";
import { readRoleCardTranslation, type RoleCardTranslationWire } from "@shared/contentTranslationOverlay";
import { NO_VILLAGE_PAY, readSections, villagePayFrom, type RoleCardSections, type VillagePay } from "@shared/roleCardSections";
import { DEFAULT_OTHER_WAYS, otherWaysOf, type OtherWays } from "@shared/otherWays";
import type { FilledTeamRole } from "@shared/foundingTeam";
import type { RoleFill } from "@shared/commitmentRange";
import { readRoleCardShared, type RoleCardShared } from "@shared/roleCardShared";

export interface FoundingTeamAnswer {
  on: boolean;
  roleIds: string[];
  /** Each featured role's name, by id, for words that name the open founding roles. */
  names: Record<string, string>;
  sections: Record<string, RoleCardSections>;
  showPayRanges: boolean;
  villagePay: VillagePay;
  /** The "Other ways to join" tiles (shared/otherWays.ts), the defaults when the read fails. */
  otherWays: OtherWays;
  /** The current team beside the open roles (Rye, 14 Nov 2026): the founding circles' filled roles, holders by first name when the village shows names. */
  team: FilledTeamRole[];
  /** How full each role is, by id (Rye, 14 Nov 2026): what its holders give against what it needs. */
  fill: Record<string, RoleFill>;
  /** Land tours and potlucks are running (`org.tours_resumed`, shared/toursPaused.ts); false while paused or unread. */
  toursResumed?: boolean;
  /** The featured roles whose card sets no pay ceiling, sent to an ADMIN only (the lead, 1 Dec 2026); absent for anyone else. */
  noCeiling?: string[];
  /**
   * True when the read itself failed (a 500, a 429, no connection). The answer
   * is still the section off, so no page waits on it, but a page that leads
   * with the founding team can say it could not load instead of silently
   * dropping it (performance QA sweep, resilience P2-6).
   */
  failed?: boolean;
}

export interface RoleCardAnswer {
  roleId: string;
  sections: RoleCardSections | null;
  lastEdited: { by: string | null; on: string } | null;
  showPayRanges: boolean;
  villagePay: VillagePay;
  mayEdit: boolean;
  /** The card in the reader's language where it is translated (only when the card asked in one). */
  translation: RoleCardTranslationWire | null;
  /** The words every card shares (shared/roleCardShared.ts). */
  shared: RoleCardShared;
}

const OFF: FoundingTeamAnswer = { on: false, roleIds: [], names: {}, sections: {}, showPayRanges: false, villagePay: NO_VILLAGE_PAY, otherWays: DEFAULT_OTHER_WAYS, team: [], fill: {} };
const FAILED: FoundingTeamAnswer = { ...OFF, failed: true };

/** The fills as the server sent them, read again so a bad row draws nothing. */
function fillOf(v: unknown): Record<string, RoleFill> {
  const out: Record<string, RoleFill> = {};
  if (!v || typeof v !== "object") return out;
  for (const [id, f] of Object.entries(v as Record<string, any>)) {
    const held = Number(f?.heldPct);
    const target = Number(f?.targetPct);
    // Covered or open only, when the share would be one named person's commitment (security sweep L3).
    if (f?.coarse === true && Number.isFinite(target) && target > 0) {
      const covered = f.covered === true;
      out[id] = { heldPct: covered ? target : 0, targetPct: target, openPct: covered ? 0 : target, covered, coarse: true };
      continue;
    }
    if (Number.isFinite(held) && held >= 0 && Number.isFinite(target) && target > 0) out[id] = { heldPct: held, targetPct: target, openPct: Math.max(0, target - held), covered: held >= target };
  }
  return out;
}

/** The team as the server sent it, read again so a bad row draws nothing. */
function teamOf(v: unknown): FilledTeamRole[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((r: any) => r && typeof r.id === "string" && typeof r.name === "string" && r.name.trim())
    .map((r: any) => {
      const pairs: { name: string; face: string | null }[] = [];
      (Array.isArray(r.holders) ? r.holders : []).forEach((h: unknown, i: number) => {
        if (typeof h !== "string" || !h.trim()) return;
        pairs.push({ name: h, face: faceOf(Array.isArray(r.faces) ? r.faces[i] : null) });
      });
      const holders = pairs.map((p) => p.name);
      return pairs.some((p) => p.face) ? { id: r.id, name: r.name.trim(), holders, faces: pairs.map((p) => p.face) } : { id: r.id, name: r.name.trim(), holders };
    });
}

/** A face the village's own upload store serves, or nothing: a stray URL never becomes an image on the page. */
function faceOf(v: unknown): string | null {
  return typeof v === "string" && /^\/api\/uploads\/[^/\\]+$/.test(v) ? v : null;
}

/** The village's pay block as the server sent it, read again here so a bad answer draws nothing. */
function payOf(v: any): VillagePay {
  if (!v || typeof v !== "object") return NO_VILLAGE_PAY;
  const shape = Array.isArray(v.shape) ? v.shape.map((x: any) => `${String(x?.label ?? "")} ${String(x?.pct ?? "")}`).join(", ") : "";
  return villagePayFrom({ shape, atRisk: String(v.atRisk ?? ""), note: String(v.note ?? ""), splitAmounts: v.splitAmounts === true });
}

/**
 * The founding team, or the section off (marked `failed`) when the read fails: the page never waits on it to show its roles.
 * `locale` asks for the roles' names and sections' words in the reader's language (client/src/lib/readerLanguage.ts); an
 * editor passes none, so it always holds the English.
 */
export async function readFoundingTeam(locale: string | null = null): Promise<FoundingTeamAnswer> {
  try {
    const r = await gameFetch("/api/org/founding-team", readerLanguage(locale ?? ""));
    if (!r.ok) return FAILED;
    const d = await r.json();
    const roleIds = Array.isArray(d?.roleIds) ? d.roleIds.filter((x: unknown): x is string => typeof x === "string") : [];
    const sections: Record<string, RoleCardSections> = {};
    const names: Record<string, string> = {};
    for (const id of roleIds) {
      const name = d?.names?.[id];
      if (typeof name === "string" && name.trim()) names[id] = name.trim();
      const read = readSections(d?.sections?.[id]);
      if (read.ok) sections[id] = read.value;
    }
    return { on: d?.on === true && roleIds.length > 0, roleIds, names, sections, showPayRanges: d?.showPayRanges === true, villagePay: payOf(d?.villagePay), otherWays: otherWaysOf(d?.otherWays), team: teamOf(d?.team), fill: fillOf(d?.fill), toursResumed: d?.toursResumed === true, ...(Array.isArray(d?.noCeiling) ? { noCeiling: d.noCeiling.filter((x: unknown): x is string => typeof x === "string" && roleIds.includes(x)) } : {}) };
  } catch {
    return FAILED;
  }
}

/**
 * One role's founding sections and its last edit, or null when the read fails. `locale` asks for the
 * card's translation too: only a reader passes it, so an editor's read is always the English.
 */
export async function readRoleCard(roleId: string, locale: string | null = null): Promise<RoleCardAnswer | null> {
  try {
    const r = await gameFetch(`/api/org/role-card/${encodeURIComponent(roleId)}`, locale && locale !== "en" ? { headers: { "X-Village-Locale": locale } } : {});
    if (!r.ok) return null;
    const d = await r.json();
    const read = d?.sections ? readSections(d.sections) : null;
    const last = d?.lastEdited && typeof d.lastEdited.on === "string" ? { by: typeof d.lastEdited.by === "string" ? d.lastEdited.by : null, on: d.lastEdited.on } : null;
    return {
      roleId,
      sections: read && read.ok ? read.value : null,
      lastEdited: last,
      showPayRanges: d?.showPayRanges === true,
      villagePay: payOf(d?.villagePay),
      mayEdit: d?.mayEdit === true,
      translation: readRoleCardTranslation(d?.translation),
      shared: readRoleCardShared(d?.shared),
    };
  } catch {
    return null;
  }
}
