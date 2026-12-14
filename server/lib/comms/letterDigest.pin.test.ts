import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { letterCanonical, type LetterDraft } from "../../../shared/comms/letters";
import { letterHash } from "./letters";

/**
 * THE LETTER'S APPROVAL DIGEST STAYS ON THE ENGLISH SOURCE (the email-words work, PR 1).
 *
 * `letterHash` (server/lib/comms/letters.ts) is the SHA-256 of `letterCanonical` (shared/comms/letters.ts): the words the
 * author wrote, the frame and the audience. A confirmation is bound to it: change one character after the preview and the old
 * confirmation is refused. It is computed on the AUTHOR'S draft, once, before any recipient is looked at, so a letter that is
 * later rendered in each recipient's language is still one letter with one digest. These tests pin the digest of a fixed draft
 * to a literal, show that a language never enters it, and hold every call in the sender to a draft.
 */
const draft: LetterDraft = {
  subject: "Subject placeholder",
  preheader: "Preview line",
  bodyMd: "Hi {{person.firstName}},\n\nBody of the letter.",
  layout: "plain",
  audience: { kind: "members" },
};

describe("the letter digest", () => {
  it("is a fixed function of the author's words, frame and audience", () => {
    expect(letterCanonical(draft)).toBe(JSON.stringify(["Subject placeholder", "Preview line", "Hi {{person.firstName}},\n\nBody of the letter.", "plain", { kind: "members" }]));
    expect(letterHash(draft)).toBe("143e51d9fed9f84353f56acf6e14ceefc400dda4ca996261eaa8ecb00cd5694a");
  });

  it("ignores a language, however it is carried: the digest is of the English source whatever is sent", () => {
    const withLang = { ...draft, lang: "es", language: "es", locale: "es-CR" } as unknown as LetterDraft;
    expect(letterHash(withLang)).toBe(letterHash(draft));
    expect(letterCanonical).toHaveLength(1);
  });

  it("moves when any of the author's fields moves", () => {
    for (const changed of [{ subject: "Subject placeholder." }, { preheader: null }, { bodyMd: `${draft.bodyMd} ` }, { audience: { kind: "everyone" as const } }]) {
      expect(letterHash({ ...draft, ...changed }), JSON.stringify(Object.keys(changed))).not.toBe(letterHash(draft));
    }
  });

  it("is computed in the sender only from a draft, never from a rendered email", () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, "letters.ts"), "utf8");
    const calls = Array.from(source.matchAll(/\bletterHash\(([^)]*)\)/g)).map((m) => m[1].trim());
    const sites = calls.filter((a) => !a.startsWith("d:"));
    expect(sites.length, "the sender computes the digest at its preview, its send and its resend").toBeGreaterThanOrEqual(3);
    for (const arg of sites) expect(arg, "an argument that is a draft").toMatch(/^(draft|d)$/);
  });
});
