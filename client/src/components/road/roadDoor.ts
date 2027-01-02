/**
 * THE ONE DOOR TO THE ROAD (the lead, 2 Dec 2026, item 40 and 40c: Make this yours folds into the road as one setup
 * journey). In the garden the old Setup tab's address is served by the Ceiba (./../admin/ceiba/place.ts `serves`), so
 * every link ever sent to `/admin?tab=setup` lands on the road, marked with `from=setup`. This file says which stone it
 * opens, in one order:
 *
 *   1. a link to one field (`&setting=project.fiatCurrency`) opens the stone that holds that field, with the field's
 *      key kept in the address so the field takes focus (client/src/components/admin/settingFocus.ts); a link to one
 *      setup step (`&setting=step.needs`) opens the stone that holds that step. A link to a panel of the village's look
 *      (`&setting=look.menu`) never arrives here: the Library's Look and names serves it (./../admin/library/place.ts);
 *   2. after launch (the vote carried), the stone this person last worked on, so "Project Settings" goes back to it;
 *   3. otherwise the first stone not yet walked (the road's own `current`);
 *   4. and the road itself when none of those names a stone.
 *
 * "Last worked on" is the stone where this person last began a change or answered a row, kept in this browser only. A
 * browser that never kept one (a new device, private browsing) opens the first stone not yet walked instead.
 *
 * Pure apart from the two storage helpers, which never throw.
 */
import { stoneOfWizardField, stoneOfWizardStep, stepOfSetting, isRoadStoneId, type RoadStoneId } from "@shared/roadStones";

/** The mark the Ceiba puts on an address that came through the old Setup tab. */
export const SETUP_DOOR_PARAM = "from";
export const SETUP_DOOR_VALUE = "setup";

/** The browser key for the stone this person last worked on. */
export const LAST_STONE_KEY = "road.lastStone";

export interface DoorFacts {
  /** The field the address named (`setting=`), or null. */
  setting: string | null;
  /** The first stone not yet walked, from the road view; null when every stone is walked. */
  current: RoadStoneId | null;
  /** Whether the launch vote has carried. */
  launched: boolean;
  /** The stone this person last worked on, from this browser, or null. */
  remembered: RoadStoneId | null;
}

/** The stone the door opens, or null for the road itself. */
export function doorStone({ setting, current, launched, remembered }: DoorFacts): RoadStoneId | null {
  if (setting) {
    const step = stepOfSetting(setting);
    if (step) return stoneOfWizardStep(step).stone;
    const placed = stoneOfWizardField(setting);
    // A field the road's tables do not hold is not guessed at: the rest of the order decides, and the key stays in
    // the address in case the stone that opens holds it after all.
    if (placed.placed === "table") return placed.stone;
  }
  if (launched && remembered) return remembered;
  return current ?? remembered ?? null;
}

/** Whether an address's params came through the old Setup tab. */
export function cameThroughSetupDoor(params: Readonly<Record<string, string>>): boolean {
  return params[SETUP_DOOR_PARAM] === SETUP_DOOR_VALUE;
}

/** The params to carry on to the stone: everything the address asked for except the door's own mark. */
export function paramsPastDoor(params: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) if (k !== SETUP_DOOR_PARAM) out[k] = v;
  return out;
}

/** The stone this person last worked on in this browser, or null. Never throws. */
export function rememberedStone(): RoadStoneId | null {
  try {
    const v = window.localStorage.getItem(LAST_STONE_KEY);
    return isRoadStoneId(v) ? v : null;
  } catch {
    return null;
  }
}

/** Keep the stone this person is working on. Never throws: a browser that keeps nothing opens the current stone. */
export function rememberStone(stone: RoadStoneId): void {
  try {
    window.localStorage.setItem(LAST_STONE_KEY, stone);
  } catch {
    /* nothing kept; the door falls back to the first stone not yet walked */
  }
}
