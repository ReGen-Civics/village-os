/**
 * The old doors read the garden lane's dial and choice under the same names and the same way
 * (client/src/lib/roadDoor.ts). A test may import the admin folder; the page may not.
 */
import { describe, expect, it } from "vitest";
import { GARDEN_DIAL, GARDEN_DIAL_KEPT, GARDEN_OLD_ADMIN_KEY, gardenDialFrom, oldAdminKey } from "@/components/admin/gardenMount/useGardenDial";
import { DOOR_DIAL, DOOR_DIAL_KEPT, DOOR_OLD_ADMIN_KEY, doorDialFrom, doorOldAdminKey } from "./roadDoor";

describe("the old doors read the garden's dial as the garden does", () => {
  it("under the same names", () => {
    expect(DOOR_DIAL).toBe(GARDEN_DIAL);
    expect(DOOR_DIAL_KEPT).toBe(GARDEN_DIAL_KEPT);
    expect(DOOR_OLD_ADMIN_KEY).toBe(GARDEN_OLD_ADMIN_KEY);
    // The choice is kept per person: the signed-in person's own key, the same one the garden writes.
    for (const person of ["usr-1", "u-42", undefined]) expect(doorOldAdminKey(person)).toBe(oldAdminKey(person));
  });

  it("and read every answer the same way", () => {
    const answers: unknown[] = [
      null,
      {},
      { categories: [] },
      { categories: [{ variables: [{ key: GARDEN_DIAL, value: "true" }] }] },
      { categories: [{ variables: [{ key: GARDEN_DIAL, value: "false" }] }] },
      { categories: [{ variables: [{ key: GARDEN_DIAL, value: null, default: "true" }] }] },
      { categories: [{ variables: [{ key: "other", value: "true" }] }] },
      { categories: [{ variables: [{ key: GARDEN_DIAL, value: true }] }] },
    ];
    for (const a of answers) expect(doorDialFrom(a), JSON.stringify(a)).toBe(gardenDialFrom(a));
  });
});
