/**
 * A LOCKED-OUT FOUNDER'S WAY BACK IN: who gets a link from the claim, and what the letter and "forgot password" say.
 * The door itself, over the built server: server/founderWayBack.e2e.test.ts.
 */
import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { founderLinkFor, NO_EMAIL_ANSWER, passwordLetter, register, type RecoveryDeps } from "./routes/authRecovery";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

describe("which link the claim hands out", () => {
  const at = (i: Partial<Parameters<typeof founderLinkFor>[0]>) => founderLinkFor({ hasPassword: true, bootstrapped: true, address: "a@example.test", breakGlass: "a@example.test", ...i });

  it("gives a founder with a password a link only at the address kept for emergencies", () => {
    expect(at({})).toBe("founder_way_back");
    expect(at({ address: "b@example.test" })).toBeNull();
    // A server that names no address gives no such link, not even to an empty one.
    expect(at({ breakGlass: "" })).toBeNull();
    expect(at({ breakGlass: "", address: "" })).toBeNull();
    // Before the village has a founder this is the first claim, and a password that is there stays the way in.
    expect(at({ bootstrapped: false })).toBeNull();
  });

  it("gives an account with no password its first one, as before", () => {
    for (const bootstrapped of [true, false]) expect(at({ hasPassword: false, bootstrapped, address: "b@example.test" })).toBe("founder_claim");
  });
});

describe("the letter to the founder", () => {
  it("says who could have asked and what to do, and never that nothing has changed", () => {
    const l = passwordLetter("founder_way_back", { escapeHtml, village: "Rio <Verde>", url: "https://v.example/set-password?token=t", lang: "en" });
    expect(l.origin).toBe("auth.founder_claim");
    expect(l.html).toContain("emergency password of Rio &lt;Verde&gt;'s server");
    expect(l.html).toContain('<a href="https://v.example/set-password?token=t">');
    expect(l.html).toContain("Your password works until the link is used.");
    expect(l.html).not.toMatch(/nothing has changed|ignore/i);
  });
});

describe("forgot password on a village that sends no email", () => {
  const servers: Array<{ close(): void }> = [];
  afterAll(() => servers.forEach((s) => s.close()));
  const ask = async (sendsEmail: (() => boolean) | undefined, email: string) => {
    const looked: string[] = [];
    const sent: string[][] = [];
    const app = express();
    app.use(express.json());
    register(app, {
      authSecret: "s", // module-review-ok: a throwaway signing key for a server this test starts and stops
      members: { byEmail: async (e: string) => (looked.push(e), e === "here@example.test" ? { id: "u1", email: e, passwordHash: "x", tokenVersion: 0 } : null), all: async () => [] },
      overLimit: async () => false,
      clientIp: () => "1.2.3.4",
      resetPerIpHourly: () => 5,
      sendEmail: async (m) => (sent.push(m.to), { sent: true }),
      escapeHtml,
      origin: () => "https://v.example",
      projectName: () => "Rio Verde",
      recordAudit: () => {},
      ...(sendsEmail ? { sendsEmail } : {}),
    } satisfies RecoveryDeps);
    const server = app.listen(0, "127.0.0.1");
    servers.push(server);
    await new Promise((r) => server.once("listening", r));
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth/forgot-password`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    const body = await res.text();
    await new Promise((r) => setTimeout(r, 20));
    return { status: res.status, body, looked, sent };
  };

  it("says so, in the same words for an address with an account and one without", async () => {
    const known = await ask(() => false, "here@example.test");
    const stranger = await ask(() => false, "nobody@example.test");
    expect(known.status).toBe(200);
    expect(JSON.parse(known.body)).toEqual({ success: true, sendsEmail: false, message: NO_EMAIL_ANSWER });
    expect(stranger.body).toBe(known.body);
    // It was said before any account was looked up, so not even the time it took tells the two apart.
    expect([known.looked, stranger.looked, known.sent]).toEqual([[], [], []]);
  });

  it("CONTROL: with email set up it answers as before and sends the letter", async () => {
    for (const door of [() => true, undefined]) {
      const r = await ask(door, "here@example.test");
      expect(JSON.parse(r.body).sendsEmail).toBeUndefined();
      expect(r.sent).toEqual([["here@example.test"]]);
    }
  });
});
