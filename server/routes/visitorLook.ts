/**
 * A VISITOR'S LOOK: THE ROUTES (the contract is shared/visitorLook.ts, the SQL server/repos/visitorLooks.ts
 * and migration 0459). Registered by server/routes/visitorProfile.ts, which hands over its own `visitorOf`,
 * so every door here answers to the device's own verified entry and to nothing a request body says.
 *
 *   GET    /api/visitor/me/look                         the look (shared/visitorLook.ts, VisitorLook)
 *   PATCH  /api/visitor/me/look              { bio }     a few words about them, or null
 *   POST   /api/visitor/me/photo             multipart `photo`, as a member's portrait upload
 *   DELETE /api/visitor/me/photo
 *   GET    /api/visitor/me/characters                    { party }, the shape `/api/me/characters` answers
 *   POST   /api/visitor/me/characters        { archetypeKey, presentation, tone, primary? }
 *   POST   /api/visitor/me/characters/:id/primary
 *   DELETE /api/visitor/me/characters/:id
 *   ...and /api/visitor/me/gene-keys, in server/routes/visitorGeneKeys.ts
 *
 * The four character doors answer exactly as a member's do, so client/src/pages/Characters.tsx serves a
 * visitor by changing its base path and nothing else.
 *
 * NOTHING HERE TOUCHES AN ACCOUNT. No users row is read or written, no member route reads a look, and the
 * look grants nothing: no seat, no vote, no stage, no power (server/routes/visitorLook.test.ts holds that).
 */
import fs from "node:fs";
import path from "node:path";
import type { Express, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import multer from "multer";
import {
  archetypeOfRootId, cleanVisitorBio, isVisitorPresentation, isVisitorTone, visitorRootId, VISITOR_ROOTS_MAX,
  type VisitorLook, type VisitorRoot,
} from "../../shared/visitorLook";
import { avatarFor } from "../lib/characters";
import { ACCEPTED_PORTRAIT_TYPES, isPortraitMimeType, MAX_PORTRAIT_BYTES, portraitUrl, writePortrait } from "../lib/characterPortraits";
import { villageId } from "../lib/economy";
import { CarriesLocationData, LocationDataSurvived } from "../lib/uploads";
import { openToVisitors, requireVisitorModule } from "../lib/visitorDoors";
import { registerVisitorGeneKeys } from "./visitorGeneKeys";
import { deleteLookAt, isVillageArchetype, lookAt, setBio, setPhoto, setRoots, type VisitorLookRow } from "../repos/visitorLooks";
import { refuse } from "../lib/refuse";

export interface VisitorLookContext {
  getPool(): Pool;
  now(): number;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  /** The uploads volume, as a member's portrait is written to it. */
  uploadsDir: string;
  /** The verified visitor behind this device, or null (server/routes/visitorProfile.ts). */
  visitorOf(req: Request): Promise<{ entryId: string; emailKey: string } | null>;
}

const NOT_A_VISITOR = { error: "visitor_required", message: "Sign in with your email first: we send a code to it." };
const HOUR_MS = 60 * 60 * 1000;
/** Photos one visitor may send in an hour. Each is a decode and an encode. */
const PHOTOS_PER_HOUR = 20;

/**
 * The uploads volume, set when the routes register, so the visit's erasure (server/lib/forgetVisitorAddress.ts)
 * unlinks the photo without being handed a directory by each caller.
 */
let registeredUploadsDir: string | undefined;

function forgetFile(uploadsDir: string | undefined, fileName: string | null | undefined): void {
  const name = String(fileName ?? "").trim();
  if (!uploadsDir || !name || name.includes("/") || name.includes("\\") || name.includes("..")) return;
  try {
    fs.unlinkSync(path.join(uploadsDir, name));
  } catch {
    /* already gone, or never written */
  }
}

/** The look at an address goes, with its photo's file. True when there was one. Both delete paths call it. */
export async function forgetLookAt(pool: Pool, emailKey: string, uploadsDir = registeredUploadsDir): Promise<boolean> {
  const { removed, photo } = await deleteLookAt(pool, emailKey);
  forgetFile(uploadsDir, photo);
  return removed;
}

/** The look as its owner reads it. */
export function lookView(row: VisitorLookRow | null): VisitorLook {
  const geneKeysOn = openToVisitors("gene-keys");
  return {
    bio: row?.bio ?? null,
    photo: portraitUrl(row?.photo ?? null),
    roots: row?.roots ?? [],
    geneKeysOn,
    geneKeys:
      geneKeysOn && row?.gk
        ? { profile: row.gk.profile, hdType: row.gk.hdType, hdAuthority: row.gk.hdAuthority, savedAt: row.gk.savedAt.toISOString() }
        : null,
  };
}

/** A visitor's roots in the shape a member's party takes (server/lib/characters.ts, PlayerCharacter). */
export function partyOf(roots: VisitorRoot[], photo: string | null) {
  return roots.map((r, i) => {
    const stock = avatarFor(r.archetypeKey, r.presentation, r.tone);
    // Their photo stands for the lead, as a member's own portrait does for its class.
    const own = i === 0 ? portraitUrl(photo) : null;
    return {
      id: visitorRootId(r.archetypeKey),
      archetypeKey: r.archetypeKey,
      presentation: r.presentation,
      tone: r.tone,
      avatar: own ?? stock,
      stockAvatar: stock,
      portrait: own ? { source: "uploaded" as const, published: false } : null,
      isPrimary: i === 0,
      chosenAt: null,
    };
  });
}

export function registerVisitorLook(app: Express, ctx: VisitorLookContext): void {
  const pool = () => ctx.getPool();
  registeredUploadsDir = ctx.uploadsDir;
  // A visitor's look, roots and photo are the member's Profile section (the core profiles module, always public);
  // every door goes through the one visitor check all the same (server/lib/visitorDoors.ts).
  const profileDoor = requireVisitorModule("profiles");
  // Human Design and Gene Keys: open to visitors only while that module is public (server/routes/visitorGeneKeys.ts).
  registerVisitorGeneKeys(app, { getPool: ctx.getPool, now: ctx.now, overLimit: ctx.overLimit, visitorOf: ctx.visitorOf });

  /** The visitor, or a 401 already sent. */
  async function visitor(req: Request, res: Response): Promise<{ emailKey: string } | null> {
    const v = await ctx.visitorOf(req);
    if (!v) {
      res.status(401).json(NOT_A_VISITOR);
      return null;
    }
    return v;
  }

  const rootsOf = async (emailKey: string) => {
    const row = await lookAt(pool(), emailKey);
    return { roots: row?.roots ?? [], photo: row?.photo ?? null };
  };

  app.get("/api/visitor/me/look", profileDoor, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const v = await visitor(req, res);
    if (!v) return;
    res.json({ look: lookView(await lookAt(pool(), v.emailKey)) });
  });

  app.patch("/api/visitor/me/look", profileDoor, async (req, res) => {
    const v = await visitor(req, res);
    if (!v) return;
    const bio = cleanVisitorBio(req.body?.bio);
    if (bio === false) return res.status(400).json({ error: "invalid", field: "bio", message: "Keep it to a thousand characters or fewer." });
    await setBio(pool(), v.emailKey, bio, new Date(ctx.now()));
    res.json({ look: lookView(await lookAt(pool(), v.emailKey)) });
  });

  app.post("/api/visitor/me/photo", profileDoor, async (req, res) => {
    const v = await visitor(req, res);
    if (!v) return;
    if (await ctx.overLimit(`visitor-photo:${v.emailKey}`, PHOTOS_PER_HOUR, HOUR_MS)) {
      return res.status(429).json({ error: "rate_limited", message: "That is a lot of photos for one hour. Try again a little later." });
    }
    const parse = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: MAX_PORTRAIT_BYTES, files: 1 },
      fileFilter: (_r, file, cb) => {
        if (isPortraitMimeType(file.mimetype)) cb(null, true);
        else cb(new Error(`Send a ${ACCEPTED_PORTRAIT_TYPES} picture.`));
      },
    }).single("photo");
    parse(req as any, res as any, async (err: any) => {
      if (err) {
        const tooBig = String(err?.code ?? "") === "LIMIT_FILE_SIZE";
        return res.status(400).json({
          error: tooBig ? `That picture is over ${Math.round(MAX_PORTRAIT_BYTES / (1024 * 1024))} MB. Send a smaller one.` : String(err?.message ?? "That file did not arrive."),
        });
      }
      const file = (req as any).file;
      if (!file?.buffer?.length) return refuse(res, 400, "common.choosePictureFirst", "Choose a picture first.");
      try {
        // The same crop, strip and `portrait-` name a member's upload gets, so it is served `private`.
        const written = await writePortrait(file.buffer, ctx.uploadsDir);
        const before = await setPhoto(pool(), v.emailKey, written.fileName, new Date(ctx.now()));
        // Dropped after the new one lands, never before.
        if (before && before !== written.fileName) forgetFile(ctx.uploadsDir, before);
        res.json({ success: true, look: lookView(await lookAt(pool(), v.emailKey)) });
      } catch (e: any) {
        if (e instanceof CarriesLocationData) return res.status(400).json({ error: e.message });
        if (e instanceof LocationDataSurvived) {
          return refuse(res, 400, "common.pictureKeptItsHiddenData", "That picture kept its hidden data through the strip, so it was not stored. Try another.");
        }
        const missing = /sharp/i.test(String(e?.message ?? ""));
        return missing ? refuse(res, missing ? 503 : 400, "visitor.picturesCannotStoredHereRight", "Pictures cannot be stored here right now.") : refuse(res, missing ? 503 : 400, "common.pictureCouldNotReadTry", "That picture could not be read. Try another.");
      }
    });
  });

  app.delete("/api/visitor/me/photo", profileDoor, async (req, res) => {
    const v = await visitor(req, res);
    if (!v) return;
    const before = await setPhoto(pool(), v.emailKey, null, new Date(ctx.now()));
    forgetFile(ctx.uploadsDir, before);
    res.json({ success: true, look: lookView(await lookAt(pool(), v.emailKey)) });
  });

  // ── Roots: the four doors a member's Characters page calls, answered alike ──

  app.get("/api/visitor/me/characters", profileDoor, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const v = await visitor(req, res);
    if (!v) return;
    const { roots, photo } = await rootsOf(v.emailKey);
    res.json({ party: partyOf(roots, photo) });
  });

  app.post("/api/visitor/me/characters", profileDoor, async (req, res) => {
    const v = await visitor(req, res);
    if (!v) return;
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (!isVisitorPresentation(b.presentation)) return refuse(res, 400, "common.chooseHowCharacterPresents", "Choose how this character presents");
    if (!isVisitorTone(b.tone)) return refuse(res, 400, "common.chooseSkinTone", "Choose a skin tone");
    const archetypeKey = String(b.archetypeKey ?? "");
    if (!(await isVillageArchetype(pool(), villageId(), archetypeKey))) return refuse(res, 400, "common.thereNoSuchPathVillage", "There is no such path in this village");
    const { roots, photo } = await rootsOf(v.emailKey);
    const root: VisitorRoot = { archetypeKey, presentation: b.presentation, tone: b.tone };
    const at = roots.findIndex((r) => r.archetypeKey === archetypeKey);
    let next: VisitorRoot[];
    if (at >= 0) {
      // A class already walked: its look changes, and it leads only when asked.
      next = roots.map((r, i) => (i === at ? root : r));
      if (b.primary === true) next = [root, ...next.filter((_, i) => i !== at)];
    } else {
      if (roots.length >= VISITOR_ROOTS_MAX) return refuse(res, 400, "visitor.walkUpPathsLeaveOne", "You can walk up to {VISITOR_ROOTS_MAX} paths. Leave one first.", { VISITOR_ROOTS_MAX });
      next = b.primary === true ? [root, ...roots] : [...roots, root];
    }
    await setRoots(pool(), v.emailKey, next, new Date(ctx.now()));
    const character = partyOf(next, photo).find((c) => c.archetypeKey === archetypeKey)!;
    res.json({ success: true, character });
  });

  app.post("/api/visitor/me/characters/:id/primary", profileDoor, async (req, res) => {
    const v = await visitor(req, res);
    if (!v) return;
    const key = archetypeOfRootId(String(req.params.id));
    const { roots, photo } = await rootsOf(v.emailKey);
    const at = key ? roots.findIndex((r) => r.archetypeKey === key) : -1;
    if (at < 0) return refuse(res, 404, "common.notOneCharacters", "Not one of your characters");
    const next = [roots[at], ...roots.filter((_, i) => i !== at)];
    await setRoots(pool(), v.emailKey, next, new Date(ctx.now()));
    res.json({ success: true, party: partyOf(next, photo) });
  });

  app.delete("/api/visitor/me/characters/:id", profileDoor, async (req, res) => {
    const v = await visitor(req, res);
    if (!v) return;
    const key = archetypeOfRootId(String(req.params.id));
    const { roots, photo } = await rootsOf(v.emailKey);
    if (!key || !roots.some((r) => r.archetypeKey === key)) return refuse(res, 404, "common.notOneCharacters", "Not one of your characters");
    // Leaving the lead hands it to the next, as a member's party does.
    const next = roots.filter((r) => r.archetypeKey !== key);
    await setRoots(pool(), v.emailKey, next, new Date(ctx.now()));
    res.json({ success: true, party: partyOf(next, photo) });
  });
}
