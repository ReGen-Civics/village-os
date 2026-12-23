/**
 * THE EMAIL LOOK, FROM THE SAVED SETTING TO THE MAIL THAT LEAVES: a real
 * schema, the real post office and a transport that records. No
 * TEST_DATABASE_URL and the suite skips (harness rule).
 */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { OutgoingEmail } from "../../../shared/comms/contracts";
import { HOUSE_MARK } from "../../../shared/comms/houseMail";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../../db/testDb";
import { writeConfigDocument } from "../../repos/appConfigDocs";
import { emailShell } from "../notify";
import { post, type PostOfficeDeps } from "./postOffice";
import type { TransportMessage } from "./transport";

let db: TestDb;
let pool: Pool;
const sent: TransportMessage[] = [];

const deps = (): PostOfficeDeps => ({
  getPool: () => pool,
  transport: {
    name: "recorder",
    async send(m) {
      sent.push(m);
      return { ok: true, providerId: `prov-${sent.length}` };
    },
  },
  sender: () => "Harbour <hello@harbour.example.test>",
  hasApiKey: () => true,
  origin: () => "https://harbour.example.test",
  mode: async () => ({ lifecycle: "public", paused: false, rehearsalTo: [] }),
  dial: () => 50,
});

const written = emailShell("Harbour", "<p>Your quest was accepted.</p>");
const email = (key: string): OutgoingEmail => ({
  idempotencyKey: key,
  kind: "essential",
  origin: "test",
  to: { email: "sam@example.test" },
  subject: "Quest accepted",
  html: written,
  text: "Your quest was accepted.",
  urgent: true,
});

describe.skipIf(!testDbConfigured())("the saved email look reaches the mail that leaves", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db);
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it("a village with no look sends exactly what the sender wrote", async () => {
    await writeConfigDocument(pool, "brand", { theme: {} });
    expect((await post(deps(), email("look-none"))).status).toBe("sent");
    expect(sent.at(-1)!.html).toBe(written);
  });

  it("a saved look dresses the next email, and switching it off undresses the one after", async () => {
    await writeConfigDocument(pool, "brand", { theme: { email: { on: true, band: "#14362b", footerLine: "By the water" } } });
    expect((await post(deps(), email("look-on"))).status).toBe("sent");
    const dressed = sent.at(-1)!;
    for (const s of [HOUSE_MARK, "#14362b", "By the water", "Your quest was accepted."]) expect(dressed.html).toContain(s);
    expect(dressed.text).toBe("Your quest was accepted.");

    await writeConfigDocument(pool, "brand", { theme: { email: { on: false, band: "#14362b" } } });
    expect((await post(deps(), email("look-off"))).status).toBe("sent");
    expect(sent.at(-1)!.html).toBe(written);
  });
});
