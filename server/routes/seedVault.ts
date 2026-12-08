/**
 * THE SEED VAULT'S TWO DOORS (shared/seedVault.ts says what it is for).
 *
 *   POST /api/admin/backup/heartbeat   a backup job's note after a run, one per run
 *   GET  /api/admin/backup/seed-vault  the Host stone's read of those notes
 *
 * ── THE NOTE'S DOOR IS A TOKEN, THE SAME ONE THE UPLOADS EXPORT USES ──────────
 *
 * A backup job holds no admin session. It already holds `BACKUP_EXPORT_TOKEN`, because it fetches
 * the uploads archive with it, so the note is authenticated the same way and in the same constant
 * time compare: unset is 503 and says so, wrong is 401 and rate-limited. A village with no token
 * set has no backup job to hear from. No new secret, no new env var.
 *
 * The note is the smallest thing that proves a run happened: which copy, whether it kept its
 * seeds, whether the drill opened them, a few counts. `parseSeedVaultNote` refuses anything else
 * whole, so no data, path or secret can ride in on it.
 *
 * ── STORED IN ONE app_config DOCUMENT ────────────────────────────────────────
 *
 * Sixty notes per copy, newest first, in the `seed-vault` document. A note a night is a write a
 * night, so this needs no table and no migration. The document is read fresh on every request:
 * the job may reach a different instance from the one an admin reads.
 */
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import { markAdminGate } from "../lib/adminGate";
import { dbDocument } from "../repos/store-db";
import { SEED_VAULT_DOC_KEY, addSeedVaultNote, parseSeedVaultNote, seedVaultView, type SeedVaultDoc } from "../../shared/seedVault";
import { refuse } from "../lib/refuse";

type Deps = Pick<AppDeps, "isAdmin" | "getPool" | "overLimit" | "clientIp"> & {
  /** The constant-time compare the bootstrap door uses. */
  secretEquals(provided: string | undefined, expected: string): boolean;
};

export const BACKUP_TOKEN_HEADER = "x-backup-export-token";

/** The notes as stored, read fresh. */
export async function readSeedVault(pool: ReturnType<AppDeps["getPool"]>): Promise<SeedVaultDoc> {
  const doc = dbDocument<SeedVaultDoc>(pool, SEED_VAULT_DOC_KEY, {});
  await doc.load();
  return doc.get();
}

export function register(app: Express, deps: Deps): void {
  app.post("/api/admin/backup/heartbeat", async (req, res) => {
    // The gate is the token, not a session. It still has to say a gate ran.
    markAdminGate(req);
    const expected = String(process.env.BACKUP_EXPORT_TOKEN ?? "").trim();
    if (!expected) {
      return res.status(503).json({
        error:
          "This deployment has no BACKUP_EXPORT_TOKEN set, so there is nothing to authenticate a backup note against. " +
          "Set it in the environment, mirror it as the backup job's secret, and redeploy.",
      });
    }
    const offered = req.headers[BACKUP_TOKEN_HEADER];
    if (!deps.secretEquals(typeof offered === "string" ? offered : undefined, expected)) {
      if (await deps.overLimit(`backup-heartbeat:${deps.clientIp(req)}`, 10, 60 * 60 * 1000)) {
        return refuse(res, 429, "common.tooManyAttempts", "Too many attempts.");
      }
      return res.status(401).json({ error: "auth_required" });
    }
    const parsed = parseSeedVaultNote(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.reason });
    const pool = deps.getPool();
    const doc = dbDocument<SeedVaultDoc>(pool, SEED_VAULT_DOC_KEY, {});
    await doc.load();
    await doc.put(addSeedVaultNote(doc.get(), parsed.note));
    return res.status(204).end();
  });

  app.get("/api/admin/backup/seed-vault", async (req, res) => {
    if (!(await deps.isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const view = seedVaultView(await readSeedVault(deps.getPool()), new Date());
    res.setHeader("Cache-Control", "no-store");
    return res.json(view);
  });
}
