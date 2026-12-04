/**
 * THE DESK API: the general route any builder works through (docs/FIX_DESK_SPEC.md section 8.1).
 *
 *   GET  /api/fix-desk/orders?state=queued     up to 20 queued orders, oldest first
 *   GET  /api/fix-desk/orders/:id              one order, queued, claimed or in review
 *   POST /api/fix-desk/orders/:id/claim        { by }: atomic; 409 when it is no longer queued
 *   POST /api/fix-desk/orders/:id/report       { state: in_review | gave_up | released, ref?, note? }
 *   GET  /api/fix-desk/orders/:id/picture      the report's picture, only where the reporter was told so at Send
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
import type { AppDeps } from "../lib/appDeps";
import { boolVar } from "../lib/variables";
import { feedbackShotsDir } from "../lib/feedback";
import { attachmentHeaders } from "../lib/submissionAttachments";
import { countInWindow, recordHit } from "../repos/rateHits";
import { queuedOrders, orderById } from "../repos/fixDeskOrders";
import { bearerOf, buildOrder, claimFor, deskTokenMatches, deskTokenUsable, pictureFileFor, reportFor } from "../lib/fixDeskOrders";
import { FEEDBACK_ID_MAX } from "../../shared/fixDesk";
import { isReportState } from "../../shared/fixDeskOrders";

type Deps = Pick<AppDeps, "getPool" | "overLimit" | "clientIp" | "uploadsDir"> & {
  /** The desk token from the sealed secrets store (`fix_desk_token`); "" when none is set. Never logged. */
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

/** The desk's Integrations card, beside the routes the token opens. The value is typed once and never shown again. */
export const FIX_DESK_CARD = {
  key: "fix_desk_token" as const,
  title: "Fixes & features, the builders' desk",
  unlocks:
    "The token a builder sends as a bearer key to read this village's accepted work orders, claim one and report its pull request (the /api/fix-desk routes). It reads orders only: never who reported, their words or a note, and a report's picture only where its reporter was told so at Send. It signs nobody in. At least 32 characters; a shorter one opens nothing. Clear it and every desk route answers 404.",
  getAt: "Make one yourself, for example with openssl rand -hex 32, and give it only to the builders you trust, as FIX_DESK_TOKEN",
  placeholder: "64 hex characters of its own",
};

export function register(app: Express, deps: Deps): void {
  const { getPool, overLimit, clientIp } = deps;
  const shotsDir = feedbackShotsDir(deps.uploadsDir);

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
      res.status(429).json({ error: "Too many requests from this address this hour." });
      return false;
    }
    const missBucket = `fix-desk-miss:${ip}`;
    const misses = await countInWindow(getPool(), missBucket, HOUR);
    if (misses !== null && misses >= MISSES_PER_ADDRESS) {
      res.status(429).json({ error: "Too many wrong tokens from this address this hour." });
      return false;
    }
    if (!deskTokenMatches(bearerOf(req.headers.authorization), token)) {
      await recordHit(getPool(), missBucket);
      console.warn("[fix-desk] a desk request with a wrong or missing token was refused");
      res.status(401).json({ error: "desk_token_required" });
      return false;
    }
    const [max, bucket] = kind === "read" ? [TOKEN_READS, "fix-desk-token:read"] : [TOKEN_WRITES, "fix-desk-token:write"];
    if (await overLimit(bucket, max, HOUR)) {
      res.status(429).json({ error: `The desk token made ${max} ${kind}s this hour. Wait a while.` });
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
    if (state !== "queued") return res.status(400).json({ error: "Only the queued orders are listed: state=queued." });
    const rows = await queuedOrders(getPool());
    res.json({ orders: rows.map((r) => buildOrder(r, shotsDir)) });
  });

  app.get("/api/fix-desk/orders/:id", async (req, res) => {
    if (!(await opened(req, res, "read"))) return;
    const id = idOf(req);
    const row = id ? await orderById(getPool(), id) : null;
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ order: buildOrder(row, shotsDir) });
  });

  app.post("/api/fix-desk/orders/:id/claim", async (req, res) => {
    if (!(await opened(req, res, "write"))) return;
    const id = idOf(req);
    if (!id) return res.status(404).json({ error: "Not found" });
    const r = await claimFor(getPool(), id, (req.body ?? {}).by, shotsDir);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.json({ order: r.order });
  });

  app.post("/api/fix-desk/orders/:id/report", async (req, res) => {
    if (!(await opened(req, res, "write"))) return;
    const id = idOf(req);
    if (!id) return res.status(404).json({ error: "Not found" });
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isReportState(body.state)) return res.status(400).json({ error: "state is in_review, gave_up or released." });
    const r = await reportFor(getPool(), id, body.state, body.ref, body.note, shotsDir);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.json({ state: r.state, order: r.order });
  });

  /**
   * The picture, with the private attachment headers (`private, no-store`, nosniff, a sandboxing CSP) and the stored
   * image's own type. Never a redirect to the public uploads route. 404 unless all three hold: the reporter was told
   * at Send, the village allows it right now, and the file is there.
   */
  app.get("/api/fix-desk/orders/:id/picture", async (req, res) => {
    if (!(await opened(req, res, "read"))) return;
    const id = idOf(req);
    const row = id ? await orderById(getPool(), id) : null;
    const file = row ? pictureFileFor(row, shotsDir) : null;
    if (!file) return res.status(404).json({ error: "Not found" });
    res.set(attachmentHeaders(file.split(/[\\/]/).pop() ?? ""));
    res.sendFile(file);
  });
}
