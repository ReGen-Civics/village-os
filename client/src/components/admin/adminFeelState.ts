/**
 * Switches that live on this device: where Admin opens, the old dashboard's simpler menu, a tour, gentle quests,
 * the all-clear line, and the weekly recap. There is no quiet-hours switch.
 */
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { removeStored, storedText, writeStored } from "@/lib/safeStorage";
import { oldAdminOnDevice } from "./gardenMount/useGardenDial";
import type { NavGroup } from "./adminNavGroups";

export type FeelKey = "tour" | "quests" | "clear" | "recap";

const KEY: Record<FeelKey, string> = {
  tour: "admin.feel.tour",
  quests: "admin.feel.quests",
  clear: "admin.feel.clear",
  recap: "admin.feel.recap",
};

export function feelOn(key: FeelKey): boolean {
  return storedText("local", KEY[key]) !== "0";
}

export function setFeel(key: FeelKey, on: boolean): void {
  writeStored("local", KEY[key], on ? "1" : "0");
}

/** On the old dashboard an admin sees every tab; a steward starts on Today and Inbox until they ask for the rest. */
export function simpleNav(role: string | undefined): boolean {
  if (role === "admin" || role === "founder") return false;
  return storedText("local", "admin.feel.everything") !== "1";
}

export function showEverything(): void {
  writeStored("local", "admin.feel.everything", "1");
}

export function limitNav(groups: NavGroup[], simple: boolean): NavGroup[] {
  if (!simple) return groups;
  const keep = new Set(["home", "submissions", "feedback"]);
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => keep.has(item.key)) }))
    .filter((group) => group.items.length > 0);
}

const ON_THE_FIRE = "admin.opensOnTheFire";

/** "Open on the Fire instead of the grounds" (the founder's yes, 28 Nov 2026, question 37): on this device, off until ticked. */
export const opensOnTheFire = (): boolean => storedText("local", ON_THE_FIRE) === "1";
export function setOpensOnTheFire(on: boolean): void {
  if (on) writeStored("local", ON_THE_FIRE, "1");
  else removeStored("local", ON_THE_FIRE);
}

/**
 * The address Admin starts from: the one that was asked for, and the Fire's Today where a bare /admin was and this device opens there.
 * Never on a device that chose the old dashboard: a place's address is the garden's, and would take the person out of it.
 */
export const firstSearch = (): string => window.location.search || (opensOnTheFire() && !oldAdminOnDevice() ? "?place=fire&view=today" : "");

/** Said where the tour draws it: `tourStepWords`, called while the card renders. */
export const TOUR_STEPS: readonly MessageDescriptor[] = [
  msg({ message: "This is Today. Start here each visit.", context: "admin tour, step 1" }),
  msg({ message: "The inbox holds requests, notes, and Sera tasks.", context: "admin tour, step 2" }),
  msg({ message: "Connections shows what is working.", context: "admin tour, step 3" }),
  msg({ message: "What is this room? explains the page you have open.", context: "admin tour, step 4" }),
  msg({ message: "You are set. Nothing you saw here changed anything.", context: "admin tour, the last step" }),
];

/** The old dashboard's step 4: its button reads "What is this?". */
const OLD_STEP_4 = msg({ message: "What is this? explains the page you have open.", context: "admin tour, step 4" });

export function tourStepWords(step: number, garden = true): string {
  return i18n._(step === 3 && !garden ? OLD_STEP_4 : TOUR_STEPS[step]);
}

export function weekKey(now = new Date()): string {
  const start = new Date(now);
  const day = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - day);
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
}

export function bumpWeek(now = new Date()): number {
  const key = "admin.weekCount";
  const week = weekKey(now);
  let count = 1;
  try {
    const parsed = JSON.parse(storedText("local", key) || "null") as { week?: string; count?: number } | null;
    if (parsed?.week === week && typeof parsed.count === "number") count = parsed.count + 1;
  } catch { /* start the week over */ }
  writeStored("local", key, JSON.stringify({ week, count }));
  return count;
}

export function weekCount(now = new Date()): number {
  try {
    const parsed = JSON.parse(storedText("local", "admin.weekCount") || "null") as { week?: string; count?: number } | null;
    if (parsed?.week === weekKey(now) && typeof parsed.count === "number") return parsed.count;
  } catch { /* no recap yet */ }
  return 0;
}
