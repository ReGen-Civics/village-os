/**
 * THE LAST CHARACTERS OF A KEY, AND THE CONNECTOR'S RESULT (server/lib/agentMcp.ts `namesLastCharacters`, 30 Dec 2026).
 *
 * A person setting a key up reads that it is set, where it lives and its last four characters. A result of the
 * connector holds that a key is set and where it lives, and none of its characters. The filter decides by a field's
 * name, so this file holds the names to the places that make them, with no database:
 *
 *   the name      a field named for a key's last characters is left out, however the name is spelled, and the fields
 *                 beside it stay
 *   the store     `secretStatus` (server/lib/secrets.ts) is asked about every slot with a made-up key, set on the host
 *                 and typed by a person. Its answer has the fields this file lists and no other, and every field
 *                 that holds a part of the key has a name the filter leaves out. A part of a key under a new name
 *                 fails here
 *   the page      the set-up page's whole answer (`setupGameMap`, server/routes/setupGame.ts), every village key
 *                 planted with a made-up ending, is walked value by value after the filter: no ending is left, and
 *                 every handle still says whether it is planted and where from
 *   the makers    every file that takes the last four characters of a text is listed here with the name it shows
 *                 them under. A new one fails here until it is listed under a name the filter leaves out
 *
 * server/agentKeyParts.routes.e2e.test.ts asks a built server for every read, as an agent, and looks through the
 * whole of each answer.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { isRedactedKey, namesLastCharacters, redactToolResult } from "./agentMcp";
import { SECRET_KEYS, envNameFor, loadSecrets, putSecret, secretStatus, type SecretKey } from "./secrets";
import { setupGameMap, type HandleReader } from "../routes/setupGame";

const ROOT = path.join(__dirname, "..", "..");

/** A made-up key for one slot: sixteen characters no field name and no slot name holds, different for every slot. */
const madeUp = (n: number) => `MadeUp_Qz7Xk9Wm${String(n).padStart(2, "0")}Rt5Vb8N${String.fromCharCode(65 + (n % 26))}`;

/** Every run of three characters of a text. */
const runsOf = (text: string) => Array.from({ length: Math.max(0, text.length - 2) }, (_, i) => text.slice(i, i + 3));

/** Where a value holds a part of a key: each place as a path of names. */
function placesHolding(value: unknown, parts: readonly string[], at: string[] = [], out: string[][] = []): string[][] {
  if (typeof value === "string") {
    if (parts.some((p) => value.includes(p))) out.push(at);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => placesHolding(v, parts, [...at, String(i)], out));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) placesHolding(v, parts, [...at, k], out);
  }
  return out;
}

describe("a field named for the last characters of a key", () => {
  /** The two names the server uses today, and other ways the same thing is spelled. */
  const NAMED = ["last4", "urlLast4", "last_4", "last_four", "lastFour", "LAST4", "keyLast4", "key_last_4", "last4Chars", "lastFourCharacters", "last-4-digits", "tokenLast4"];
  /** Names beside it that say a key is set, where and when, and names that only look alike. */
  const KEPT = ["configured", "planted", "source", "setAt", "setBy", "keySet", "secretsKeySet", "atRest", "unreadable", "last", "lastReportAt", "lastFourWeeks", "blast4", "at4", "four", "latest", "lastSeenAt"];

  it("is left out of a connector result, however the name is spelled", () => {
    for (const name of NAMED) {
      expect([name, namesLastCharacters(name), isRedactedKey(name)]).toEqual([name, true, true]);
      expect(redactToolResult({ configured: true, [name]: "Vb8N" }), name).toEqual({ configured: true });
    }
  });

  it("leaves the fields that say a key is set, where and when, and a name that only looks alike", () => {
    for (const name of KEPT) {
      expect([name, namesLastCharacters(name)]).toEqual([name, false]);
      expect(redactToolResult({ [name]: "kept" }), name).toEqual({ [name]: "kept" });
    }
  });

  it("is left out at any depth, in a list and in a record, and the record beside it stays whole", () => {
    const answer = { seeds: { one: { handles: [{ store: "village-secret", name: "resend_api_key", planted: true, source: "env", last4: "Vb8N" }] } }, calendars: [{ id: "c1", urlHost: "calendar.example", urlLast4: "Vb8N" }], ownCalendars: { "c-garden": { host: "calendar.example", last4: "Vb8N", status: "ok" } }, waiting: [{ id: "p1", slot: "resend_api_key", last4: "Vb8N" }] };
    expect(redactToolResult(answer)).toEqual({ seeds: { one: { handles: [{ store: "village-secret", name: "resend_api_key", planted: true, source: "env" }] } }, calendars: [{ id: "c1", urlHost: "calendar.example" }], ownCalendars: { "c-garden": { host: "calendar.example", status: "ok" } }, waiting: [{ id: "p1", slot: "resend_api_key" }] });
  });
});

describe("the secrets store's answer about a key, field by field", () => {
  /** What `secretStatus` answers with. A field added there is named here by a person, who says whether it holds a part of a key. */
  const FIELDS = ["atRest", "configured", "key", "last4", "setAt", "setBy", "source", "unreadable"];
  /** A store with nothing in it, and a made-up key to seal with. No database. */
  const nowhere = { query: async () => [[]] } as never;
  const sealing = { VILLAGE_SECRETS_KEY: "ab".repeat(32) } as NodeJS.ProcessEnv;
  /** Every slot, each with its own made-up key, and the host variable that can fill it where there is one. */
  const slots = SECRET_KEYS.map((slot, n) => ({ slot, variable: envNameFor(slot), value: madeUp(n) }));
  /** The store's answer for one slot, both ways a key gets there: set on the host, and typed by a person. */
  const answers: Array<{ slot: SecretKey; how: "env" | "admin"; value: string; status: Record<string, unknown> }> = [];

  beforeAll(async () => {
    await loadSecrets(nowhere, sealing);
    for (const { slot, variable, value } of slots) {
      if (variable) answers.push({ slot, how: "env", value, status: { ...secretStatus(slot, { ...sealing, [variable]: value }) } });
    }
    for (const { slot, value } of slots) {
      await putSecret(nowhere, slot, value, "a-person", sealing);
      answers.push({ slot, how: "admin", value, status: { ...secretStatus(slot, sealing) } });
    }
  });

  it("asks about every slot as typed by a person, and about every slot a host variable can fill", () => {
    expect(answers.filter((a) => a.how === "admin").map((a) => a.slot)).toEqual([...SECRET_KEYS]);
    expect(answers.filter((a) => a.how === "env").length).toBeGreaterThan(10);
    for (const a of answers) expect([a.slot, a.how, a.status.configured, a.status.source]).toEqual([a.slot, a.how, true, a.how]);
  });

  it("has the fields this file lists and no other, so a new field is read by a person before it ships", () => {
    for (const a of answers) expect([a.slot, a.how, Object.keys(a.status).sort()]).toEqual([a.slot, a.how, FIELDS]);
  });

  it("holds a part of the key under a name the connector leaves out, and under no other name", () => {
    for (const a of answers) {
      const holding = placesHolding(a.status, runsOf(a.value)).map((p) => p.join("."));
      // The check is about something: the store does show a person the last four.
      expect([a.slot, a.how, holding]).toEqual([a.slot, a.how, ["last4"]]);
      expect([a.slot, a.how, holding.filter((field) => !isRedactedKey(field))]).toEqual([a.slot, a.how, []]);
    }
  });

  it("comes through the connector's filter saying the key is set and where it lives, with none of its characters", () => {
    for (const a of answers) {
      const handed = redactToolResult(a.status) as Record<string, unknown>;
      expect([a.slot, a.how, handed.configured, handed.source]).toEqual([a.slot, a.how, true, a.how]);
      expect([a.slot, a.how, placesHolding(handed, runsOf(a.value))]).toEqual([a.slot, a.how, []]);
      expect([a.slot, a.how, Object.keys(handed).sort()]).toEqual([a.slot, a.how, FIELDS.filter((f) => f !== "last4")]);
    }
  });
});

describe("the set-up page's whole answer, through the connector's filter", () => {
  /** Every village key planted, each with its own made-up ending. */
  const endings = new Map<string, string>();
  const reader: HandleReader = {
    secret(slot) {
      if (!endings.has(slot)) endings.set(slot, madeUp(endings.size).slice(-4));
      return { configured: true, source: endings.size % 2 ? "admin" : "env", last4: endings.get(slot)! };
    },
    env: () => true,
  };
  const page = setupGameMap("Example Village", "before-launch", reader, () => "members");
  const handles = (answer: any): any[] => Object.values(answer?.seeds ?? {}).flatMap((s: any) => s.handles ?? []);

  it("shows a person the last four of every planted village key", () => {
    const shown = handles(page).filter((h) => typeof h.last4 === "string");
    expect(shown.length).toBeGreaterThan(5);
    expect(shown.length).toBe(endings.size);
    expect(placesHolding(page, Array.from(endings.values())).length).toBe(shown.length);
  });

  it("hands an agent the same page with no ending anywhere in it, and every handle still says whether it is planted and where from", () => {
    const handed = redactToolResult(page) as any;
    expect(placesHolding(handed, Array.from(endings.values()))).toEqual([]);
    expect(Object.keys(handed).sort()).toEqual(Object.keys(page).sort());
    expect(handles(handed).length).toBe(handles(page).length);
    expect(handles(handed).map((h) => [h.store, h.name, h.planted, h.source])).toEqual(handles(page).map((h) => [h.store, h.name, h.planted, h.source]));
    expect(handles(handed).some((h) => "last4" in h)).toBe(false);
  });
});

describe("every place the server writes `.slice(-4)`, the one way it takes a key's last four characters today", () => {
  /**
   * Each file that does it, how many times, and the name the characters are shown under. A person adds a line here
   * with the name, and the name is one the connector leaves out.
   */
  const TAKES_THE_LAST_FOUR: Readonly<Record<string, { times: number; shownAs: string }>> = {
    "server/lib/externalCalendars.ts": { times: 1, shownAs: "urlLast4" },
    "server/lib/memberSecrets.ts": { times: 1, shownAs: "last4" },
    "server/lib/plantingRequests.ts": { times: 1, shownAs: "last4" },
    "server/lib/secrets.ts": { times: 5, shownAs: "last4" },
    "shared/orgRedemptions.ts": { times: 1, shownAs: "payToLast4" },
  };

  const sources = (dir: string): string[] =>
    fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) return e.name === "node_modules" || e.name === "testkit" ? [] : sources(rel);
      return e.name.endsWith(".ts") && !e.name.includes(".test.") ? [rel] : [];
    });
  /** Comments out, so a sentence about it is not a place that does it. */
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

  it("is listed here, with the name it shows them under", () => {
    const found: Record<string, number> = {};
    for (const file of [...sources("server"), ...sources("shared")]) {
      const times = (code(fs.readFileSync(path.join(ROOT, file), "utf8")).match(/\.slice\(\s*-4\s*\)/g) ?? []).length;
      if (times) found[file] = times;
    }
    expect(found).toEqual(Object.fromEntries(Object.entries(TAKES_THE_LAST_FOUR).map(([file, v]) => [file, v.times])));
  });

  it("shows them under a name the connector leaves out, and the file uses that name", () => {
    for (const [file, { shownAs }] of Object.entries(TAKES_THE_LAST_FOUR)) {
      expect([file, shownAs, isRedactedKey(shownAs)]).toEqual([file, shownAs, true]);
      // The name is in the file itself, or for the pay details in the file that shows them (server/lib/orgRedemptions.ts).
      const where = file === "shared/orgRedemptions.ts" ? "server/lib/orgRedemptions.ts" : file;
      expect([where, fs.readFileSync(path.join(ROOT, where), "utf8").includes(shownAs)]).toEqual([where, true]);
    }
  });
});
