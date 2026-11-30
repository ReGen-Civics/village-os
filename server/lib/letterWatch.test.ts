/**
 * QA P4-3: A ROUTE SAYS WHAT REALLY BECAME OF THE APPLICANT'S LETTER, over real HTTP, with no database.
 *
 * Pinned, each with the reason: a route behind `letterAnswered` adds `letter` to a successful answer and keeps every
 * field it had; the letter is the post office's own answer through the watched door (not sent with why, sent, waiting,
 * none); a refusal is untouched; a notice to someone else on the same door never counts; two requests at once never
 * read each other's letters; and a door wrapped twice notes once.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { letterAnswered, watchedPost, withLetterWatch } from "./letterWatch";

const email = (origin: string, to = "applicant@example.test"): OutgoingEmail =>
  ({ idempotencyKey: `k-${Math.random()}`, kind: "essential", origin, to: { email: to }, subject: "Hello", html: "<p>Hi</p>", text: "Hi" }) as OutgoingEmail;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("letterAnswered, over real HTTP", () => {
  let server: http.Server;
  let base = "";
  /** What the fake post office answers, per request, by the `answer` the request names. */
  const ANSWERS: Record<string, PostResult> = {
    sent: { status: "sent", messageId: "m-1" },
    nomail: { status: "skipped", messageId: "m-2", reason: "no_api_key" },
    nosender: { status: "skipped", messageId: "m-3", reason: "no_sender" },
    queued: { status: "queued", messageId: "m-4" },
    duplicate: { status: "duplicate", messageId: "m-5" },
    failed: { status: "failed", messageId: "m-6" },
  };

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    const post = watchedPost(async (e: OutgoingEmail) => {
      const which = String((e as any).__answer ?? "sent");
      // A fixed pause, never a length the request names (CodeQL: no timer of a user-controlled duration).
      await sleep((e as any).__slow === true ? 60 : 5);
      return ANSWERS[which];
    });
    // The route posts what the request asks for, the way an act's route posts its letters, then answers.
    app.post("/act", letterAnswered, async (req, res) => {
      if (req.body?.refuse) return res.status(403).json({ error: "not_allowed" });
      for (const l of (req.body?.letters ?? []) as Array<{ answer: string; origin?: string; slow?: boolean }>) {
        await post({ ...email(l.origin ?? "open_proposal.update"), __answer: l.answer, __slow: l.slow === true } as any);
      }
      res.json({ success: true, stamped: true, message: "Done." });
    });
    // The same act with no watch: its answer is exactly what it always was.
    app.post("/unwatched", async (req, res) => {
      await post({ ...email("open_proposal.update"), __answer: "nomail" } as any);
      res.json({ success: true });
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no port");
    base = `http://127.0.0.1:${addr.port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  });

  const act = async (body: unknown, path = "/act") => {
    const res = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); // module-review-ok: a test calling its own local server
    return { status: res.status, body: (await res.json()) as any };
  };

  it("says NOT SENT, and why, when no mail is connected, keeping every field the route had", async () => {
    const r = await act({ letters: [{ answer: "nomail" }] });
    expect(r.body).toEqual({ success: true, stamped: true, message: "Done.", letter: { state: "not_sent", why: "not_set_up" } });
    // No sender is not set up either.
    expect((await act({ letters: [{ answer: "nosender" }] })).body.letter).toEqual({ state: "not_sent", why: "not_set_up" });
  });

  it("says SENT when the post office took it, and that it went before when the key was used", async () => {
    expect((await act({ letters: [{ answer: "sent" }] })).body.letter).toEqual({ state: "sent" });
    expect((await act({ letters: [{ answer: "duplicate" }] })).body.letter).toEqual({ state: "sent", earlier: true });
  });

  it("says QUEUED for a letter waiting in the outbox, FAILED as not sent, and NONE when the act posted nothing", async () => {
    expect((await act({ letters: [{ answer: "queued" }] })).body.letter).toEqual({ state: "queued" });
    expect((await act({ letters: [{ answer: "failed" }] })).body.letter).toEqual({ state: "not_sent", why: "failed" });
    expect((await act({ letters: [] })).body.letter).toEqual({ state: "none" });
  });

  it("any letter that did not go makes the answer not sent, so a line never says told", async () => {
    expect((await act({ letters: [{ answer: "sent" }, { answer: "nomail" }] })).body.letter).toEqual({ state: "not_sent", why: "not_set_up" });
  });

  it("counts only letters to the applicant: a notice on the same door to someone else is not theirs", async () => {
    expect((await act({ letters: [{ answer: "nomail", origin: "governance.notice" }] })).body.letter).toEqual({ state: "none" });
  });

  it("leaves a refusal untouched", async () => {
    const r = await act({ refuse: true, letters: [] });
    expect(r.status).toBe(403);
    expect(r.body).toEqual({ error: "not_allowed" });
  });

  it("keeps two requests at once apart: each reads only its own letter", async () => {
    const [slow, fast] = await Promise.all([act({ letters: [{ answer: "nomail", slow: true }] }), act({ letters: [{ answer: "sent" }] })]);
    expect(slow.body.letter).toEqual({ state: "not_sent", why: "not_set_up" });
    expect(fast.body.letter).toEqual({ state: "sent" });
  });

  it("a route with no watch answers as it always did", async () => {
    expect((await act({}, "/unwatched")).body).toEqual({ success: true });
  });
});

describe("watchedPost", () => {
  it("a door wrapped twice notes each letter once", async () => {
    const door = watchedPost(watchedPost(async () => ({ status: "skipped", messageId: null, reason: "no_api_key" }) as PostResult));
    const out = await withLetterWatch(async () => {
      await door(email("open_proposal.stage"));
      return 7;
    });
    expect(out).toEqual({ value: 7, letter: { state: "not_sent", why: "not_set_up" } });
  });

  it("a door that throws is noted as not sent, and the throw still reaches the caller", async () => {
    const door = watchedPost(async () => {
      throw new Error("provider down");
    });
    let thrown = false;
    const out = await withLetterWatch(async () => {
      try {
        await door(email("open_proposal.update"));
      } catch {
        thrown = true;
      }
    });
    expect(thrown).toBe(true);
    expect(out.letter).toEqual({ state: "not_sent", why: "failed" });
  });
});
