/**
 * THE MEMBER'S DOOR, READ BACK AS DUTIES. `doorDeliverables` writes the text the people deciding read; once the person
 * is seated, My moon reads the same text for what they look after (shared/roleDuties.ts). A line added or reworded
 * here that is about the offer and never about the work shows up as a duty, and fails.
 */
import { describe, expect, it } from "vitest";
import { dutiesFrom } from "@shared/roleDuties";
import { doorDeliverables } from "./roleApplicationType";

const DOOR = {
  door: true,
  aim: "Food grows here every season.",
  servesGoal: "Clean water all year",
  seatIds: ["r-water"],
  goals: [
    { title: "Walk every spring", doneWhen: "each one is on the map", moves: "", serves: "", date: "", roleId: "r-water" },
    { title: "Mend the pump", doneWhen: "it runs for a week", moves: "", serves: "", date: "", roleId: "r-water" },
  ],
};
const terms = (choice: "accept" | "talk") => ({
  commitmentPct: 60,
  settings: null,
  written: ["allowance", "bonus"],
  answers: { allowance: { choice, note: choice === "talk" ? "Could it cover boots?\nAnd a rain coat?" : "" }, bonus: { choice, note: choice === "talk" ? "How is it worked out" : "" } },
});
const DUTIES = ["Food grows here every season.", "Walk every spring, done when each one is on the map", "Mend the pump, done when it runs for a week"];

describe("the member's door, read back as duties", () => {
  it.each(["accept", "talk"] as const)("keeps the aim and the goals, and none of the offer, with the terms answered %s", (choice) => {
    const text = String(doorDeliverables({ ...DOOR, termsChoice: terms(choice) }));
    // CONTROL: this is the door's own text, with the lines a duty must never be.
    expect(text).toContain("Aim: ");
    expect(text).toContain("Serves the village goal: ");
    expect(text).toContain("Commitment: 60%");
    expect(text).toContain(choice === "talk" ? "Wants to talk about the terms: Allowance: Could it cover boots?\nAnd a rain coat?\nBonus:" : "Accepts the terms on offer.");
    expect(dutiesFrom(text, ["Water Keeper"])).toEqual(DUTIES);
  });

  it("keeps the person's own list on an application sent before the commitment was asked", () => {
    const text = "Aim: Food grows here every season.\nWants to talk about the terms: Could we start later?\nOr in spring?\n\n- Walk every spring\n- Mend the pump";
    expect(dutiesFrom(text)).toEqual(["Food grows here every season.", "Walk every spring", "Mend the pump"]);
  });
});
