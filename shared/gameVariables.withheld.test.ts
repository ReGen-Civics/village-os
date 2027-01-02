/**
 * The anonymous mechanics feed lists every dial and withholds a value that can
 * carry a credential. On 2026-10-05 Amora's `GET /api/game/mechanics` was
 * publishing `tokens.base_rpc_url` as a full Alchemy endpoint, key in the path,
 * to anyone who asked. These pin the flag on that dial, the shape check that
 * covers a dial nobody flagged, and what the feed sends in place of the value.
 *
 * Every key below is fake on purpose and says so.
 */
import { describe, expect, it } from "vitest";
import {
  VARIABLES,
  VARIABLES_BY_KEY,
  looksLikeCredential,
  publicValueFields,
  withheldFromPublic,
} from "./gameVariables";

const FAKE_ALCHEMY = "https://base-mainnet.g.alchemy.com/v2/FAKE-key-not-real-0000";

describe("looksLikeCredential", () => {
  it.each([
    [FAKE_ALCHEMY, "a provider key in the path"],
    ["https://mainnet.infura.io/v3/00000000000000000000000000000000", "an Infura project id"],
    ["https://api.example.org/data?apikey=FAKE", "a key in the query"],
    ["https://api.example.org/data?a=1&access_token=FAKE", "a token in the query"],
    ["https://user:FAKE@rpc.example.org/", "a password in the address"],
  ])("recognises %s (%s)", (value) => {
    expect(looksLikeCredential(value)).toBe(true);
  });

  it.each([
    "https://mainnet.base.org",
    "https://app.hypha.earth/dho/a-village",
    "0x1111111111111111111111111111111111111111",
    "https://example.org/keys?page=2",
    "105",
    "",
  ])("leaves %j alone", (value) => {
    expect(looksLikeCredential(value)).toBe(false);
  });
});

describe("the RPC dial", () => {
  it("is flagged, so its value is withheld even when it holds no key yet", () => {
    expect(VARIABLES_BY_KEY["tokens.base_rpc_url"].withheld).toBe(true);
    expect(withheldFromPublic({ withheld: true, value: "https://mainnet.base.org" })).toBe(true);
  });

  it("is one of two flagged dials today, so a new flag is a decision someone made on purpose", () => {
    // ops.crash_alert_recipients (2026-11-24): its value is a list of email addresses (shared/crashAlerts.ts).
    expect(VARIABLES.filter((v) => v.withheld).map((v) => v.key).sort()).toEqual(["ops.crash_alert_recipients", "tokens.base_rpc_url"]);
  });
});

describe("publicValueFields", () => {
  it("sends an ordinary dial's value through untouched", () => {
    expect(publicValueFields({ default: "100", value: "105", parsed: 105 })).toEqual({
      default: "100",
      value: "105",
      parsed: 105,
      withheld: false,
    });
  });

  it("keeps a flagged dial listed, withholds its value, and keeps its public default", () => {
    const out = publicValueFields({ withheld: true, default: "https://mainnet.base.org", value: FAKE_ALCHEMY, parsed: FAKE_ALCHEMY });
    expect(out).toEqual({ default: "https://mainnet.base.org", value: "", parsed: null, withheld: true });
    expect(JSON.stringify(out)).not.toContain("FAKE-key");
  });

  it("withholds a credential-shaped value on a dial nobody flagged", () => {
    const out = publicValueFields({ default: "", value: FAKE_ALCHEMY, parsed: FAKE_ALCHEMY });
    expect(out.withheld).toBe(true);
    expect(JSON.stringify(out)).not.toContain("FAKE-key");
  });
});

describe("a password in the address, read in one pass", () => {
  /** The pattern looksLikeCredential used for this, kept here only to be compared against. */
  const oldPattern = /^[a-z][a-z0-9+.-]*:\/\/[^/?#\s@]*:[^/?#\s@]*@/i;

  /** Every string of the alphabet up to a length. */
  const everyString = (alphabet: string[], max: number): string[] => {
    let level = [""];
    const all = [""];
    for (let n = 0; n < max; n += 1) {
      level = level.flatMap((s) => alphabet.map((c) => s + c));
      all.push(...level);
    }
    return all;
  };

  it("gives the same answer as before, for every short string that could tell the two apart", () => {
    // None of these can match the other two shapes (no `/v2/`, no `=`), so the answer is this shape's alone.
    const tails = everyString(["u", ":", "@", "/", "?", "#", " ", "\n"], 5);
    for (const head of ["a://", "A+b.c-1://", "://", "a:/", "1a://", "a//", " a://", "a:// "]) {
      for (const tail of tails) {
        const value = head + tail;
        expect(looksLikeCredential(value), JSON.stringify(value)).toBe(oldPattern.test(value));
      }
    }
  });

  it("still recognises a password and still leaves an address without one alone", () => {
    expect(looksLikeCredential("https://user:FAKE@rpc.example.org/")).toBe(true);
    expect(looksLikeCredential("postgres://u:FAKE@db.example.org:5432/x")).toBe(true);
    expect(looksLikeCredential("https://rpc.example.org:8545/path@x:y")).toBe(false);
    expect(looksLikeCredential("https://user@rpc.example.org/")).toBe(false);
    expect(looksLikeCredential("mailto:someone@example.org")).toBe(false);
    expect(looksLikeCredential("see https://user:FAKE@rpc.example.org/")).toBe(false);
  });

  it("stays quick on a long text", () => {
    const many = 60_000;
    const started = performance.now();
    for (const ch of ["u", ":", "@", "/"]) {
      const row = ch.repeat(many);
      expect(looksLikeCredential(`a://${row}`), ch).toBe(false);
      expect(looksLikeCredential(`a://${row}@host`), ch).toBe(ch === ":");
      expect(looksLikeCredential(`a://${row}:FAKE@host`), ch).toBe(ch === "u" || ch === ":");
    }
    expect(performance.now() - started).toBeLessThan(200);
  });
});
