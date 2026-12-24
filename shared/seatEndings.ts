/**
 * WHY A SEATING ENDED, where the village wrote the reason itself.
 *
 * A renewal ends one seating and opens the next, and its record names the application whose terms the new one holds. That
 * id is for whoever reads the record. A page says the renewal in words (client/src/components/profile/EndedReason.tsx).
 * Written and read here, so the two cannot drift apart. A reason a person typed is shown as they typed it.
 */
export const renewedOnTermsOf = (applicationId: string): string => `Renewed on the terms of ${applicationId}.`;

export const isRenewal = (reason: string | null | undefined): boolean => /^Renewed on the terms of \S+$/.test(reason ?? "");
