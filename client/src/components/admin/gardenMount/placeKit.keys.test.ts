/**
 * The place keys placeKit.ts checks addresses against are the garden's own, in the same order. placeKit keeps its own
 * copy so Admin, which imports its address helpers before the garden is drawn, never loads the garden's art chunk with them.
 */
import { describe, expect, it } from "vitest";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { PLACE_KEYS } from "./placeKit";

describe("placeKit's place keys", () => {
  it("are exactly the garden's", () => {
    expect([...PLACE_KEYS]).toEqual([...GARDEN_PLACE_KEYS]);
  });
});
