import { execFileSync } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool, RowDataPacket } from "mysql2/promise";
import { platformTemplate } from "../../../shared/comms/defaults/templates";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../../db/testDb";
import { appendTemplateVersions } from "../../repos/commsTemplates";
import { censusWords } from "./wordsCensus";
import { ensureAdopted, saveWords } from "./templates";

/**
 * THE COUNT, against a real scratch schema: the live rows a village holds, adopted through the real functions
 * (`ensureAdopted`, `saveWords`) and written the way an older adoption was, then counted by key and by state, with the
 * command line run against the same schema. Reads only.
 */
const configured = testDbConfigured();
const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

describe.skipIf(!configured)("the words census, against a village's rows", () => {
  let db: TestDb;
  let pool: Pool;
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("counts an empty village as all platform, then an adopted copy, an edit and an older adoption each in its own state", async () => {
    const empty = await censusWords(pool);
    expect(empty.rows).toBe(0);
    expect(empty.totals.platform).toBe(Object.keys(empty.byKey).length);

    // Turning a journey on adopts the default as it is today: unedited.
    expect(await ensureAdopted(pool, ["gathering.confirm"], null)).toEqual(["gathering.confirm"]);
    // A founder's edit: the default is adopted first, then the edit, both through the real function.
    await saveWords(pool, "gathering.reminder_day", { subject: "See you tomorrow", preheader: null, bodyMd: "Hi {{person.firstName}},\n\nSee you there." }, "user_placeholder");
    // An adoption of words the platform has since moved on from: a copy of an older default, no person behind it.
    const welcome = platformTemplate("member.welcome.day0")!;
    await appendTemplateVersions(pool, "member.welcome.day0", [
      { subject: "Welcome to {{village.name}}", preheader: null, bodyMd: "Hi {{person.firstName}},\n\nAn earlier wording.", layout: "plain", platformVersion: Math.max(1, welcome.version - 1), editedBy: null },
    ]);
    // A village's own key.
    await appendTemplateVersions(pool, "village.own.key", [{ subject: "Ours", preheader: null, bodyMd: "Ours.", layout: "plain", platformVersion: null, editedBy: "user_placeholder" }]);

    const census = await censusWords(pool);
    expect(census.byKey["gathering.confirm"]).toBe("unedited");
    expect(census.byKey["gathering.reminder_day"]).toBe("edited");
    expect(census.byKey["member.welcome.day0"]).toBe(welcome.version > 1 ? "adopted_older" : "edited");
    expect(census.byKey["village.own.key"]).toBe("no_default");
    expect(census.byKey["gathering.changed"]).toBe("platform");
    expect(census.rows).toBe(4);
    expect(census.totals.unedited).toBe(1);
    expect(census.totals.edited + census.totals.adopted_older).toBe(2);
    expect(census.totals.no_default).toBe(1);
  });

  it("writes nothing: the rows are the same after counting", async () => {
    const read = async () => {
      const [rows] = await pool.query<RowDataPacket[]>( // module-review-ok: reading back the scratch schema this suite provisioned
        "SELECT template_key, version, state, subject FROM comms_templates ORDER BY template_key, version",
      );
      return JSON.stringify(rows);
    };
    const before = await read();
    await censusWords(pool);
    expect(await read()).toBe(before);
  });

  it("the command line prints keys and counts for the same schema, and no email words", async () => {
    const out = execFileSync(process.execPath, ["--import", "tsx", path.join("scripts", "comms-words-census.ts"), "--json"], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: db.url },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const census = JSON.parse(out.slice(out.indexOf("{")));
    expect(census.byKey["gathering.confirm"]).toBe("unedited");
    expect(census.rows).toBe(4);
    expect(out).not.toContain("See you tomorrow");
    expect(out).not.toContain("earlier wording");
  });
});
