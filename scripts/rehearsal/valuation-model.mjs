/**
 * THE REHEARSAL'S VALUATION MODEL, saved on its scratch schema by the app's own `saveModelVersion`
 * (server/lib/valuationStore.ts). No route saves a model (the pack's README, section 10 step 4), and cash Voice waits
 * at `none` until a village has one (K25), so the stand-up saves the pack's `valuationModel` before any cash is
 * recorded.
 *
 * It runs in a CHILD PROCESS whose DATABASE_URL is the scratch schema and whose TEST_DATABASE_URL is empty. Importing
 * valuationStore.ts brings the ledger and the variables with it, and nothing on that path may find any other
 * database: dotenv never overrides a variable that is already set, so even a module that loads `.env` still sees the
 * scratch schema. The guard holds the URL to this machine and the rehearsal's prefix on both sides of the spawn.
 */
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assertScratchDb } from "./guard.mjs";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const SELF = fileURLToPath(import.meta.url);

/** The scratch URL split into the server (no schema) and the schema, for the guard. */
export function splitSchemaUrl(url) {
  const u = new URL(url);
  const schema = decodeURIComponent(u.pathname.replace(/^\//, ""));
  u.pathname = "";
  return { server: u.toString().replace(/\/$/, ""), schema };
}

/**
 * Save `model` as the scratch village's next version. Answers `{ ok: true, version, stored }` (the row read back),
 * or `{ ok: false, problems }` with `saveModelVersion`'s own reasons, or the child's error.
 */
export async function saveModelOnScratch({ server, schema, model, actorId, note = "rehearsal" }) {
  assertScratchDb(server, schema);
  const env = { ...process.env, DATABASE_URL: `${server}/${schema}`, TEST_DATABASE_URL: "", REHEARSAL_MODEL: JSON.stringify({ model, actorId, note }) };
  const child = spawn(process.execPath, ["--import", "tsx", SELF, "--save"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let out = "";
  let err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  const code = await new Promise((resolve) => child.on("close", resolve));
  const last = out.trim().split(/\r?\n/).pop() ?? "";
  try {
    return JSON.parse(last);
  } catch {
    return { ok: false, problems: [`the save child exited ${code}: ${(err || out).trim().slice(-400)}`] };
  }
}

async function saveHere() {
  const { server, schema } = splitSchemaUrl(process.env.DATABASE_URL ?? "");
  assertScratchDb(server, schema);
  const { model, actorId, note } = JSON.parse(process.env.REHEARSAL_MODEL ?? "{}");
  const mysql = (await import("mysql2/promise")).default;
  const pool = mysql.createPool({ uri: `${server}/${schema}`, connectionLimit: 1 });
  try {
    const { saveModelVersion } = await import("../../server/lib/valuationStore.ts");
    const saved = await saveModelVersion(pool, model, { door: "version", actorId: actorId ?? null, note });
    if (!saved.ok) return saved;
    const [rows] = await pool.query("SELECT version, door, actor_id, note, body_json FROM valuation_models ORDER BY version DESC LIMIT 1");
    const row = rows[0] ?? null;
    const body = row ? (typeof row.body_json === "string" ? JSON.parse(row.body_json) : row.body_json) : null;
    return { ok: true, version: saved.version, stored: row ? { version: Number(row.version), door: row.door, actorId: row.actor_id, note: row.note, currency: body?.currency ?? null, voicePerUnit: body?.voicePerUnit ?? null } : null };
  } finally {
    await pool.end();
  }
}

if (process.argv[2] === "--save" && path.resolve(process.argv[1] ?? "") === SELF) {
  saveHere().then(
    (r) => {
      process.stdout.write(`\n${JSON.stringify(r)}\n`);
      process.exit(0);
    },
    (e) => {
      process.stdout.write(`\n${JSON.stringify({ ok: false, problems: [String(e?.message ?? e)] })}\n`);
      process.exit(1);
    },
  );
}
