/**
 * The intake fact lands on a stored business proposal (Rye, 30 Nov 2026: outside goes to the Gate, a member inside
 * the village goes to the Fire). No database: a fake repository holds what would be inserted.
 */
import { describe, expect, it } from "vitest";
import { landPublicSubmission } from "./publicForms";
import { intakeOf } from "../../shared/proposalIntake";

async function store(type: string, data: unknown, inside?: boolean) {
  const rows: any[] = [];
  await landPublicSubmission({ insert: async (e) => void rows.push(e) }, {} as any, { id: "s1", type, data }, undefined, inside);
  return rows[0];
}

describe("landPublicSubmission and the intake fact", () => {
  it("stores an outsider's proposal as outside, bound for the Gate", async () => {
    expect(intakeOf(await store("work-with-us", { work: "a kiln" }))).toEqual({ kind: "offer", from: "outside", goesTo: "gate" });
  });
  it("stores a member inside the village's proposal as inside, bound for the Fire", async () => {
    expect(intakeOf(await store("work-with-us", { kind: "venture" }, true))).toEqual({ kind: "venture", from: "inside", goesTo: "fire" });
  });
  it("overwrites an intake the sender wrote", async () => {
    const row = await store("partner", { project: "P", intake: { kind: "offer", from: "inside" } }, false);
    expect(intakeOf(row)).toEqual({ kind: "partner", from: "outside", goesTo: "gate" });
  });
  it("leaves another form alone", async () => {
    const row = await store("contact", { message: "hello" }, true);
    expect(row.data).toEqual({ message: "hello" });
  });
});
