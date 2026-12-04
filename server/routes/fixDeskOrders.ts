/**
 * THE DESK API: the general route any builder works through (docs/FIX_DESK_SPEC.md section 8.1).
 *
 *   GET  /api/fix-desk/orders?state=queued     up to 20 queued orders, oldest first
 *   GET  /api/fix-desk/orders/:id              one order, queued, claimed or in review
 *   POST /api/fix-desk/orders/:id/claim        { by }: atomic; 409 when it is no longer queued
 *   POST /api/fix-desk/orders/:id/report       { state: in_review | gave_up | released, ref?, note?, measure? }
 *   GET  /api/fix-desk/orders/:id/picture      the report's picture, only where the reporter was told so at Send
 *   POST /api/fix-desk/orders/:id/pictures     a builder's before or after picture, on an order it holds (7b)
 *   DELETE /api/fix-desk/orders/:id/pictures/:pictureId   take one of them off again
 *
 * A builder's pictures are WRITE-ONLY here: no desk route serves their bytes back. An order lists them by id, which
 * and caption; their bytes reach an admin alone (GET /api/admin/feedback/:id/pictures/:pictureId, server/routes/feedback.ts).
 *
 * Rye, 4 Dec 2026: "Both so that others who are working on this don't have to use claude - while I will and want
 * that route we also want the github or general route for other maintainers (and this is a part of the general
 * village OS tooling that other villages will run and this upgrade path will serve them too with whatever agents
 * they use)". And on the picture: "4. yes to showing the images if possible or whatever the builder needs."
 *
 * THE DOOR, on every route, in this order:
 *   1. The dial `feedback.fix_desk` off, or no desk token (or one under 32 characters): 404, as if the route did not
 *      exist. Nothing is counted or written on that path.
 *   2. `overLimit` by the caller's address, every request: a right token from one address cannot flood the village.
 *   3. Ten wrong tokens from one address in an hour and that address is answered 429 before its next guess is even
 *      compared.
 *   4. `Authorization: Bearer <token>`, compared in constant time (server/lib/fixDeskOrders.ts). Wrong or missing:
 *      401, and the log says an attempt failed, never what was sent.
 *   5. `overLimit` on the token itself, reads and writes apart: whoever holds it cannot hammer the village either.
 *
 * THE TOKEN SIGNS NOBODY IN. No session, user or cookie is read or set here, `authedUser` is never called, and the
 * header never becomes anybody's session. An agent token (`vat_`) is refused outside /api/agent/v1 before it gets
 * here, and the agent read floor's in-process session never equals the desk's token, so neither opens this door.
 */
import type { Express, Request, Response } from "express";
import multer from "multer";
import type { AppDeps } from "../lib/appDeps";
import { boolVar } from "../lib/variables";
import { feedbackShotsDir } from "../lib/feedback";
import { attachmentHeaders } from "../lib/submissionAttachments";
import { countInWindow, recordHit } from "../repos/rateHits";
import {
  attachPicture,
  bearerOf,
  builderPicturesDir,
  claimFor,
  deskTokenMatches,
  deskTokenUsable,
  detachPicture,
  listQueued,
  orderOf,
  ordersOf,
  pictureFileFor,
  readOrder,
  reportFor,
} from "../lib/fixDeskOrders";
import { FEEDBACK_ID_MAX } from "../../shared/fixDesk";
import { BUILDER_PICTURE_MAX_BYTES, DESK_ERRORS, isReportState, type DeskError } from "../../shared/fixDeskOrders";

type Deps = Pick<AppDeps, "getPool" | "overLimit" | "clientIp" | "uploadsDir"> & {
  /** The desk key from the sealed secrets store (`fix_desk_token`); "" when none is set. Never logged. */
  deskToken(): string;
};

const HOUR = 60 * 60 * 1000;
/** Every request from one address, an hour. */
const PER_ADDRESS = 600;
/** Wrong tokens from one address, an hour, before the next is not compared at all. */
const MISSES_PER_ADDRESS = 10;
/** What the token itself may do in an hour. */
const TOKEN_READS = 1200;
const TOKEN_WRITES = 120;
/** Pictures the token may send in an hour, on top of its writes: four an order, for a handful of orders. */
const TOKEN_PICTURES = 40;

/**
 * The desk's Integrations card, beside the routes the key opens. The value is typed once and never shown again.
 *
 * Rye, 4 Dec 2026: "everyday regular users will be using this game and giving feedback and helping co-create it." The
 * founder who reads this card may be setting up a builder for the first time, so it says what the key is for, that
 * they make it up themselves and how, and where it goes on the builder's side. A person reads it as "the desk key".
 */
export const FIX_DESK_CARD = {
  key: "fix_desk_token" as const,
  title: "Fixes & features desk key",
  unlocks:
    "It lets a builder you trust, a person or an AI helper, read the work your village has accepted and report back. It opens nothing else. A builder never sees who sent a report or their words, and sees a report's picture only when the person who sent it was told builders may. Clear the key and the desk closes.",
  getAt:
    "You make it up yourself: a long random phrase of 32 characters or more. A password manager's generator makes a good one, or a sentence only you would write. Then give the same key to your builder, who saves it in their own settings. The builders' guide shows exactly where.",
  placeholder: "a long phrase only you would write, 32 characters or more",
};

/** Answer a refusal: its status, and a body with the machine code, a plain message and what to do. */
const refuse = (res: Response, status: number, body: DeskError) => res.status(status).json(body);

/** One builder's picture per call, held in memory (never multer's disk storage) until the one door has read it. */
const pictureUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: BUILDER_PICTURE_MAX_BYTES, files: 1, fields: 4, fieldSize: 4096 } }).single("picture");

/** Read the multipart body: "ok", "too_big" past the ceiling, or "failed" for anything else that is not one picture. */
function takePicture(req: Request, res: Response): Promise<"ok" | "too_big" | "failed"> {
  if (!String(req.headers["content-type"] ?? "").startsWith("multipart/form-data")) return Promise.resolve("failed");
  return new Promise((resolve) => {
    pictureUpload(req as any, res as any, (err: any) => {
      if (!err) return resolve("ok");
      resolve(String(err?.code ?? "") === "LIMIT_FILE_SIZE" ? "too_big" : "failed");
    });
  });
}

export function register(app: Express, deps: Deps): void {
  const { getPool, overLimit, clientIp } = deps;
  const shotsDir = feedbackShotsDir(deps.uploadsDir);
  // The builders' own private folder: never the member's (shotsDir), never the public uploads volume.
  const picturesDir = builderPicturesDir(deps.uploadsDir);

  /** The door. Answers and returns false, or returns true for a request the desk's token opened. */
  async function opened(req: Request, res: Response, kind: "read" | "write"): Promise<boolean> {
    res.set("Cache-Control", "no-store");
    const token = deps.deskToken();
    if (!boolVar("feedback.fix_desk") || !deskTokenUsable(token)) {
      res.status(404).json({ error: "Not found" });
      return false;
    }
    const ip = clientIp(req);
    if (await overLimit(`fix-desk-addr:${ip}`, PER_ADDRESS, HOUR)) {
      refuse(res, 429, DESK_ERRORS.busyConnection);
      return false;
    }
    const missBucket = `fix-desk-miss:${ip}`;
    const misses = await countInWindow(getPool(), missBucket, HOUR);
    if (misses !== null && misses >= MISSES_PER_ADDRESS) {
      refuse(res, 429, DESK_ERRORS.pausedAfterWrongKeys);
      return false;
    }
    if (!deskTokenMatches(bearerOf(req.headers.authorization), token)) {
      await recordHit(getPool(), missBucket);
      console.warn("[fix-desk] a desk request with a wrong or missing desk key was refused");
      refuse(res, 401, DESK_ERRORS.keyNotRecognised);
      return false;
    }
    const [max, bucket] = kind === "read" ? [TOKEN_READS, "fix-desk-token:read"] : [TOKEN_WRITES, "fix-desk-token:write"];
    if (await overLimit(bucket, max, HOUR)) {
      refuse(res, 429, DESK_ERRORS.busyKey);
      return false;
    }
    return true;
  }

  const idOf = (req: Request): string | null => {
    const id = String(req.params.id ?? "");
    return id && id.length <= FEEDBACK_ID_MAX ? id : null;
  };

  app.get("/api/fix-desk/orders", async (req, res) => {
    if (!(await opened(req, res, "read"))) return;
    const state = String(req.query.state ?? "queued");
    if (state !== "queued") return refuse(res, 400, DESK_ERRORS.listWaitingOnly);
    const rows = await listQueued(getPool());
    res.json({ orders: await ordersOf(getPool(), rows, shotsDir) });
  });

  app.get("/api/fix-desk/orders/:id", async (req, res) => {
    if (!(await opened(req, res, "read"))) return;
    const id = idOf(req);
    const row = id ? await readOrder(getPool(), id) : null;
    if (!row) return refuse(res, 404, DESK_ERRORS.notOnTheList);
    res.json({ order: await orderOf(getPool(), row, shotsDir) });
  });

  app.post("/api/fix-desk/orders/:id/claim", async (req, res) => {
    if (!(await opened(req, res, "write"))) return;
    const id = idOf(req);
    if (!id) return refuse(res, 404, DESK_ERRORS.notOnTheList);
    const r = await claimFor(getPool(), id, (req.body ?? {}).by, shotsDir, picturesDir);
    if (!r.ok) return refuse(res, r.status, r.body);
    res.json({ order: r.order });
  });

  app.post("/api/fix-desk/orders/:id/report", async (req, res) => {
    if (!(await opened(req, res, "write"))) return;
    const id = idOf(req);
    if (!id) return refuse(res, 404, DESK_ERRORS.notOnTheList);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isReportState(body.state)) return refuse(res, 400, DESK_ERRORS.unknownReport);
    const r = await reportFor(getPool(), id, body.state, body.ref, body.note, { shotsDir, picturesDir }, body.measure);
    if (!r.ok) return refuse(res, r.status, r.body);
    res.json({ state: r.state, order: r.order });
  });

  /*
   * A BUILDER'S BEFORE AND AFTER PICTURES (docs/FIX_DESK_SPEC.md 7b). The same door, then a write limit of their own on
   * the key, and only THEN is the body read, so a stranger or a spent key never has a picture buffered into memory.
   * One picture per call, multipart, the file named `picture` beside `which` and an optional `caption`.
   */
  app.post("/api/fix-desk/orders/:id/pictures", async (req, res) => {
    if (!(await opened(req, res, "write"))) return;
    if (await overLimit("fix-desk-token:pictures", TOKEN_PICTURES, HOUR)) return refuse(res, 429, DESK_ERRORS.busyPictures);
    const id = idOf(req);
    if (!id) return refuse(res, 404, DESK_ERRORS.notOnTheList);
    const taken = await takePicture(req, res);
    if (taken === "too_big") return refuse(res, 413, DESK_ERRORS.pictureTooBig);
    if (taken === "failed") return refuse(res, 400, DESK_ERRORS.pictureMissing);
    const file = (req as Request & { file?: { buffer?: Buffer } }).file;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const r = await attachPicture(getPool(), id, { bytes: file?.buffer ?? null, which: body.which, caption: body.caption }, picturesDir, shotsDir);
    if (!r.ok) return refuse(res, r.status, r.body);
    res.json({ picture: r.picture, order: r.order });
  });

  app.delete("/api/fix-desk/orders/:id/pictures/:pictureId", async (req, res) => {
    if (!(await opened(req, res, "write"))) return;
    const id = idOf(req);
    if (!id) return refuse(res, 404, DESK_ERRORS.notOnTheList);
    const pictureId = String(req.params.pictureId ?? "").slice(0, 64);
    const r = await detachPicture(getPool(), id, pictureId, picturesDir, shotsDir);
    if (!r.ok) return refuse(res, r.status, r.body);
    res.json({ removed: pictureId, order: r.order });
  });

  /**
   * The picture, with the private attachment headers (`private, no-store`, nosniff, a sandboxing CSP) and the stored
   * image's own type. Never a redirect to the public uploads route. 404 unless all three hold: the reporter was told
   * at Send, the village allows it right now, and the file is there.
   */
  app.get("/api/fix-desk/orders/:id/picture", async (req, res) => {
    if (!(await opened(req, res, "read"))) return;
    const id = idOf(req);
    const row = id ? await readOrder(getPool(), id) : null;
    if (!row) return refuse(res, 404, DESK_ERRORS.notOnTheList);
    const file = pictureFileFor(row, shotsDir);
    if (!file) return refuse(res, 404, DESK_ERRORS.noPicture);
    res.set(attachmentHeaders(file.split(/[\\/]/).pop() ?? ""));
    res.sendFile(file);
  });
}
