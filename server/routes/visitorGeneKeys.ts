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
 * OPEN TO VISITORS ONLY AT `public` (the lead, 7 Dec 2026: "public = visitors" versus "members"). At `members` every
 * door here answers 401 auth_required, and at off or a preview the 404 a closed module gives, as requireModule
 * answers a request with no member (server/lib/visitorDoors.ts, requireVisitorModule).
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
import { requireVisitorModule } from "../lib/visitorDoors";
import { PLACES_FILE } from "./geneKeys";
import { refuse } from "../lib/refuse";

export interface VisitorGeneKeysContext {
  getPool(): Pool;
  now(): number;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  visitorOf(req: Request): Promise<{ emailKey: string } | null>;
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

  // Every door: open to visitors only while the module is public (server/lib/visitorDoors.ts), else 401 at members
  // and 404 at off or preview, before anything asks who the visitor is.
  const door = requireVisitorModule("gene-keys");

  /** The verified visitor; otherwise the 401 is already sent. */
  async function standing(req: Request, res: Response): Promise<{ emailKey: string } | null> {
    const v = await ctx.visitorOf(req);
    if (!v) {
      res.status(401).json(NOT_A_VISITOR);
      return null;
    }
    return v;
  }

  app.get("/api/visitor/me/gene-keys", door, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const v = await standing(req, res);
    if (!v) return;
    res.json({ geneKeys: await visitorGeneKeysAt(pool(), v.emailKey), fromApplication: await fromApplication(pool(), v.emailKey) });
  });

  app.put("/api/visitor/me/gene-keys", door, async (req, res) => {
    const v = await standing(req, res);
    if (!v) return;
    if (await ctx.overLimit(`visitor-gene-keys-save:${v.emailKey}`, SAVES_PER_HOUR, HOUR_MS)) {
      return refuse(res, 429, "common.lotSavesOneHourTry", "That is a lot of saves for one hour. Try again a little later.");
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

  app.delete("/api/visitor/me/gene-keys", door, async (req, res) => {
    const v = await standing(req, res);
    if (!v) return;
    res.json({ removed: await clearGeneKeysAt(pool(), v.emailKey, new Date(ctx.now())) });
  });

  /** The whole list, once per day per browser, as a member reads it: their search runs on their own device. */
  app.get("/api/visitor/me/gene-keys/places", door, async (req, res) => {
    const v = await standing(req, res);
    if (!v) return;
    if (places === null) {
      try {
        places = await fs.promises.readFile(PLACES_FILE, "utf8");
      } catch {
        return refuse(res, 503, "common.townListMissingBuild", "The town list is missing from this build.");
      }
    }
    res.setHeader("Cache-Control", `private, max-age=${PLACES_MAX_AGE_SECONDS}`);
    res.type("text/plain; charset=utf-8").send(places);
  });
}
