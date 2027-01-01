/**
 * What a person sent the village from an address, for the download of their own data: the applications and saved drafts, the
 * visits they entered with a name, and the roles they asked to hear about. An address is compared exactly
 * (./exactAddress.ts), and the caller hands in only the addresses the person proved (server/lib/provedAddresses.ts).
 * Their own words and nothing written about them: no review, no note on it, no key or code. Read-only.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";
import { openBodyOf } from "../../shared/openProposals";
import { addressIn, eachTwice, EMAIL_KEY_IN } from "./exactAddress";

const parsed = (v: unknown): unknown => {
  if (typeof v !== "string") return v ?? null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

export async function recordsAtAddresses(pool: Pool, emailKeys: readonly string[]): Promise<Record<string, unknown[]>> {
  const read = async (sql: string): Promise<RowDataPacket[]> => (await pool.query<RowDataPacket[]>(sql, eachTwice(emailKeys)))[0];
  const applications = await read(`SELECT id, name, email, status, body_json, created_at, decided_at FROM open_role_proposals WHERE ${EMAIL_KEY_IN} AND anonymised_at IS NULL ORDER BY created_at, id`);
  const drafts = await read(`SELECT id, role_id, email, body, step, created_at, updated_at FROM application_drafts WHERE ${addressIn("LOWER(TRIM(email))")} ORDER BY created_at, id`);
  return {
    applications: applications.map(({ body_json, ...r }) => {
      const { roles, why, aim, links, socials, about, references } = openBodyOf(parsed(body_json));
      return { ...r, roles, why, aim, links, socials, about, references };
    }),
    savedApplications: drafts.map((r) => ({ ...r, body: parsed(r.body) })),
    visits: await read(`SELECT name, email, whatsapp, link, interest, updates, locale, created_at, verified_at FROM portal_entries WHERE ${EMAIL_KEY_IN} ORDER BY created_at, id`),
    rolesAskedAbout: (await read(`SELECT whatsapp, role_ids, letters_consent, consent_at, created_at FROM role_waitlist WHERE ${EMAIL_KEY_IN} ORDER BY created_at, id`)).map((r) => ({ ...r, role_ids: parsed(r.role_ids) })),
  };
}
