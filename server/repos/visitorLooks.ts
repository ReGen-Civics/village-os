/**
 * A visitor's look, the SQL (migration 0459; the contract is shared/visitorLook.ts, the routes
 * server/routes/visitorLook.ts). Every read and write is keyed by the verified address's `email_key`,
 * which the route takes from the device's own verified entry and never from a request body.
 */
import crypto from "node:crypto";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { rootsFrom, type VisitorRoot } from "../../shared/visitorLook";
import { EMAIL_KEY_IS, onePerAddress, twice } from "./exactAddress";

export interface VisitorLookRow {
  bio: string | null;
  photo: string | null;
  roots: VisitorRoot[];
  gk: {
    chart: unknown;
    profile: string | null;
    hdType: string | null;
    hdAuthority: string | null;
    source: string | null;
    calcVersion: number | null;
    sun: number | null;
    moon: number | null;
    rising: number | null;
    savedAt: Date;
  } | null;
}

const newId = () => `pvl-${crypto.randomBytes(10).toString("hex")}`;

function chartFrom(raw: unknown): unknown {
  if (typeof raw !== "string") return raw ?? null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const numOrNull = (v: unknown): number | null => (v == null ? null : Number(v));

/** The look at an address, or null when they never saved one. */
export async function lookAt(db: Pool, emailKey: string): Promise<VisitorLookRow | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT * FROM portal_visitor_looks WHERE ${EMAIL_KEY_IS} LIMIT 1`, twice(emailKey));
  const r = rows[0];
  if (!r) return null;
  return {
    bio: r.bio == null ? null : String(r.bio),
    photo: r.photo == null ? null : String(r.photo),
    roots: rootsFrom(r.characters),
    gk:
      r.gk_chart != null && r.gk_saved_at != null
        ? {
            chart: chartFrom(r.gk_chart),
            profile: r.gk_profile == null ? null : String(r.gk_profile),
            hdType: r.gk_hd_type == null ? null : String(r.gk_hd_type),
            hdAuthority: r.gk_hd_authority == null ? null : String(r.gk_hd_authority),
            source: r.gk_source == null ? null : String(r.gk_source),
            calcVersion: numOrNull(r.gk_calc_version),
            sun: numOrNull(r.gk_sun),
            moon: numOrNull(r.gk_moon),
            rising: numOrNull(r.gk_rising),
            savedAt: new Date(r.gk_saved_at),
          }
        : null,
  };
}

/** Make the row if it is missing; every write below goes through it. */
async function ensure(db: Pool, emailKey: string, at: Date): Promise<void> {
  await onePerAddress(
    emailKey,
    () => lookAt(db, emailKey),
    (key) => db.query("INSERT INTO portal_visitor_looks (id, email_key, created_at, updated_at) VALUES (?, ?, ?, ?)", [newId(), key, at, at]),
  );
}

export async function setBio(db: Pool, emailKey: string, bio: string | null, at: Date): Promise<void> {
  await ensure(db, emailKey, at);
  await db.query(`UPDATE portal_visitor_looks SET bio = ?, updated_at = ? WHERE ${EMAIL_KEY_IS}`, [bio, at, ...twice(emailKey)]);
}

/** Point the look at a new photo (or none); answers the file it pointed at before, for the caller to unlink. */
export async function setPhoto(db: Pool, emailKey: string, fileName: string | null, at: Date): Promise<string | null> {
  await ensure(db, emailKey, at);
  const before = (await lookAt(db, emailKey))?.photo ?? null;
  await db.query(`UPDATE portal_visitor_looks SET photo = ?, updated_at = ? WHERE ${EMAIL_KEY_IS}`, [fileName, at, ...twice(emailKey)]);
  return before;
}

export async function setRoots(db: Pool, emailKey: string, roots: VisitorRoot[], at: Date): Promise<void> {
  await ensure(db, emailKey, at);
  await db.query(`UPDATE portal_visitor_looks SET characters = ?, updated_at = ? WHERE ${EMAIL_KEY_IS}`, [JSON.stringify(rootsFrom(roots)), at, ...twice(emailKey)]);
}

/** Remove the look at an address; answers the photo file it held, for the caller to unlink. */
export async function deleteLookAt(db: Pool, emailKey: string): Promise<{ removed: boolean; photo: string | null }> {
  const photo = (await lookAt(db, emailKey))?.photo ?? null;
  const [res]: any = await db.query(`DELETE FROM portal_visitor_looks WHERE ${EMAIL_KEY_IS}`, twice(emailKey));
  return { removed: Number(res?.affectedRows ?? 0) > 0, photo };
}

/** The look lets go of its photo without unlinking it: a promotion has made the file the member's own portrait. */
export async function releasePhoto(db: Pool, emailKey: string): Promise<void> {
  await db.query(`UPDATE portal_visitor_looks SET photo = NULL WHERE ${EMAIL_KEY_IS}`, twice(emailKey));
}

/** Whether a class is one of this village's own (the `archetypes` rows), as a member's pick is checked. */
export async function isVillageArchetype(db: Pool, villageId: string, key: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT 1 FROM `archetypes` WHERE `village_id` = ? AND `key` = ? LIMIT 1", [villageId, key]);
  return rows.length > 0;
}

/** What a visitor's Gene Keys save keeps: the chart and what member_gene_keys keeps beside it. Never a birth detail. */
export interface VisitorGeneKeysWrite {
  chart: unknown;
  profile: string;
  hdType: string;
  hdAuthority: string;
  source: string;
  calcVersion: number;
  signs: { sun: number | null; moon: number | null; rising: number | null };
}

export async function setGeneKeysAt(db: Pool, emailKey: string, w: VisitorGeneKeysWrite, at: Date): Promise<void> {
  await ensure(db, emailKey, at);
  await db.query(
    "UPDATE portal_visitor_looks SET gk_chart = ?, gk_profile = ?, gk_hd_type = ?, gk_hd_authority = ?, gk_source = ?, gk_calc_version = ?, " +
      `gk_sun = ?, gk_moon = ?, gk_rising = ?, gk_saved_at = ?, updated_at = ? WHERE ${EMAIL_KEY_IS}`,
    [JSON.stringify(w.chart), w.profile, w.hdType, w.hdAuthority, w.source, w.calcVersion, w.signs.sun, w.signs.moon, w.signs.rising, at, at, ...twice(emailKey)],
  );
}

/** Remove their Gene Keys and keep the rest of the look. True when there were any. */
export async function clearGeneKeysAt(db: Pool, emailKey: string, at: Date): Promise<boolean> {
  const [res]: any = await db.query(
    "UPDATE portal_visitor_looks SET gk_chart = NULL, gk_profile = NULL, gk_hd_type = NULL, gk_hd_authority = NULL, gk_source = NULL, gk_calc_version = NULL, " +
      `gk_sun = NULL, gk_moon = NULL, gk_rising = NULL, gk_saved_at = NULL, updated_at = ? WHERE ${EMAIL_KEY_IS} AND gk_saved_at IS NOT NULL`,
    [at, ...twice(emailKey)],
  );
  return Number(res?.affectedRows ?? 0) > 0;
}
