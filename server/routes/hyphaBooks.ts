/**
 * THE DOORS TO THE SEALED BOOKS AND TO THE SIGNALS (0483). The rules are in
 * server/lib/hypha/seal.ts and server/lib/hypha/signals.ts.
 *
 * A member's doors:
 *   GET  /api/hypha/books/me                    how many sealed moons hold lines of theirs
 *   GET  /api/hypha/books/me/lines              those lines, with what their browser needs to check them
 * The stewards':
 *   GET  /api/admin/hypha/books                 every seal, and the line to put on Hypha
 *   GET  /api/admin/hypha/books/check           every seal against the ledger as it stands now
 *   GET  /api/admin/hypha/books/:id/file        the sealed file
 *   POST /api/admin/hypha/books/run             seal what is closed and not sealed yet
 *   POST /api/admin/hypha/books/:id/published   which agreement on Hypha carries a seal
 *   GET  /api/admin/hypha/signals               what was sent, what waits, and what would not go
 *   POST /api/admin/hypha/signals/:id/again     try one that gave up
 *   job  hypha-seal                             every hour
 *   job  hypha-signals                          every five minutes
 *
 * ABOVE THE MODULE'S GATE. What is sealed stays sealed: with the module off a member can still check
 * their lines and a steward can still read and check the files. Only new seals and signals stop.
 *
 * WRITING needs `token.mint`, like every other write about this village's ledger and Hypha.
 */
import type { Express } from "express";
import { LIFECYCLE_RANK } from "../../shared/modules";
import { readLine, sealWords } from "../../shared/hyphaSeal";
import type { AppDeps } from "../lib/appDeps";
import { recordEvent } from "../lib/events";
import { checkBooks, myLines, sealFinishedMoons, sealOn, sealedFile, sealedMoonsOf } from "../lib/hypha/seal";
import { adminSignals, runSignals, trySignalAgain, type SignalDeps } from "../lib/hypha/signals";
import { tokenDef } from "../lib/ledger";
import { effectiveLifecycle } from "../lib/modules";
import { refuse } from "../lib/refuse";
import { rosterOf } from "../lib/saberraOutbox";
import { registerJob } from "../lib/scheduler";
import { secretValue } from "../lib/secrets";
import { guardedFetch } from "../lib/toolcheck";
import * as books from "../repos/hyphaBooks";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "guardCapability" | "isAdmin" | "mayStillSee" | "members" | "notifyAdmins" | "overLimit" | "seasonState"> & {
  origin: () => string;
  /** Put a seal among what the stewards carry to Hypha, while decisions live in both places (server/lib/hypha/decisions.ts). */
  recordSeal: (seal: { id: string; moon: string; until: string; seal: string }) => Promise<void>;
  /** The space's key for signals, or "" when there is none. A test hands in its own. The server reads the one the village stored. */
  signalKey?: () => string;
  /** A test hands in its own. The server uses the guarded one. */
  fetch?: SignalDeps["fetch"];
};

const HOUR = 60 * 60 * 1000;
const REF_CAP = 300;

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, guardCapability, isAdmin, mayStillSee, members, notifyAdmins, overLimit } = deps;
  const signalKey = deps.signalKey ?? (() => secretValue("hypha_space_key") ?? "");
  const moduleOn = () => effectiveLifecycle("hypha") !== "off";
  const mayLook = async (req: Parameters<AppDeps["isAdmin"]>[0]) => (await isAdmin(req)) || (await mayStillSee(req, "token.mint"));
  const note = (by: string | null, what: string, ref: string) =>
    recordEvent(getPool(), { kind: "audit", text: `hypha-books:${what}`, actorUserId: by, entityType: "hypha_seal", entityRef: ref, audience: "admin" });

  // ── A member's ───────────────────────────────────────────────────────────

  app.get("/api/hypha/books/me", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    res.json({ moons: await sealedMoonsOf(getPool(), String(user.id)) });
  });

  app.get("/api/hypha/books/me/lines", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`hypha-books:${user.id}`, 30, HOUR)) {
      return refuse(res, 429, "hypha.manyBookChecks", "You have checked your lines many times this hour. Try again later");
    }
    const mine = await myLines(getPool(), String(user.id));
    // What to call each token and how it counts, for the page. The sealed lines hold neither.
    const tokens: Record<string, { name: string; decimals: number }> = {};
    for (const line of mine.moons.flatMap((m) => m.lines)) {
      const slug = readLine(line.line)?.token;
      const def = slug && !tokens[slug] ? tokenDef(slug) : undefined;
      if (slug && def) tokens[slug] = { name: def.name, decimals: def.decimals };
    }
    res.json({ ...mine, tokens });
  });

  // ── The stewards': books ─────────────────────────────────────────────────

  app.get("/api/admin/hypha/books", async (req, res) => {
    if (!(await mayLook(req))) return res.status(401).json({ error: "auth_required" });
    const seals = await books.allSeals(getPool());
    res.json({
      on: sealOn(),
      moduleOn: moduleOn(),
      seals: seals.reverse().map((s) => ({ id: s.id, moon: s.moon, until: new Date(s.until).toISOString(), rows: s.rows, seal: s.seal, words: sealWords(s.moon, s.seal), publishedRef: s.publishedRef })),
    });
  });

  app.get("/api/admin/hypha/books/check", async (req, res) => {
    if (!(await mayLook(req))) return res.status(401).json({ error: "auth_required" });
    res.json(await checkBooks(getPool()));
  });

  app.get("/api/admin/hypha/books/:id/file", async (req, res) => {
    if (!(await mayLook(req))) return res.status(401).json({ error: "auth_required" });
    const file = await sealedFile(getPool(), String(req.params.id));
    if (!file) return refuse(res, 404, "hypha.noSuchSeal", "There is no such sealed moon");
    res.json(file);
  });

  app.post("/api/admin/hypha/books/run", async (req, res) => {
    if (!(await guardCapability(req, res, "token.mint"))) return;
    if (!moduleOn() || !sealOn()) return refuse(res, 409, "hypha.sealOff", "Switch the sealed books on first");
    const made = await seal((await authedUser(req))?.id ?? null);
    res.json({ success: true, sealed: made.length });
  });

  app.post("/api/admin/hypha/books/:id/published", async (req, res) => {
    if (!(await guardCapability(req, res, "token.mint"))) return;
    const ref = String(req.body?.ref ?? "").trim();
    const found = await books.sealById(getPool(), String(req.params.id));
    if (!found) return refuse(res, 404, "hypha.noSuchSeal", "There is no such sealed moon");
    // A proposal's number, or a link a member can open. Nothing else is ever drawn as one.
    if (ref && (ref.length > REF_CAP || !/^([1-9][0-9]{0,29}|https:\/\/[^\s"'<>]+)$/.test(ref))) {
      return refuse(res, 400, "hypha.sealRefShape", "Give the agreement's number on Hypha, or its link");
    }
    await books.setPublished(getPool(), found.id, ref || null);
    await note((await authedUser(req))?.id ?? null, ref ? "published" : "published-taken-back", found.id);
    res.json({ success: true });
  });

  /** Seal what is closed, then say so if what was sealed before no longer matches the ledger. */
  async function seal(by: string | null) {
    const made = await sealFinishedMoons(getPool());
    for (const s of made) await note(by, `sealed:${s.moon}:rows:${s.rows}:late:${s.late}`, s.id);
    if (made.length) {
      const check = await checkBooks(getPool());
      if (!check.ok) {
        await note(null, `changed-after-sealing:${check.moons.filter((m) => m.file.length || m.changed.length || m.missing.length).map((m) => m.moon).join(",").slice(0, 300)}`, made[made.length - 1].id);
        await notifyAdmins("governance", "The ledger no longer matches a sealed moon. Someone needs to look", `hypha-books:changed:${made[made.length - 1].id}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaBooksChanged", params: {} } });
      }
    }
    await recordSeals(made.map((s) => s.id));
    return made;
  }

  /** The new seals, and the newest whatever run made it, so a record one run did not finish is written by the next. */
  async function recordSeals(made: readonly string[]): Promise<void> {
    const all = await books.allSeals(getPool());
    for (const s of all) {
      if (s.publishedRef || (!made.includes(s.id) && s !== all[all.length - 1])) continue;
      await deps.recordSeal({ id: s.id, moon: s.moon, until: new Date(s.until).toISOString(), seal: s.seal });
    }
  }

  // ── The stewards': signals ───────────────────────────────────────────────

  app.get("/api/admin/hypha/signals", async (req, res) => {
    if (!(await mayLook(req))) return res.status(401).json({ error: "auth_required" });
    res.json(await adminSignals(getPool(), { moduleOn: moduleOn(), hasKey: !!signalKey() }));
  });

  app.post("/api/admin/hypha/signals/:id/again", async (req, res) => {
    if (!(await guardCapability(req, res, "token.mint"))) return;
    const id = String(req.params.id);
    if (!(await trySignalAgain(getPool(), id))) return refuse(res, 404, "hypha.noSuchSignal", "That signal is not one that gave up");
    await recordEvent(getPool(), { kind: "audit", text: "hypha-signals:again", actorUserId: (await authedUser(req))?.id ?? null, entityType: "hypha_signal", entityRef: id, audience: "admin" });
    res.json({ success: true });
  });

  // ── The jobs ─────────────────────────────────────────────────────────────

  /* A person or a vote closed the moon. This writes down what that settled, and moves no value. */
  registerJob("hypha-seal", HOUR, async () => {
    if (!moduleOn() || !sealOn()) return undefined;
    const made = await seal(null);
    return made.length ? `${made.length} moon(s) sealed` : undefined;
  });

  registerJob("hypha-signals", 5 * 60 * 1000, async () => {
    const run = await runSignals({
      pool: getPool(),
      moduleOn: LIFECYCLE_RANK[effectiveLifecycle("hypha")] >= LIFECYCLE_RANK.members,
      key: signalKey,
      roster: async () => rosterOf(await members.all()),
      season: () => deps.seasonState().current,
      origin: deps.origin,
      fetch: deps.fetch ?? guardedFetch,
    });
    if (run?.tell) {
      await notifyAdmins("governance", "Signals are not reaching Hypha. Someone needs to look", `hypha-signals:${new Date().toISOString().slice(0, 10)}`, "/modules/hypha", undefined, { words: { key: "alert.hyphaSignalsStopped", params: {} } });
    }
    return run && (run.sent || run.failed) ? `${run.sent} sent, ${run.failed} not taken` : undefined;
  });
}

/** The card for the signals key under Admin, Integrations. */
export const HYPHA_SPACE_KEY_CARD = {
  key: "hypha_space_key" as const,
  title: "Hypha signals",
  unlocks:
    "Lets the village post short notes on its space's Signals board on Hypha, once signals are switched on for the Hypha module. Each note says that something happened, never a member's name or an amount. The key works for one space and can move nothing.",
  getAt: "Ask Hypha for an API key for your space with signals:write only. They show it once",
  placeholder: "hyk_...",
};
