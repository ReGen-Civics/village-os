/**
 * A ONE-SHOT FIXUP RUNS ONCE, OVER TWO REAL STARTS (server/lib/runOnce.ts).
 *
 * Boots the BUILT server on one scratch schema, stops it and boots it again. The first start runs the fixups and
 * records each. The second runs none of them and leaves the record as it was, which is what a deploy is: the same
 * village, a new process. Run `pnpm build` first. Skips loudly without TEST_DATABASE_URL.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { waitForHealth } from "./db/e2eBoot";
import { provisionTestDb, testDbConfigured, testPool, type TestDb, waitForPortFree } from "./db/testDb";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) console.warn("[runOnce boots] TEST_DATABASE_URL not set - DB-backed tests SKIPPED.");
const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs, not claimed here.
const PORT = 19852 + (process.pid % 8);

let testDb: TestDb | undefined;
let pool: Pool | undefined;
let dataDir = "";

/** One start of the built server, stopped again: the fixups its log says it ran. */
async function start(): Promise<string[]> {
  const logs: string[] = [];
  await waitForPortFree(PORT);
  const child = spawn(process.execPath, [DIST], {
    env: { ...process.env, NODE_ENV: "production", PORT: String(PORT), SCHEDULER_ENABLED: "0", DATA_DIR: dataDir, DATABASE_URL: testDb!.url, ADMIN_PASSWORD: "run-once", AUTH_TOKEN_SECRET: "run-once-e2e-token", ANTHROPIC_API_KEY: "", PLATFORM_ASSISTANT_KEY: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  try {
    await waitForHealth({ base: `http://localhost:${PORT}`, logs, child });
    // Some fixups run after the port is bound: wait until the log names nothing new for two seconds.
    for (let seen = -1, now = applied(logs).length; seen !== now; now = applied(logs).length) {
      seen = now;
      await new Promise((r) => setTimeout(r, 2000));
    }
    return applied(logs);
  } finally {
    const gone = new Promise((r) => child.once("exit", r));
    child.kill();
    await gone;
  }
}
const applied = (logs: string[]) => [...logs.join("").matchAll(/^\[MIGRATION\] applied (\S+)$/gm)].map((m) => m[1]);
const record = async (): Promise<string[]> => {
  const [rows] = await pool!.query<any[]>("SELECT value FROM app_config WHERE config_key = 'data-migrations'"); // module-review-ok: reading back the scratch schema this suite provisioned
  const v = rows[0]?.value;
  return (typeof v === "string" ? JSON.parse(v) : v)?.applied ?? [];
};

describe.skipIf(!DB_CONFIGURED)("the one-shot fixups over two starts of the built server", () => {
  beforeAll(async () => {
    if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before this test.`);
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-once-"));
    testDb = await provisionTestDb();
    pool = testPool(testDb, { connectionLimit: 2 });
  });
  afterAll(async () => {
    await pool?.end();
    await testDb?.drop();
    if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("runs them on the first start, and none of them on the second", async () => {
    const first = await start();
    expect(first.length, "the first start has fixups to run").toBeGreaterThan(30);
    const kept = await record();
    expect(kept).toEqual(expect.arrayContaining(first));
    expect(await start()).toEqual([]);
    expect(await record(), "and the record stands as it was").toEqual(kept);
  }, 180_000);
});
