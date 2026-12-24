/**
 * AN APPLICANT ADDS THEIR SOCIAL LINKS, THEN A HEADSHOT, LATER (the lead, 8 Dec 2026: "ask for socials first and then
 * ask for a headshot photo"; the contract is shared/applicantPhoto.ts).
 *
 * Applications sent before the form asked for either are asked on their own status page, in that order, and either
 * may be declined. Every route here is the applicant's own: by the status link's token, the way the status page reads,
 * or signed in as the applicant. Nobody else can add to or decline for them.
 *
 *   GET  /api/application-status/:ref/faces?token=      what to ask now: "socials", "photo" or nothing
 *   GET  /api/governance/applications/:ref/faces         the same, signed in
 *   POST /api/application-status/:ref/socials?token=    {socials: [...]} or {decline: true}
 *   POST /api/governance/applications/:ref/socials       the same, signed in
 *   POST /api/application-status/:ref/photo?token=      multipart `photo`, or JSON {decline: true}
 *   POST /api/governance/applications/:ref/photo         the same, signed in
 *
 * NOTHING HERE SENDS ANYTHING. No email goes from these routes, and no agent can reach them as the applicant: a letter
 * asking is written and sent by a person from the Gate (WriteLetter.tsx). A decline only stops the asking; review never
 * sees it, and the card says "not given" either way. The photo is checked by its bytes and kept in the proposal's
 * private folder, so it goes with the proposal exactly as one sent with the application does.
 */
import fs from "node:fs";
import path from "node:path";
import type { Express, Request, Response } from "express";
import multer from "multer";
import { APPLICANT_PHOTO_MAX_BYTES, PHOTO_WORDS, facesAskOf, parseSocials } from "../../shared/applicantPhoto";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { isApplicant, statusByToken, type ReviewDeps } from "../lib/applicationReview";
import { checkApplicantPhoto, writeApplicantPhoto } from "../lib/proposalFiles";
import { declineOpenProposalFace, readOpenProposal, setOpenProposalPhoto, setOpenProposalSocials } from "../repos/openProposals";

const MINUTE = 60_000;
const TOKEN_MAX = 200;
const NOT_HERE = { error: "not_found" };
const OPEN_REF = /^op-[0-9a-f]{20}$/;

export interface ApplicantFacesDeps {
  decide: ReviewDeps;
  authedUser: (req: Request) => Promise<{ id?: unknown } | null>;
  overLimit: (key: string, max: number, windowMs: number) => Promise<boolean>;
  clientIp?: (req: Request) => string;
  proposalFileDir?: string;
  now?: () => Date;
}

export function registerApplicantFaces(app: Express, deps: ApplicantFacesDeps): void {
  const now = deps.now ?? (() => new Date());
  const pool = () => deps.decide.getPool();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: APPLICANT_PHOTO_MAX_BYTES, files: 1, fields: 2, parts: 3 } }).single("photo");

  /**
   * The applicant's own proposal, proven by the token or by being signed in as its applicant, or null with the answer
   * sent. A request through an agent is never the applicant here.
   */
  async function own(req: Request, res: Response, byToken: boolean, act: string): Promise<string | null> {
    const ref = String(req.params.ref ?? "");
    if (cameThroughAnAgent(req) || !OPEN_REF.test(ref)) {
      res.status(404).json(NOT_HERE);
      return null;
    }
    if (byToken) {
      if (await deps.overLimit(`applicant-faces-${act}:${deps.clientIp ? deps.clientIp(req) : "x"}`, 30, 10 * MINUTE)) {
        res.status(429).json({ error: "too_many" });
        return null;
      }
      const token = typeof req.query.token === "string" ? req.query.token.slice(0, TOKEN_MAX) : "";
      if (!token || !(await statusByToken(deps.decide, ref, token))) {
        res.status(404).json(NOT_HERE);
        return null;
      }
      return ref;
    }
    const viewer = await deps.authedUser(req);
    if (!viewer?.id) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    if (await deps.overLimit(`applicant-faces-${act}:${String(viewer.id)}`, 30, 10 * MINUTE)) {
      res.status(429).json({ error: "too_many" });
      return null;
    }
    if (!(await isApplicant(deps.decide, ref, String(viewer.id)))) {
      res.status(404).json(NOT_HERE);
      return null;
    }
    return ref;
  }

  /**
   * What to ask now. Waiting proposals only: a decided one (adopted included) or a cleared one asks nothing. After
   * the yes the status page still asked "A photo of you, if you like" (rehearsal finding 13); the new member's photo
   * is their profile's now.
   */
  const faces = (byToken: boolean) => async (req: Request, res: Response) => {
    const ref = await own(req, res, byToken, "read");
    if (!ref) return;
    const p = await readOpenProposal(pool(), ref);
    const waiting = !!p && p.status === "confirmed";
    res.set("Cache-Control", "private, no-store").json({ ask: waiting && p ? facesAskOf(p.body, p.createdAt) : null });
  };

  const socials = (byToken: boolean) => async (req: Request, res: Response) => {
    const ref = await own(req, res, byToken, "socials");
    if (!ref) return;
    if (req.body?.decline === true) {
      if (!(await declineOpenProposalFace(pool(), ref, "socials", now()))) return res.status(404).json(NOT_HERE);
      return res.json({ success: true, declined: true });
    }
    const read = parseSocials(req.body?.socials);
    if (!read.ok) return res.status(400).json({ error: read.error, field: "socials" });
    if (!read.socials.length) return res.status(400).json({ error: PHOTO_WORDS.socialNotHttps, field: "socials" });
    if (!(await setOpenProposalSocials(pool(), ref, read.socials))) return res.status(404).json(NOT_HERE);
    res.json({ success: true, socials: read.socials });
  };

  const photo = (byToken: boolean) => async (req: Request, res: Response) => {
    // The proof comes first: nothing is read from the body of a request that is not the applicant's.
    const ref = await own(req, res, byToken, "photo");
    if (!ref) return;
    if (req.is("application/json")) {
      if (req.body?.decline !== true) return res.status(400).json({ error: PHOTO_WORDS.photoUnreadable, field: "photo" });
      if (!(await declineOpenProposalFace(pool(), ref, "photo", now()))) return res.status(404).json(NOT_HERE);
      return res.json({ success: true, declined: true });
    }
    if (!req.is("multipart/form-data") || !deps.proposalFileDir) return res.status(400).json({ error: PHOTO_WORDS.photoUnreadable, field: "photo" });
    const dir = deps.proposalFileDir;
    upload(req, res, async (err: unknown) => {
      if (err) {
        const big = String((err as { code?: string })?.code ?? "") === "LIMIT_FILE_SIZE";
        return void res.status(big ? 413 : 400).json({ error: big ? PHOTO_WORDS.photoTooBig : PHOTO_WORDS.photoUnreadable, field: "photo" });
      }
      try {
        const file = (req as Request & { file?: { originalname: string; buffer: Buffer } }).file;
        if (!file) return void res.status(400).json({ error: PHOTO_WORDS.photoUnreadable, field: "photo" });
        const one = [{ originalname: file.originalname, buffer: file.buffer }];
        const checked = await checkApplicantPhoto(one);
        if (!checked.ok) return void res.status(checked.error === PHOTO_WORDS.photoTooBig ? 413 : 400).json({ error: checked.error, field: "photo" });
        const kept = await writeApplicantPhoto(dir, ref, one);
        if (!kept) return void res.status(400).json({ error: PHOTO_WORDS.photoUnreadable, field: "photo" });
        const fileOf = (p: { id: string; kind: string }) => path.join(dir, ref, `${p.id}.${p.kind}`);
        const swapped = await setOpenProposalPhoto(pool(), ref, kept);
        if (!swapped) {
          // The proposal closed meanwhile: keep nothing.
          await fs.promises.rm(fileOf(kept), { force: true });
          return void res.status(404).json(NOT_HERE);
        }
        // A photo sent again takes the place of the one before, whose bytes go. The one before is read under the row's
        // lock as it is replaced, so two uploads at once each remove exactly the photo they replaced, and none is left.
        const before = swapped.before;
        if (before && before.id !== kept.id) await fs.promises.rm(fileOf(before), { force: true }).catch(() => undefined);
        res.json({ success: true, photo: true });
      } catch (e) {
        console.error("[applicant-faces] a photo was not kept", e);
        if (!res.headersSent) res.status(500).json({ error: PHOTO_WORDS.photoUnreadable, field: "photo" });
      }
    });
  };

  app.get("/api/application-status/:ref/faces", faces(true));
  app.get("/api/governance/applications/:ref/faces", faces(false));
  app.post("/api/application-status/:ref/socials", socials(true)); // limit-ok: own() runs first in each handler: 30 in a ten-minute window per address (token) or per member (signed in) through overLimit, 404 to a wrong token, 401 signed out, 404 to anybody not the applicant, before any read or write
  app.post("/api/governance/applications/:ref/socials", socials(false)); // limit-ok: own() runs first in each handler: 30 in a ten-minute window per address (token) or per member (signed in) through overLimit, 404 to a wrong token, 401 signed out, 404 to anybody not the applicant, before any read or write
  app.post("/api/application-status/:ref/photo", photo(true)); // limit-ok: own() runs first in each handler: 30 in a ten-minute window per address (token) or per member (signed in) through overLimit, 404 to a wrong token, 401 signed out, 404 to anybody not the applicant, before any read or write
  app.post("/api/governance/applications/:ref/photo", photo(false)); // limit-ok: own() runs first in each handler: 30 in a ten-minute window per address (token) or per member (signed in) through overLimit, 404 to a wrong token, 401 signed out, 404 to anybody not the applicant, before any read or write
}
