/**
 * The crowdpooling tag on the ONE role system (crowdpool program R3; drizzle
 * 0472_crowdpool_role_tag). Every statement the tag runs lives here, so its
 * readers and writers stay enumerable: server/lib/crowdpoolRoles.ts calls these
 * and holds no SQL of its own.
 *
 * WHAT IS WRITTEN, AND WHEN.
 *   seat_applications.tag, tag_terms      once, inside the transaction that
 *                                         writes the application (the member
 *                                         door's `alsoWrite`, or an adopted
 *                                         open proposal's `placeOnRoles`), and
 *                                         only while still NULL. Never updated.
 *   open_role_proposals.tag, tag_terms    once, with the row.
 *   org_roles.crowdpool_listed            by a steward's mark, through the
 *                                         crowdpool's own route.
 *
 * Nothing here moves a seat, adopts anything or posts a token: adoption stays
 * with the existing doors, and the tag only says where a role came from.
 *
 * Raw SQL only, never `dbCollection`, whose `replaceAll` resets every column a
 * caller leaves out.
 */
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { CROWDPOOL_TAG } from "../../shared/crowdpool";
import { EMAIL_KEY_IS, twice } from "./exactAddress";

type Db = Pool | PoolConnection;

/**
 * THE COMMITMENT A TAGGED APPLICATION CARRIES. Ids and numbers only, never a
 * person's words. `from` is the civil day the commitment runs from (the day the
 * co-founder confirmed, YYYY-MM-DD); `years` may be fractional. The commitment
 * is a percent of a person in tens, never hours.
 */
export interface CrowdpoolTagTerms {
  v: 1;
  campaignId: string;
  offerId: string;
  partId: string;
  roleId: string;
  commitmentPct: number;
  years: number;
  from: string;
  /** The season the role starts (contract v1.2 `RolePart.startSeasonId`), or null when none was chosen. */
  startSeasonId: string | null;
}

const ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Stored terms read back, or null when anything is off. Never throws. */
export function tagTermsOf(raw: unknown): CrowdpoolTagTerms | null {
  let o: unknown = raw;
  if (typeof o === "string") {
    try {
      o = JSON.parse(o);
    } catch {
      return null;
    }
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const t = o as Record<string, unknown>;
  const ids = [t.campaignId, t.offerId, t.partId, t.roleId];
  if (!ids.every((x) => typeof x === "string" && ID.test(x))) return null;
  const pct = t.commitmentPct;
  if (typeof pct !== "number" || !Number.isInteger(pct) || pct < 10 || pct > 100 || pct % 10 !== 0) return null;
  const years = t.years;
  if (typeof years !== "number" || !Number.isFinite(years) || years <= 0 || years > 100) return null;
  if (typeof t.from !== "string" || !DAY.test(t.from)) return null;
  const season = t.startSeasonId;
  if (season !== undefined && season !== null && !(typeof season === "string" && ID.test(season))) return null;
  return {
    v: 1,
    campaignId: t.campaignId as string,
    offerId: t.offerId as string,
    partId: t.partId as string,
    roleId: t.roleId as string,
    commitmentPct: pct,
    years,
    from: t.from,
    startSeasonId: typeof season === "string" ? season : null,
  };
}

// ── Seat applications ───────────────────────────────────────────────────────

/**
 * Tag one application, in the caller's transaction. Only an untagged row is
 * written, so a retry or a second writer never changes a tag already there.
 * True when this call wrote it.
 */
export async function tagApplication(db: Db, applicationId: string, terms: CrowdpoolTagTerms): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE seat_applications SET tag = ?, tag_terms = ? WHERE id = ? AND tag IS NULL",
    [CROWDPOOL_TAG, JSON.stringify(terms), applicationId],
  );
  return Number(r.affectedRows ?? 0) === 1;
}

export interface TaggedApplicationRow {
  id: string;
  candidateUserId: string;
  status: string;
  seatIds: string[];
  supersedesId: string | null;
  textId: string | null;
  termEndsAt: Date | null;
  terms: CrowdpoolTagTerms | null;
  createdAt: Date | null;
}

const seatIdsOf = (v: unknown): string[] => {
  let o: unknown = v;
  if (typeof o === "string") {
    try {
      o = JSON.parse(o);
    } catch {
      return [];
    }
  }
  return Array.isArray(o) ? o.map(String) : [];
};

const instant = (v: unknown): Date | null => {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(`${String(v).replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};

const TAGGED_COLUMNS = "id, candidate_user_id, status, seat_ids, supersedes_id, text_id, term_ends_at, tag_terms, created_at";

function taggedRow(r: RowDataPacket): TaggedApplicationRow {
  return {
    id: String(r.id),
    candidateUserId: String(r.candidate_user_id),
    status: String(r.status),
    seatIds: seatIdsOf(r.seat_ids),
    supersedesId: r.supersedes_id ? String(r.supersedes_id) : null,
    textId: r.text_id ? String(r.text_id) : null,
    termEndsAt: instant(r.term_ends_at),
    terms: tagTermsOf(r.tag_terms),
    createdAt: instant(r.created_at),
  };
}

/** One application's tag, or null when it carries none. */
export async function applicationTagOf(db: Db, applicationId: string): Promise<{ tag: string; terms: CrowdpoolTagTerms | null } | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT tag, tag_terms FROM seat_applications WHERE id = ? LIMIT 1", [applicationId]);
  const r = rows[0];
  if (!r || r.tag === null || r.tag === undefined) return null;
  return { tag: String(r.tag), terms: tagTermsOf(r.tag_terms) };
}

/**
 * The tagged applications this crowdpool part made, oldest first: the first is
 * the one its confirmation wrote, each later one a renewal. Read by the part id
 * in the stored terms, filtered to the candidate first so the read rides
 * `seat_applications_candidate_idx`.
 */
export async function taggedApplicationsOfPart(db: Db, candidateUserId: string, partId: string): Promise<TaggedApplicationRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${TAGGED_COLUMNS} FROM seat_applications WHERE candidate_user_id = ? AND tag = ? ORDER BY created_at, id`,
    [candidateUserId, CROWDPOOL_TAG],
  );
  return rows.map(taggedRow).filter((a) => a.terms?.partId === partId);
}

/**
 * Every tagged application the village adopted that no later application
 * supersedes yet, whatever that later one's status: the season turn's one
 * read. A renewal the village did not adopt still stands as the successor, so
 * a commitment whose renewal was refused is never asked about again (S1: a
 * refused renewal pauses the commitment).
 */
export async function adoptedTaggedWithoutSuccessor(db: Db, limit = 500): Promise<TaggedApplicationRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${TAGGED_COLUMNS} FROM seat_applications a WHERE a.tag = ? AND a.status = 'adopted' ` +
      "AND NOT EXISTS (SELECT 1 FROM seat_applications b WHERE b.supersedes_id = a.id) ORDER BY a.created_at, a.id LIMIT ?",
    [CROWDPOOL_TAG, limit],
  );
  return rows.map(taggedRow);
}

/**
 * K5, ONE PERIOD, ONE POSTING: which of these applications carry the crowdpooling tag. A crowdpool role is paid only
 * as the co-founder's contribution, by the crowdpool's own delivery postings, so End of Moon writes it no pay line
 * (`loadFrame`, server/lib/moonRecap.ts). One read.
 */
export async function crowdpoolTaggedAmong(db: Db, applicationIds: readonly string[]): Promise<Set<string>> {
  if (applicationIds.length === 0) return new Set();
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id FROM seat_applications WHERE tag = ? AND id IN (${applicationIds.map(() => "?").join(",")})`,
    [CROWDPOOL_TAG, ...applicationIds],
  );
  return new Set(rows.map((r) => String(r.id)));
}

/**
 * Every tagged application one crowdpool offer made, oldest first, whatever became of it: the steward's read of where
 * the offer's roles stand in the role system. Filtered by the offer id in the stored terms; a village holds tens of
 * these, never thousands.
 */
export async function taggedApplicationsOfOffer(db: Db, offerId: string): Promise<TaggedApplicationRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT ${TAGGED_COLUMNS} FROM seat_applications WHERE tag = ? ORDER BY created_at, id`, [CROWDPOOL_TAG]);
  return rows.map(taggedRow).filter((a) => a.terms?.offerId === offerId);
}

/** Whether a live seating holds this application's terms: the seat is in force now. */
export async function liveSeatingOfApplication(db: Db, applicationId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT 1 FROM org_role_assignments WHERE application_id = ? AND ended_at IS NULL LIMIT 1",
    [applicationId],
  );
  return rows.length > 0;
}

/** The application's stored settings, for a renewal on the same terms. Null when the row is gone. */
export async function applicationSettingsOf(db: Db, applicationId: string): Promise<unknown | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT settings_json FROM seat_applications WHERE id = ? LIMIT 1", [applicationId]);
  if (!rows[0]) return null;
  const v = rows[0].settings_json;
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }
  return v ?? null;
}

// ── Open role proposals ─────────────────────────────────────────────────────

/** Tag one open proposal, once. True when this call wrote it. */
export async function tagOpenProposal(db: Db, proposalId: string, terms: CrowdpoolTagTerms): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>(
    "UPDATE open_role_proposals SET tag = ?, tag_terms = ? WHERE id = ? AND tag IS NULL",
    [CROWDPOOL_TAG, JSON.stringify(terms), proposalId],
  );
  return Number(r.affectedRows ?? 0) === 1;
}

/** One open proposal's tag, or null when it carries none. */
export async function openProposalTagOf(db: Db, proposalId: string): Promise<{ tag: string; terms: CrowdpoolTagTerms | null } | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT tag, tag_terms FROM open_role_proposals WHERE id = ? LIMIT 1", [proposalId]);
  const r = rows[0];
  if (!r || r.tag === null || r.tag === undefined) return null;
  return { tag: String(r.tag), terms: tagTermsOf(r.tag_terms) };
}

/**
 * The open proposals this crowdpool part made from this address, by the part
 * id in the stored terms. Filtered by the folded address first, so the read
 * rides `open_role_proposals_email_idx`.
 */
export async function taggedOpenProposalsOfPart(db: Db, emailKey: string, partId: string): Promise<Array<{ id: string; status: string }>> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, status, tag_terms FROM open_role_proposals WHERE ${EMAIL_KEY_IS} AND tag = ? ORDER BY created_at, id`,
    [...twice(emailKey), CROWDPOOL_TAG],
  );
  return rows.filter((r) => tagTermsOf(r.tag_terms)?.partId === partId).map((r) => ({ id: String(r.id), status: String(r.status) }));
}

// ── The role library ────────────────────────────────────────────────────────

export interface CrowdpoolRoleRow {
  id: string;
  name: string;
  circleId: string | null;
  aim: string | null;
  active: boolean;
  isExample: boolean;
  /** 0362: NULL reads as listed; only an explicit 0 hides. */
  listed: boolean | null;
  comingSoon: boolean;
  futureVenture: boolean;
  /** 0385: the least commitment the role takes, in tens, or null. */
  commitmentMin: number | null;
  sortOrder: number;
}

const bool = (v: unknown): boolean => v === true || Number(v) === 1;
const intOr = (v: unknown): number | null => (v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** Every role the village marked for the crowdpool, in the chart's own order. The listing rules are the caller's. */
export async function rolesMarkedForCrowdpool(db: Db): Promise<CrowdpoolRoleRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, name, circle_id, aim, active, is_example, listed, coming_soon, future_venture, commitment_min, sort_order " +
      "FROM org_roles WHERE crowdpool_listed = 1 ORDER BY sort_order, name",
  );
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name ?? ""),
    circleId: r.circle_id ? String(r.circle_id) : null,
    aim: r.aim ? String(r.aim) : null,
    active: bool(r.active),
    isExample: bool(r.is_example),
    listed: r.listed === null || r.listed === undefined ? null : bool(r.listed),
    comingSoon: bool(r.coming_soon),
    futureVenture: bool(r.future_venture),
    commitmentMin: intOr(r.commitment_min),
    sortOrder: Number(r.sort_order ?? 0),
  }));
}

export interface RoleMarkRow {
  id: string;
  name: string;
  circleId: string | null;
  active: boolean;
  isExample: boolean;
  /** 0362: NULL reads as listed; only an explicit 0 hides. */
  listed: boolean | null;
  comingSoon: boolean;
  futureVenture: boolean;
  /** The crowdpool's own mark (this lane's migration): NULL or 0 is not marked. */
  crowdpoolListed: boolean;
}

/** Every role in the chart with the crowdpool's mark beside it, in the chart's order: the steward's toggle list. */
export async function rolesWithCrowdpoolMark(db: Db): Promise<RoleMarkRow[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, name, circle_id, active, is_example, listed, coming_soon, future_venture, crowdpool_listed FROM org_roles ORDER BY sort_order, name",
  );
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name ?? ""),
    circleId: r.circle_id ? String(r.circle_id) : null,
    active: bool(r.active),
    isExample: bool(r.is_example),
    listed: r.listed === null || r.listed === undefined ? null : bool(r.listed),
    comingSoon: bool(r.coming_soon),
    futureVenture: bool(r.future_venture),
    crowdpoolListed: bool(r.crowdpool_listed),
  }));
}

/** Mark or unmark one role for the crowdpool's library. True when the role exists. */
export async function setCrowdpoolListed(db: Db, roleId: string, listed: boolean): Promise<boolean> {
  const [r] = await db.query<ResultSetHeader>("UPDATE org_roles SET crowdpool_listed = ? WHERE id = ?", [listed ? 1 : 0, roleId]);
  if (Number(r.affectedRows ?? 0) > 0) return true;
  // A mark already as asked changes no row on a connection that counts changed rows only: ask whether the role exists.
  const [rows] = await db.query<RowDataPacket[]>("SELECT 1 FROM org_roles WHERE id = ? LIMIT 1", [roleId]);
  return rows.length > 0;
}

/** One role's name, or null when there is no such role. */
export async function roleNameOf(db: Db, roleId: string): Promise<string | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT name FROM org_roles WHERE id = ? LIMIT 1", [roleId]);
  return rows[0] ? String(rows[0].name ?? "") : null;
}

/** One role's published terms on offer (0256), as stored, or null. */
export async function roleTermsOfferOf(db: Db, roleId: string): Promise<unknown | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT terms_offer FROM org_roles WHERE id = ? LIMIT 1", [roleId]);
  if (!rows[0]) return null;
  const v = rows[0].terms_offer;
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }
  return v ?? null;
}
