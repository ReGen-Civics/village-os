/**
 * HOW LONG BACKUPS KEEP AN EARLIER COPY AFTER ERASURE (the lead, 14 Dec 2026, answering Technical Operations' note 104
 * on #2410: "yes"). Database binlogs and volume backups keep earlier copies after a person's details are erased, so the
 * erasure promise says for how long.
 *
 * ONE NUMBER, in days, set by Technical Operations from the host's real retention. Until it is set (null) the promise
 * says nothing about backups, never a guess: the sentence appears beside "Erase my details" on an applicant's page and
 * "Delete my account" in a member's settings once this holds a number. The two sentences are
 * `erase.backups` in shared/applicantWords.ts and the one in client/src/components/NotifyPrefsPanel.tsx.
 */
export const BACKUP_COPY_DAYS: number | null = null;

/** The promise with its backup sentence, when a number is set; the promise alone otherwise. */
export function withBackupLine(promise: string, line: (days: number) => string, days: number | null = BACKUP_COPY_DAYS): string {
  return days != null && Number.isInteger(days) && days > 0 ? `${promise} ${line(days)}` : promise;
}
