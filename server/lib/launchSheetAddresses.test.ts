/**
 * A founders' sheet may name somebody by their address (server/lib/launchContributions.ts). The address counts once it is
 * that account's own: an account that only typed it in never takes another person's line.
 */
import { describe, expect, it } from "vitest";
import { ownsItsAddress } from "./applicantAccount";
import { memberNamed, withAddressesTheyOwn, type Member } from "./launchContributions";

const sheet = [{ member: "Ana@Example.test" }, { member: "bo@example.test" }, { member: "cleo@example.test" }];
const typedIn: Member = { id: "1", handle: "somebody", name: "Somebody Else", email: "ana@example.test", role: "visitor", emailVerifiedAt: null };
const confirmed: Member = { id: "2", handle: "bo", name: "Bo Reyes", email: "bo@example.test", role: "visitor", emailVerifiedAt: "2026-12-01T00:00:00.000Z" };
const accepted: Member = { id: "3", handle: "cleo", name: "Cleo Marsh", email: "cleo@example.test", role: "founder", emailVerifiedAt: null };
const unasked: Member = { id: "4", handle: "dan", name: "Dan Ode", email: "dan@example.test", role: "visitor", emailVerifiedAt: null };

describe("a sheet that names somebody by their address", () => {
  it("finds the account that confirmed it, and an accepted member's, and never one that only typed it in", async () => {
    const everyone = await withAddressesTheyOwn([typedIn, confirmed, accepted], sheet, (m) => ownsItsAddress(m));
    expect(memberNamed(everyone, "Ana@Example.test")).toBe("none");
    expect(memberNamed(everyone, "bo@example.test")).toMatchObject({ id: "2" });
    expect(memberNamed(everyone, "cleo@example.test")).toMatchObject({ id: "3" });
    // By their own handle or name they are found as before.
    expect(memberNamed(everyone, "@somebody")).toMatchObject({ id: "1" });
    expect(memberNamed(everyone, "Somebody Else")).toMatchObject({ id: "1" });
  });

  it("asks only about the addresses the sheet holds", async () => {
    const asked: string[] = [];
    await withAddressesTheyOwn([typedIn, unasked], sheet, async (m) => (asked.push(m.id), true));
    expect(asked).toEqual(["1"]);
  });
});
