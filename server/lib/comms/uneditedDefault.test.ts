import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES, platformTemplate } from "../../../shared/comms/defaults/templates";
import type { TemplateRow } from "../../repos/commsTemplates";
import { isUneditedDefault } from "./uneditedDefault";
import { WORDS_STATES, censusOf, classifyLiveWords } from "./wordsCensus";

/**
 * THE UNEDITED-DEFAULT RULE and the count built on it (the email-words work, PR 1).
 * A platform translation may stand in only for words that are still the platform's default; everything else is the village's own.
 */

const def = platformTemplate("gathering.reminder_day")!;
const words = (over: Partial<{ subject: string; preheader: string | null; bodyMd: string }> = {}) => ({ subject: def.subject, preheader: def.preheader, bodyMd: def.bodyMd, ...over });

describe("isUneditedDefault", () => {
  it("is true when the words come from the platform, because the village holds no row", () => {
    expect(isUneditedDefault({ ...words(), source: "platform" }, def)).toBe(true);
  });

  it("is true for an adopted copy of the CURRENT default, field for field", () => {
    expect(isUneditedDefault({ ...words(), source: "village" }, def)).toBe(true);
    // A raw repo row carries no `source`: a row is a village's.
    expect(isUneditedDefault(words(), def)).toBe(true);
  });

  it("is false for any edit, even one character in any one field", () => {
    expect(isUneditedDefault({ ...words({ subject: `${def.subject}!` }), source: "village" }, def)).toBe(false);
    expect(isUneditedDefault({ ...words({ preheader: "A new line" }), source: "village" }, def)).toBe(false);
    expect(isUneditedDefault({ ...words({ bodyMd: def.bodyMd.replace("Hi", "Hey") }), source: "village" }, def)).toBe(false);
    expect(isUneditedDefault({ ...words({ bodyMd: `${def.bodyMd}\n` }), source: "village" }, def)).toBe(false);
  });

  it("does not treat a blank preheader as a missing one, and treats a missing one as null", () => {
    const withNull = { ...def, preheader: null };
    expect(isUneditedDefault({ ...words({ preheader: "" }), source: "village" }, withNull)).toBe(false);
    expect(isUneditedDefault({ subject: def.subject, preheader: undefined as unknown as null, bodyMd: def.bodyMd }, withNull)).toBe(true);
  });

  it("is false for an editor's unsaved draft, even one that matches the default", () => {
    expect(isUneditedDefault({ ...words(), source: "draft" }, def)).toBe(false);
  });

  it("is false when there are no words or the key has no default at all", () => {
    expect(isUneditedDefault(null, def)).toBe(false);
    expect(isUneditedDefault(undefined, def)).toBe(false);
    expect(isUneditedDefault({ ...words(), source: "platform" }, null)).toBe(false);
    expect(isUneditedDefault({ ...words(), source: "village" }, undefined)).toBe(false);
  });

  it("reads an adopted copy of an OLDER default as edited, by design: its words are not the current default's", () => {
    // The platform raised this default's version after the village adopted the older words.
    const older = { ...words({ bodyMd: "Hi {{person.firstName}},\n\nAn earlier wording of the same email." }), source: "village" as const };
    expect(def.version).toBeGreaterThanOrEqual(1);
    expect(isUneditedDefault(older, def)).toBe(false);
  });

  it("holds for every default the platform ships: the default itself is unedited, whichever way it is read", () => {
    for (const t of DEFAULT_TEMPLATES) {
      expect(isUneditedDefault({ subject: t.subject, preheader: t.preheader, bodyMd: t.bodyMd, source: "village" }, t), t.key).toBe(true);
      expect(isUneditedDefault({ subject: t.subject, preheader: t.preheader, bodyMd: `${t.bodyMd}.`, source: "village" }, t), t.key).toBe(false);
    }
  });
});

const row = (over: Partial<TemplateRow>): TemplateRow => ({
  templateKey: "gathering.reminder_day",
  version: 1,
  subject: def.subject,
  preheader: def.preheader,
  bodyMd: def.bodyMd,
  layout: "plain",
  platformVersion: def.version,
  state: "live",
  editedBy: null,
  editedByName: null,
  createdAt: 1_700_000_000,
  ...over,
});

describe("classifyLiveWords", () => {
  it("names the four states a village row can be in", () => {
    expect(classifyLiveWords(row({}), def)).toBe("unedited");
    expect(classifyLiveWords(row({ subject: "Our own subject", editedBy: "user_placeholder" }), def)).toBe("edited");
    // An older adopted default: never touched by a person, from a platform version below the current one, words differ.
    const raised = { ...def, version: 3 };
    expect(classifyLiveWords(row({ bodyMd: "Hi,\n\nAn older wording.", platformVersion: 1, editedBy: null }), raised)).toBe("adopted_older");
    // The same words attributed to a person read as edited: provenance is all the database keeps.
    expect(classifyLiveWords(row({ bodyMd: "Hi,\n\nAn older wording.", platformVersion: 1, editedBy: "user_placeholder" }), raised)).toBe("edited");
    // Words that differ at the CURRENT version with no person are edited, not older.
    expect(classifyLiveWords(row({ bodyMd: "Hi,\n\nChanged.", platformVersion: 3, editedBy: null }), raised)).toBe("edited");
    expect(classifyLiveWords(row({ templateKey: "village.own", platformVersion: null }), null)).toBe("no_default");
  });
});

describe("censusOf", () => {
  it("counts every default key once, a key with no row as platform, and the totals add up", () => {
    const census = censusOf([
      row({}),
      row({ templateKey: "gathering.confirm", subject: "Edited subject", editedBy: "user_placeholder", platformVersion: 1 }),
    ]);
    expect(census.byKey["gathering.reminder_day"]).toBe("unedited");
    expect(census.byKey["gathering.confirm"]).toBe("edited");
    expect(census.byKey["gathering.changed"]).toBe("platform");
    expect(Object.keys(census.byKey).length).toBe(DEFAULT_TEMPLATES.length);
    expect(WORDS_STATES.reduce((n, s) => n + census.totals[s], 0)).toBe(DEFAULT_TEMPLATES.length);
    expect(census.rows).toBe(2);
    expect(census.totals).toMatchObject({ unedited: 1, edited: 1, platform: DEFAULT_TEMPLATES.length - 2, adopted_older: 0, no_default: 0 });
  });

  it("counts a village's own key as having no default", () => {
    const census = censusOf([row({ templateKey: "village.own.key", platformVersion: null })]);
    expect(census.byKey["village.own.key"]).toBe("no_default");
    expect(census.totals.no_default).toBe(1);
  });
});
