/**
 * The binding screens (EDIT_WORDS_SPEC section 6), held to the real files and the real built list of messages.
 *
 * The list of messages is dist/i18n/en.words.json, which `pnpm build` writes. With no build this fails and says how to
 * make one: a skipped run would prove nothing about which real sentences are closed.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PROTECTED_GROUPS, PROTECTED_PATHS, isProtectedMessage, protectedEntryFor, protectingScreen, type ProtectedGroup } from "./uiWordsProtected";
import { plainText, type Compiled } from "./uiWords";

const ROOT = path.resolve(import.meta.dirname, "..");
const LIST = path.join(ROOT, "dist", "i18n", "en.words.json");

interface Entry {
  m: Compiled;
  o: string[];
}
function messages(): Record<string, Entry> {
  if (!fs.existsSync(LIST)) throw new Error("dist/i18n/en.words.json is missing. Run `pnpm build` first: this test reads the real list of the built app.");
  return (JSON.parse(fs.readFileSync(LIST, "utf8")) as { messages: Record<string, Entry> }).messages;
}

/** One real message of each group: its English and the file it is used in. */
const REAL: ReadonlyArray<{ group: ProtectedGroup; text: string; file: string }> = [
  { group: "sign_in", text: "Sign in", file: "client/src/pages/Login.tsx" },
  { group: "sign_in", text: "You're still signed in.", file: "client/src/pages/Reset.tsx" },
  { group: "sign_in", text: "Sign in first, and you come straight back here to decide.", file: "client/src/pages/OAuthAuthorize.tsx" },
  { group: "payment", text: "Check before you send", file: "client/src/components/pay/PaySteps.tsx" },
  { group: "payment", text: "Which credits", file: "client/src/pages/Pay.tsx" },
  { group: "agreements", text: "Resident rights", file: "client/src/pages/RightsAndAgreements.tsx" },
  { group: "agreements", text: "Your password", file: "client/src/components/alignment/AlignButton.tsx" },
  { group: "consent_boxes", text: "I have read this and I agree to the background check.", file: "client/src/components/openProposal/ReferencesBlock.tsx" },
  { group: "leaving", text: "Before you erase a member", file: "client/src/components/yourList/ErasePrepPanel.tsx" },
  { group: "leaving", text: "Send privately", file: "client/src/components/rights/LeavingWellChapter.tsx" },
  { group: "voting", text: "Votes are locked. Nothing happens on a timer here: this decision is {0}.", file: "client/src/components/governance/VoteWidget.tsx" },
  { group: "value", text: "You receive", file: "client/src/components/SwapCard.tsx" },
  { group: "value", text: "Paid in full, with no ceiling. A piece of work that names its own amount.", file: "client/src/pages/Mint.tsx" },
];

describe("the binding screens (EDIT_WORDS_SPEC section 6)", () => {
  const list = messages();
  const byText = (text: string, file: string) =>
    Object.entries(list).find(([, e]) => e.o.includes(file) && plainText(e.m).startsWith(text.slice(0, 40)));

  it("names every group at least once", () => {
    for (const g of PROTECTED_GROUPS) expect(PROTECTED_PATHS.some((p) => p.group === g), g).toBe(true);
  });

  it("has an entry that names a real file or folder, with a screen it says", () => {
    const missing = PROTECTED_PATHS.filter((p) => !fs.existsSync(path.join(ROOT, p.path)) || !p.screen.trim()).map((p) => p.path);
    expect(missing).toEqual([]);
  });

  it("holds one real message from each group, found in the built list, and protects it", () => {
    const slips: string[] = [];
    for (const r of REAL) {
      const hit = byText(r.text, r.file);
      if (!hit) {
        slips.push(`${r.group}: no message "${r.text}" is used in ${r.file} any more; name another real one`);
        continue;
      }
      if (!isProtectedMessage(hit[1].o)) slips.push(`${r.group}: ${hit[0]} is not protected`);
      if (protectedEntryFor(r.file)?.group !== r.group && !protectedEntryFor(r.file)) slips.push(`${r.group}: ${r.file} is on no entry`);
    }
    expect(slips).toEqual([]);
    for (const g of PROTECTED_GROUPS) expect(REAL.some((r) => r.group === g), `a real message for ${g}`).toBe(true);
  });

  it("leaves an ordinary message open to change, and names the screen for a closed one", () => {
    const ordinary = Object.entries(list).find(([, e]) => e.o.length === 1 && e.o[0] === "client/src/pages/Fixes.tsx");
    expect(ordinary).toBeTruthy();
    expect(isProtectedMessage(ordinary![1].o)).toBe(false);
    expect(protectingScreen(ordinary![1].o)).toBeNull();
    expect(protectingScreen(["client/src/pages/Login.tsx"])).toBe("the sign-in page");
  });

  it("protects a sentence that is used on a protected screen and on an ordinary page too", () => {
    expect(isProtectedMessage(["client/src/pages/Fixes.tsx", "client/src/pages/Login.tsx"])).toBe(true);
  });

  it("fails closed: a message with no file named is protected", () => {
    expect(isProtectedMessage([])).toBe(true);
    expect(isProtectedMessage(undefined)).toBe(true);
    expect(isProtectedMessage(null)).toBe(true);
  });

  it("matches a folder by its path and never by a lookalike name", () => {
    expect(isProtectedMessage(["client/src/components/pay/PaySteps.tsx"])).toBe(true);
    expect(isProtectedMessage(["client/src/components/payroll/Table.tsx"])).toBe(false);
    expect(isProtectedMessage(["client/src/pages/Login.tsx.bak"])).toBe(false);
    expect(isProtectedMessage(["client\\src\\pages\\Login.tsx"])).toBe(true);
  });
});
