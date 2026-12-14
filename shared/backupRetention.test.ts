/**
 * THE ERASURE PROMISE NAMES HOW LONG BACKUPS KEEP AN EARLIER COPY (the lead, 14 Dec 2026, Technical Operations' note
 * 104), and says nothing about backups until Technical Operations sets that number: never a guess.
 */
import { describe, expect, it } from "vitest";
import { BACKUP_COPY_DAYS, withBackupLine } from "./backupRetention";
import { LANGUAGES } from "./applicantWords";

const promise = "Erase your details? This can't be undone.";
const line = (days: number) => `Backups keep an earlier copy for up to ${days} days, then that goes too.`;

describe("the backup line on the erasure promise", () => {
  it("is said once a number is set, and never before", () => {
    expect(withBackupLine(promise, line, 35)).toBe(`${promise} Backups keep an earlier copy for up to 35 days, then that goes too.`);
    expect(withBackupLine(promise, line, null)).toBe(promise);
    // Nothing that is not a whole number of days above zero reads as a period.
    for (const bad of [0, -1, 2.5, Number.NaN]) expect(withBackupLine(promise, line, bad)).toBe(promise);
  });

  it("follows the constant: unset today, so the promise stands alone until Technical Operations fills it", () => {
    expect(withBackupLine(promise, line)).toBe(BACKUP_COPY_DAYS == null ? promise : `${promise} ${line(BACKUP_COPY_DAYS)}`);
  });

  it("the applicant's words carry the sentence in each language, with the number in it", () => {
    for (const [lang, words] of Object.entries(LANGUAGES)) {
      const said = (words as any).status.erase.backups(35) as string;
      expect(said, lang).toContain("35");
    }
  });
});
