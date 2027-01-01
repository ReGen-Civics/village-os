/** WHO HEARS THAT THE EMERGENCY PASSWORD WAS USED, and that a notice never holds the link back. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { tellAdminsOfEmergencyClaim } from "./emergencyNotice";
import { emailCadenceFor, type NotifyInput, resolveNotifyPrefs } from "./notify";

type Was = "founder" | "member" | "nobody";
const run = async (over: { notify?: (i: NotifyInput) => Promise<unknown>; at?: number; was?: Was } = {}) => {
  const told: NotifyInput[] = [];
  const notify = over.notify ?? (async (i: NotifyInput) => void told.push(i));
  const admins = async () => [{ id: "u-wren" }, { id: "u-ash" }];
  await tellAdminsOfEmergencyClaim({ admins, notify }, { id: "u-wren", name: "Wren", was: over.was ?? "founder" }, over.at ?? 1);
  return told;
};

afterEach(() => vi.restoreAllMocks());

describe("the notice when the emergency password is used", () => {
  it("reaches everybody who can administer, the one whose account it is among them", async () => {
    const told = await run();
    expect(told.map((t) => [t.userId, t.actorUserId])).toEqual([["u-wren", "u-wren"], ["u-ash", "u-wren"]]);
  });

  it("says what the claim did: opened a founder's account, made somebody a founder, or made a new one", async () => {
    const said = async (was: Was) => (await run({ was }))[1];
    const used = await said("founder");
    expect(used.title).toBe("The server's emergency password was used");
    expect(used.body).toContain("the founder account of Wren. If nobody who runs the server did this, that account needs a new password");
    const raised = await said("member");
    expect(raised.title).toBe("The server's emergency password made somebody a founder");
    expect(raised.body).toContain("Wren is a founder now");
    const fresh = await said("nobody");
    expect(fresh.title).toBe(raised.title);
    expect(fresh.body).toContain("There is a new founder account");
    // Its name is what the caller typed, and could be somebody else's.
    expect(JSON.stringify([fresh.title, fresh.body, fresh.words])).not.toContain("Wren");
    for (const n of [used, raised, fresh]) expect(n.body).toContain("ADMIN_PASSWORD has to change");
    expect([used, raised, fresh].map((n) => n.words?.key)).toEqual(["alert.emergencyPasswordUsed", "alert.emergencyPasswordMadeFounder", "alert.emergencyPasswordNewFounder"]);
  });

  it("is a new one for each use", async () => {
    const keys = [...(await run({ at: 1 })), ...(await run({ at: 2 }))].map((t) => t.dedupeKey);
    expect(new Set(keys).size).toBe(4);
  });

  it("stays in the bell: no email goes with it", async () => {
    expect(emailCadenceFor((await run())[0].type, resolveNotifyPrefs({}))).toBe("off");
  });

  it("never fails the claim, whether the notice or the reading of the admins fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const gone = async () => Promise.reject(new Error("the table is gone"));
    await expect(run({ notify: gone })).resolves.toEqual([]);
    await expect(tellAdminsOfEmergencyClaim({ admins: gone, notify: gone }, { id: "u-wren", name: "Wren", was: "founder" })).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(2);
  });
});
