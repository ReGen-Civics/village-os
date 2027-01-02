/**
 * A LOCKED-OUT FOUNDER'S WAY BACK IN: who may claim, which letter goes with it, and what "forgot password" says.
 * The door itself, over the built server: server/founderWayBack.e2e.test.ts.
 */
import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { mailResultOf } from "./lib/comms/mailer";
import { emergencyAddress } from "./lib/passwordDoors";
import { claimLetterFor, mayClaim, NO_EMAIL_ANSWER, type OldPassword, passwordLetter, register, type RecoveryDeps } from "./routes/authRecovery";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

describe("who may claim", () => {
  const at = (i: Partial<Parameters<typeof mayClaim>[0]>) => mayClaim({ bootstrapped: true, address: "a@example.test", breakGlass: "a@example.test", ...i });

  it("lets anybody with the server's password make the first founder, and after that one address alone", () => {
    expect(at({ bootstrapped: false, address: "b@example.test", breakGlass: "" })).toBe(true);
    expect(at({})).toBe(true);
    expect(at({ address: "b@example.test" })).toBe(false);
  });

  it("lets nobody in on a server that names no address, and never an empty one", () => {
    for (const address of ["a@example.test", ""]) expect(at({ address, breakGlass: "" }), address).toBe(false);
    expect(at({ address: "", bootstrapped: false })).toBe(false);
  });
});

describe("the one address a server names", () => {
  it("reads it past spaces and capitals, and reads a list or half an address as nobody", () => {
    expect(emergencyAddress("  Founder@Example.Test ")).toBe("founder@example.test");
    for (const raw of [undefined, "", "  ", "a@example.test, b@example.test", "a@example.test;b@example.test", "a@example.test b@example.test", "founder"]) {
      expect(emergencyAddress(raw), String(raw)).toBe("");
    }
  });
});

describe("which letter goes with it", () => {
  const at = (bootstrapped: boolean, account: "new" | "no password" | "ended" | "works") =>
    claimLetterFor({ bootstrapped, isNew: account === "new", hadPassword: account === "ended" || account === "works", hasPassword: account === "works" });

  it("names the emergency claim every time it is one, and what became of the old password", () => {
    expect(at(true, "works")).toEqual({ kind: "founder_way_back", old: "works" });
    expect(at(true, "ended")).toEqual({ kind: "founder_way_back", old: "ended" });
    expect(at(true, "no password")).toEqual({ kind: "founder_way_back", old: "none" });
    expect(at(true, "new")).toEqual({ kind: "founder_way_back", old: "newAccount" });
  });

  it("keeps the first claim as it was: a first password, or none to give", () => {
    expect(at(false, "new")).toEqual({ kind: "founder_created" });
    expect(at(false, "no password")).toEqual({ kind: "founder_claim" });
    expect(at(false, "ended")).toEqual({ kind: "founder_claim" });
    expect(at(false, "works")).toBeNull();
  });
});

describe("the letter to the founder", () => {
  const letter = (lang: "en" | "es", old: OldPassword) => passwordLetter("founder_way_back", { escapeHtml, village: "Rio <Verde>", url: "https://v.example/set-password?token=t", lang, old });

  it("says who could have asked and what ends every link, and never that nothing has changed", () => {
    const l = letter("en", "works");
    expect(l.origin).toBe("auth.founder_claim");
    expect(l.html).toContain("emergency password of Rio &lt;Verde&gt;'s server");
    expect(l.html).toContain('<a href="https://v.example/set-password?token=t">');
    expect(l.html).toContain("set a new password with the link above, which ends every other link");
    expect(l.html).not.toMatch(/nothing has changed|ignore/i);
    expect(letter("es", "works").html).toContain("defina una contraseña nueva con el enlace de arriba, lo que anula cualquier otro enlace");
    // The person who asked holds the same link, and it works once: spent, it needs another way on.
    expect(l.html).toContain("If the link no longer works, use “Forgot your password?” on the sign-in page.");
    expect(letter("es", "works").html).toContain("Si el enlace ya no funciona, use «¿Olvidó su contraseña?» en la página de inicio de sesión.");
  });

  it("says of the old password only what is so", () => {
    const said = {
      en: { works: "Your old password works", ended: "Your old password has stopped working", newAccount: "This address had no account here" },
      es: { works: "Su contraseña anterior funciona", ended: "Su contraseña anterior dejó de funcionar", newAccount: "Esta dirección no tenía cuenta aquí" },
    };
    for (const lang of ["en", "es"] as const) {
      for (const old of ["works", "ended", "newAccount", "none"] as const) {
        const held = Object.entries(said[lang]).filter(([, s]) => letter(lang, old).html.includes(s)).map(([k]) => k);
        expect(held, `${lang}, ${old}`).toEqual(old === "none" ? [] : [old]);
      }
    }
  });
});

describe("a letter that did not go", () => {
  it("tells the village's own do-not-write list from a refusal by the provider", () => {
    const at = (reason: "suppressed" | "rejected") => mailResultOf({ status: "skipped", messageId: null, reason });
    expect([at("suppressed").reason, at("rejected").reason]).toEqual(["suppressed", "rejected"]);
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
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth/forgot-password`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }); // module-review-ok: a test calling the server it started itself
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
    // The request goes the way it always went, for both alike: Sent mail then shows the letter that did not go.
    expect([known.looked.length, stranger.looked.length]).toEqual([1, 1]);
    expect([known.sent, stranger.sent]).toEqual([[["here@example.test"]], []]);
  });

  it("CONTROL: with email set up it answers as before and sends the letter", async () => {
    for (const door of [() => true, undefined]) {
      const r = await ask(door, "here@example.test");
      expect(JSON.parse(r.body).sendsEmail).toBeUndefined();
      expect(r.sent).toEqual([["here@example.test"]]);
    }
  });
});
