import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES_BY_KEY, WHY_YOU_GOT_THIS, platformTemplate } from "../../../shared/comms/defaults/templates";
import {
  PROOF_VILLAGE,
  PROOF_VILLAGE_BARE,
  englishHashes,
  hashDifferences,
  hashOutput,
  proofDefault,
  proofKeys,
  renderProof,
  untranslatedKeys,
  villageRowCases,
  type EnglishHashes,
} from "./emailWordsProof";
import { isUneditedDefault } from "./uneditedDefault";

/**
 * THE ENGLISH HASH TEST (the email-words work, PR 1).
 *
 * Every default email, rendered through the real path (`renderTemplate`, `readLiveWords`, `composeEmail`) with placeholder
 * values, must come out byte for byte as it did before the email-words work began. The hashes were recorded on main before
 * this change touched anything (server/lib/comms/emailWords.english.hashes.json). They cover the subject, the preheader, the
 * text part, the HTML (the footer, the postal address, the "why you got this" line, the preferences link and its words), and
 * the three lists of fields a render reports. They also cover a village row that is an unedited adopted copy, two rows a
 * village EDITED, and an adopted copy of an OLDER default, so the edited path is held to the same bytes.
 *
 * EVERY LATER PULL REQUEST IN THIS WORK MUST REPRODUCE THESE HASHES. A hash that moves is English that changed for a
 * reader; the pull request that moves one says which and why, and records the new hash in the same diff for a reviewer.
 */

const FIXTURE = path.join(import.meta.dirname, "emailWords.english.hashes.json");
const recorded = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as EnglishHashes;

describe("the English every default email says", () => {
  it("is byte for byte what was recorded, for every template key, its footer, and a village without a logo or address", async () => {
    const actual = await englishHashes();
    expect(hashDifferences(actual, recorded), "each line names a key and the part whose English changed").toEqual([]);
  });

  it("covers every default and the generic path words, so a new default has to be recorded", () => {
    const keys = Object.keys(recorded.templates).sort();
    expect(keys).toEqual([...proofKeys()].sort());
    expect(keys.length).toBeGreaterThanOrEqual(51);
    // Every default the platform ships is in the fixture.
    for (const key of Object.keys(DEFAULT_TEMPLATES_BY_KEY)) expect(recorded.templates[key], key).toBeDefined();
  });

  it("includes a village's edited words and an adopted copy, and renders them through the village's row", async () => {
    const cases = villageRowCases();
    expect(cases.map((c) => c.label).sort()).toEqual(["adopted-older", "adopted-unedited", "edited", "edited"]);
    for (const c of cases) {
      const email = await renderProof(c.key, { [c.key]: c.row });
      expect(email.source, c.key).toBe("village");
      expect(email.version, c.key).toBe(c.row.version);
      expect(hashOutput(email), `${c.key} (${c.label})`).toBe(recorded.villageRows[c.key].en);
    }
  });

  it("holds the rows to the unedited-default rule they are named for", () => {
    for (const c of villageRowCases()) {
      const unedited = isUneditedDefault(c.row, platformTemplate(c.key));
      expect(unedited, `${c.key} (${c.label})`).toBe(c.label === "adopted-unedited");
    }
  });

  it("a Spanish reader with no Spanish words written gets the EXACT English: not the footer, the language, the reason line or a date changes", async () => {
    // The email is Spanish only when its body composed in Spanish (server/lib/comms/translatedWords.ts); here none did, so the whole
    // email is English whatever the reader prefers: every key and the village's rows, hash for hash.
    // Until a template has platform Spanish (PR 3 onward: shared/comms/defaults/templatesEs.ts), and for any template a village edited.
    for (const key of untranslatedKeys()) {
      const es = await renderProof(key, {}, PROOF_VILLAGE, { lang: "es" });
      expect(hashOutput(es), `${key} for a Spanish reader`).toBe(recorded.templates[key].en);
      expect(es.html, key).toContain('<html lang="en">');
      const bare = await renderProof(key, {}, PROOF_VILLAGE_BARE, { lang: "es" });
      expect(hashOutput(bare), `${key} for a Spanish reader, a village with no logo or address`).toBe(recorded.templates[key].bare);
    }
    // The four village rows: the edited and the older adopted copy are exactly English for a Spanish reader whatever has Spanish; the
    // unedited adopted copy is English only while its template has none.
    for (const c of villageRowCases()) {
      const es = await renderProof(c.key, { [c.key]: c.row }, PROOF_VILLAGE, { lang: "es" });
      if (c.label === "adopted-unedited" && !untranslatedKeys().includes(c.key)) {
        expect(es.html, `${c.key} (${c.label}) has Spanish now`).toContain('<html lang="es">');
      } else {
        expect(hashOutput(es), `${c.key} (${c.label}) for a Spanish reader`).toBe(recorded.villageRows[c.key].en);
      }
    }
  });
});

describe("controls: one character of English moving is caught, by name", () => {
  it("a changed character in a default's body names that key", async () => {
    const original = DEFAULT_TEMPLATES_BY_KEY["gathering.confirm"];
    const table = DEFAULT_TEMPLATES_BY_KEY as Record<string, typeof original>;
    try {
      table["gathering.confirm"] = { ...original, bodyMd: original.bodyMd.replace("Hi", "Hey") };
      expect(table["gathering.confirm"].bodyMd).not.toBe(original.bodyMd);
      const diffs = hashDifferences(await englishHashes(), recorded);
      expect(diffs).toContain("gathering.confirm: en");
      expect(diffs).toContain("gathering.confirm: bare");
      // Only the key that moved is named.
      expect(diffs.filter((d) => !d.startsWith("gathering.confirm:"))).toEqual([]);
    } finally {
      table["gathering.confirm"] = original;
    }
    expect(hashDifferences(await englishHashes(), recorded)).toEqual([]);
  });

  it("a changed character in a footer reason line names the reason lines and the footers it reaches", async () => {
    const why = WHY_YOU_GOT_THIS as Record<string, string>;
    const original = why.gathering;
    try {
      why.gathering = original.replace("because", "since");
      const diffs = hashDifferences(await englishHashes(), recorded);
      expect(diffs).toContain("why: the reason lines");
      expect(diffs).toContain("gathering.confirm: footer");
    } finally {
      why.gathering = original;
    }
    expect(hashDifferences(await englishHashes(), recorded)).toEqual([]);
  });

  it("a village row one character off the default no longer matches the adopted copy's hash", async () => {
    const adopted = villageRowCases().find((c) => c.label === "adopted-unedited")!;
    const off = { ...adopted.row, bodyMd: adopted.row.bodyMd.replace("Hi", "Hey") };
    expect(off.bodyMd).not.toBe(adopted.row.bodyMd);
    const email = await renderProof(adopted.key, { [adopted.key]: off });
    expect(hashOutput(email)).not.toBe(recorded.villageRows[adopted.key].en);
    expect(isUneditedDefault(off, proofDefault(adopted.key))).toBe(false);
    // A trailing space renders the same words but is not the default byte for byte: the rule is the bytes, so it reads as edited.
    expect(isUneditedDefault({ ...adopted.row, bodyMd: `${adopted.row.bodyMd} ` }, proofDefault(adopted.key))).toBe(false);
  });

  it("the comparison reports a key that is missing from either side", () => {
    const fewer: EnglishHashes = { ...recorded, templates: Object.fromEntries(Object.entries(recorded.templates).slice(1)) };
    const first = Object.keys(recorded.templates)[0];
    expect(hashDifferences(fewer, recorded)).toContain(`${first}: no longer rendered`);
    expect(hashDifferences(recorded, fewer)).toContain(`${first}: not in the fixture`);
  });
});
