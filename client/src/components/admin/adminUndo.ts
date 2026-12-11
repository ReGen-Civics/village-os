/**
 * The admin's name for the Undo wait. The wait itself lives in `@/lib/undoHold` since 11 Dec 2026, so a member route's
 * page (an application's decide panel, pages/OpenProposal.tsx) can hold a press without reaching `components/admin/`.
 * One module, so one press waits at a time whichever path imported it.
 */
export * from "@/lib/undoHold";
