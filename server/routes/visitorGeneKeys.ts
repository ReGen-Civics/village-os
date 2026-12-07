/**
 * A VISITOR'S HUMAN DESIGN AND GENE KEYS (the lead, 7 Dec 2026, Q2: "giving them ability to do human design and
 * gene keys just like members can in their profile - just make this open for visitor accounts as well").
 * Registered by server/routes/visitorLook.ts, on the same `visitorOf`.
 *
 *   GET    /api/visitor/me/gene-keys          { geneKeys, fromApplication }: their lines, or null, and what they wrote
 *                                             about their Human Design in an application, offered as a reminder
 *   PUT    /api/visitor/me/gene-keys          a chart read in their browser, checked by the member's `parseSave`
 *   DELETE /api/visitor/me/gene-keys
 *   GET    /api/visitor/me/gene-keys/places   the birth-town list the form searches ON THE DEVICE
 *
 * OPEN TO VISITORS ONLY AT `public` (the lead, 7 Dec 2026: "public = visitors" versus "members"). At `members`,
 * off, or a preview only admins see, every door here answers the 404 a member's would for a closed module
 * (server/lib/modules.ts, requireModule).
 *
 * NO BIRTH DATA REACHES ANY OF THESE, as for a member (server/routes/geneKeys.ts). The chart is read from the sky in
 * the visitor's browser; a body carrying anything else is rebuilt from its 26 activations before it is stored.
 *
 * PRIVATE, ALWAYS. A visitor's lines are never shown to anyone: no read path exists for another person, no guide
 * reads them, and no card is drawn from them. The member's show-or-hide, Maia and complements choices are not
 * offered, because there is nobody to show them to. A promotion carries them over HIDDEN
 * (server/lib/carryVisitorLook.ts), and the new member chooses to show them on their own profile.
 */
import fs from "node:fs";
import type { Express, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import { analyse, chartProblems, GENE_KEYS_CALC_VERSION, profileOf, viewOf, type Chart, type GeneKeysView, type NatalSigns } from "../../shared/geneKeys";
import { openBodyOf } from "../../shared/openProposals";
import { parseSave } from "../lib/geneKeys";
import { applicationsAt } from "../repos/portalVisitors";
import { clearGeneKeysAt, lookAt, setGeneKeysAt } from "../repos/visitorLooks";
import { PLACES_FILE } from "./geneKeys";

export interface VisitorGeneKeysContext {
  getPool(): Pool;
  now(): number;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  visitorOf(req: Request): Promise<{ emailKey: string } | null>;
  /** Whether the module is open to visitors now (server/routes/visitorLook.ts, `openToVisitors`). */
  open(): boolean;
}

/** A visitor's own lines as their page reads them: the member's view, and nothing about showing them. */
export type VisitorGeneKeysView = GeneKeysView & { source: string | null; signs: NatalSigns; stale: boolean; savedAt: string };

const NOT_A_VISITOR = { error: "visitor_required", message: "Sign in with your email first: we send a code to it." };
const HOUR_MS = 60 * 60 * 1000;
/** Saves one visitor may make in an hour: the member's figure. Trying a few birth times is ten. */
const SAVES_PER_HOUR = 30;
const PLACES_MAX_AGE_SECONDS = 86400;

/** Their saved lines, or null; a stored chart is trusted only after the checks a save runs. */
export async function visitorGeneKeysAt(pool: Pool, emailKey: string): Promise<VisitorGeneKeysView | null> {
  const gk = (await lookAt(pool, emailKey))?.gk;
  if (!gk || chartProblems(gk.chart).length) return null;
  return {
    ...viewOf(gk.chart as Chart),
    source: gk.source,
    signs: { sun: gk.sun, moon: gk.moon, rising: gk.rising },
    stale: (gk.calcVersion ?? 0) < GENE_KEYS_CALC_VERSION,
    savedAt: gk.savedAt.toISOString(),
  };
}

/** The newest words they wrote about their Human Design, Gene Keys or ways of working in an application, or null. */
async function fromApplication(pool: Pool, emailKey: string): Promise<string | null> {
  for (const a of await applicationsAt(pool, emailKey)) {
    const words = String(openBodyOf(a.body).selfKnowledge ?? "").trim();
    if (words) return words;
  }
  return null;
}

export function registerVisitorGeneKeys(app: Express, ctx: VisitorGeneKeysContext): void {
  const pool = () => ctx.getPool();
  let places: string | null = null;

  /** The visitor, while the module is open to them; otherwise the answer is already sent. */
  async function standing(req: Request, res: Response): Promise<{ emailKey: string } | null> {
    // The member's own 404 for a closed module: existence is hidden.
    if (!ctx.open()) {
      res.status(404).json({ error: "module_disabled", module: "gene-keys" });
      return null;
    }
    const v = await ctx.visitorOf(req);
    if (!v) {
      res.status(401).json(NOT_A_VISITOR);
      return null;
    }
    return v;
  }

  app.get("/api/visitor/me/gene-keys", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const v = await standing(req, res);
    if (!v) return;
    res.json({ geneKeys: await visitorGeneKeysAt(pool(), v.emailKey), fromApplication: await fromApplication(pool(), v.emailKey) });
  });

  app.put("/api/visitor/me/gene-keys", async (req, res) => {
    const v = await standing(req, res);
    if (!v) return;
    if (await ctx.overLimit(`visitor-gene-keys-save:${v.emailKey}`, SAVES_PER_HOUR, HOUR_MS)) {
      return res.status(429).json({ error: "That is a lot of saves for one hour. Try again a little later." });
    }
    // The member's own check: the chart is rebuilt from its 26 activations, and nothing else in the body is kept.
    const save = parseSave(req.body);
    if (!save.ok) return res.status(400).json({ error: save.problem });
    const design = analyse(save.chart);
    await setGeneKeysAt(
      pool(),
      v.emailKey,
      { chart: save.chart, profile: profileOf(save.chart), hdType: design.type, hdAuthority: design.authority, source: save.source, calcVersion: GENE_KEYS_CALC_VERSION, signs: save.signs },
      new Date(ctx.now()),
    );
    res.json({ geneKeys: await visitorGeneKeysAt(pool(), v.emailKey) });
  });

  app.delete("/api/visitor/me/gene-keys", async (req, res) => {
    const v = await standing(req, res);
    if (!v) return;
    res.json({ removed: await clearGeneKeysAt(pool(), v.emailKey, new Date(ctx.now())) });
  });

  /** The whole list, once per day per browser, as a member reads it: their search runs on their own device. */
  app.get("/api/visitor/me/gene-keys/places", async (req, res) => {
    const v = await standing(req, res);
    if (!v) return;
    if (places === null) {
      try {
        places = await fs.promises.readFile(PLACES_FILE, "utf8");
      } catch {
        return res.status(503).json({ error: "The town list is missing from this build." });
      }
    }
    res.setHeader("Cache-Control", `private, max-age=${PLACES_MAX_AGE_SECONDS}`);
    res.type("text/plain; charset=utf-8").send(places);
  });
}
