/**
 * CHANGING THE APP'S OWN WORDS: the routes (docs/EDIT_WORDS_SPEC.md section 5.2; server/lib/uiWords.ts does the work).
 *
 *   GET  /api/words/:locale?v=       everyone: the village's live words for a language, words only
 *   GET  /api/words-desk             a person holding story.tell: the desk, with their own future laid over the live words
 *   GET  /api/words-desk/message/:id one message, for the editor
 *   POST /api/words-desk/save        { id, locale, words | null, pagePath } keeps a waiting change
 *   POST /api/words-desk/undo        { changeId } withdraws a waiting change
 *   POST /api/words-desk/yes         { changeId } a person accepts a drafted change
 *   POST /api/words-desk/dismiss     { changeId } a change that needs a look is dismissed
 *   POST /api/words-desk/publish     a founder only: publishes every waiting change that is not a draft, now
 *   GET  /api/words-desk/village-changes  what the village's own words said before and after, newest first
 *   POST /api/words-desk/village-changes  { placeId, where, locale, before, after, reason, pagePath } notes one such change
 *   GET  /api/words-desk/library     the village's writing choices as one file (server/lib/writingLibrary.ts): no names in it
 *
 * EVERY PRESS IS A PERSON'S. The connector and an agent's account are refused at each route before anything is read, the
 * way server/routes/fixThanks.ts refuses them, and no job calls any of them. The power is `story.tell`, asked of the ONE
 * capability gate: whoever may already write the village's page words may change the app's. The public read carries
 * words only: no names, no times, no ids of people.
 *
 * A refusal is `{ error: "<a plain sentence saying what happened and what to do>", code: "<a stable code>" }`.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { actsAsFounder, isAgentAccount } from "../repos/agentAccounts";
import { deskView, dismissLost, liveWords, messageView, publishNow, saveWords, undoChange, wordsStatus, yesToDraft, type UiWordsDeps } from "../lib/uiWords";
import { keepVillageChange, villageHistory, writingLibraryFile } from "../lib/writingLibrary";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "notify" | "overLimit"> & {
  /** server/index.ts's `guardCapability`: the one gate, with its own refusals. */
  guardCapability(req: Request, res: Response, cap: "story.tell"): Promise<boolean>;
  /** The village's clock and dials, as server/lib/uiWords.ts reads them. */
  words: Omit<UiWordsDeps, "pool" | "notify">;
  /** Called after a save has been answered, with the new change: the other language's draft hangs here (spec 5.5). Never awaited. */
  afterSave?: (change: { id: string; msgId: string; locale: string }) => void;
};

const HOUR = 60 * 60 * 1000;
/** Presses a person may make in an hour. The desk is used by hand, a few presses a minute at most. */
const WRITES_PER_HOUR = 300;
const READS_PER_HOUR = 1200;
const LOCALE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;
const ID = /^[A-Za-z0-9_-]{1,16}$/;

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, notify, overLimit, guardCapability } = deps;
  const libDeps = (): UiWordsDeps => ({ ...deps.words, pool: getPool(), notify: notify as UiWordsDeps["notify"] });

  // ── Everyone ──────────────────────────────────────────────────────────

  app.get("/api/words/:locale", async (req, res) => {
    const locale = String(req.params.locale ?? "");
    const known = LOCALE.test(locale) && deps.words.locales().includes(locale);
    if (!known) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(404).json({ error: "This village does not offer that language.", code: "unknown_locale" });
    }
    const live = await liveWords({ pool: getPool() }, locale).catch(() => ({ version: null, messages: {} as Record<string, unknown> }));
    const version = live.version ?? "none";
    const etag = `"${version}"`;
    res.setHeader("ETag", etag);
    // Words are public, and a request naming the current version never changes, so the browser and the edge may keep it for a year.
    res.setHeader("Cache-Control", live.version && req.query.v === live.version ? "public, max-age=31536000, immutable" : "no-cache");
    if (req.headers["if-none-match"] === etag) return res.status(304).end();
    res.json({ version, messages: live.messages });
  });

  // ── A person holding story.tell ──────────────────────────────────────

  /** A signed-in person, never the connector or an agent's account. Null when refused (the answer is sent). */
  async function person(req: Request, res: Response): Promise<{ id: string; role: string | null } | null> {
    if (cameThroughAnAgent(req)) {
      res.status(403).json({ error: "Words are changed by a person. Open the app in your own browser and change them there.", code: "connector" });
      return null;
    }
    const user = await authedUser(req);
    if (!user?.id) {
      res.status(401).json({ error: "Sign in, then try again.", code: "auth_required" });
      return null;
    }
    if (await isAgentAccount(getPool(), String(user.id))) {
      res.status(403).json({ error: "An agent's account never changes the app's words. Sign in as yourself to do it.", code: "agent_account" });
      return null;
    }
    return { id: String(user.id), role: user.role ? String(user.role) : null };
  }

  /** A person holding story.tell, through the one gate, within their hourly allowance. */
  async function editor(req: Request, res: Response, kind: "read" | "write"): Promise<{ id: string; role: string | null } | null> {
    const me = await person(req, res);
    if (!me) return null;
    if (!(await guardCapability(req, res, "story.tell"))) return null;
    const [bucket, max] = kind === "write" ? [`words-desk-write:${me.id}`, WRITES_PER_HOUR] : [`words-desk-read:${me.id}`, READS_PER_HOUR];
    if (await overLimit(bucket, max, HOUR)) {
      res.status(429).json({ error: "You have pressed this many times this hour. Wait a little, then try again.", code: "rate_limited" });
      return null;
    }
    return me;
  }

  app.get("/api/words-desk", async (req, res) => {
    const me = await editor(req, res, "read");
    if (!me) return;
    const mayPublish = await actsAsFounder(getPool(), { id: me.id, role: me.role });
    res.json(await deskView(libDeps(), { canPublishNow: mayPublish }));
  });

  app.get("/api/words-desk/message/:id", async (req, res) => {
    const me = await editor(req, res, "read");
    if (!me) return;
    const id = String(req.params.id ?? "");
    const status = wordsStatus(libDeps());
    if (!status.on) return res.status(409).json({ error: status.why, code: status.code });
    const view = ID.test(id) ? await messageView(libDeps(), id) : null;
    if (!view) return res.status(404).json({ error: "These words are not in this copy of the app's list. Reload the page and try again.", code: "unknown_message" });
    res.json(view);
  });

  app.post("/api/words-desk/save", async (req, res) => {
    const me = await editor(req, res, "write");
    if (!me) return;
    const out = await saveWords(libDeps(), me.id, { id: req.body?.id, locale: req.body?.locale, words: req.body?.words === undefined ? undefined : req.body.words, pagePath: req.body?.pagePath });
    if (!out.ok) return res.status(out.status).json({ error: out.error, code: out.code });
    res.json({ row: out.row });
    // After the answer: the other language's draft is never something the person waits for.
    if (deps.afterSave) {
      try {
        deps.afterSave({ id: out.change.id, msgId: out.change.msgId, locale: out.change.locale });
      } catch (e) {
        console.error("[ui-words] the draft hook failed", e);
      }
    }
  });

  app.post("/api/words-desk/undo", async (req, res) => {
    const me = await editor(req, res, "write");
    if (!me) return;
    const out = await undoChange(libDeps(), { changeId: req.body?.changeId });
    if (!out.ok) return res.status(out.status).json({ error: out.error, code: out.code });
    res.json({ success: true });
  });

  app.post("/api/words-desk/yes", async (req, res) => {
    const me = await editor(req, res, "write");
    if (!me) return;
    const out = await yesToDraft(libDeps(), me.id, { changeId: req.body?.changeId });
    if (!out.ok) return res.status(out.status).json({ error: out.error, code: out.code });
    res.json({ success: true });
  });

  app.post("/api/words-desk/dismiss", async (req, res) => {
    const me = await editor(req, res, "write");
    if (!me) return;
    const out = await dismissLost(libDeps(), { changeId: req.body?.changeId });
    if (!out.ok) return res.status(out.status).json({ error: out.error, code: out.code });
    res.json({ success: true });
  });

  app.post("/api/words-desk/publish", async (req, res) => {
    const me = await editor(req, res, "write");
    if (!me) return;
    if (!(await actsAsFounder(getPool(), { id: me.id, role: me.role }))) {
      return res.status(403).json({ error: "Only a founder publishes the waiting words now. The rest go live for everyone at the daily publish.", code: "not_founder" });
    }
    const out = await publishNow(libDeps(), me.id);
    if (!out.ok) return res.status(out.status).json({ error: out.error, code: out.code });
    res.json({ published: out.published });
  });

  // ── What the village's own words said, and the library of its writing choices ─────

  app.get("/api/words-desk/village-changes", async (req, res) => {
    if (!(await editor(req, res, "read"))) return;
    res.setHeader("Cache-Control", "no-store");
    res.json({ changes: await villageHistory(getPool()) });
  });

  app.post("/api/words-desk/village-changes", async (req, res) => {
    const me = await editor(req, res, "write");
    if (!me) return;
    const kept = await keepVillageChange(getPool(), me.id, deps.words.locales(), (req.body ?? {}) as Record<string, unknown>);
    if (!kept.ok) return res.status(kept.status).json({ error: kept.error, code: kept.code });
    res.json({ id: kept.id });
  });

  app.get("/api/words-desk/library", async (req, res) => {
    if (!(await editor(req, res, "read"))) return;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="writing-choices.jsonl"');
    res.send(await writingLibraryFile(getPool()));
  });
}
