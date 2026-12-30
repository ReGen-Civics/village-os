/** WHO HEARS THAT THE EMERGENCY PASSWORD WAS USED, and that a notice never holds the link back. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { tellAdminsOfEmergencyClaim } from "./emergencyNotice";
import { emailCadenceFor, type NotifyInput, resolveNotifyPrefs } from "./notify";

const PEOPLE = [
  { id: "u-wren", role: "founder" },
  { id: "u-ash", role: "admin" },
  { id: "u-fern", role: "member" },
  { id: "u-reed" },
];
const run = async (over: { notify?: (i: NotifyInput) => Promise<unknown>; at?: number } = {}) => {
  const told: NotifyInput[] = [];
  const notify = over.notify ?? (async (i: NotifyInput) => void told.push(i));
  await tellAdminsOfEmergencyClaim({ members: async () => PEOPLE, notify }, { id: "u-wren", name: "Wren" }, over.at ?? 1);
  return told;
};

afterEach(() => vi.restoreAllMocks());

describe("the notice when the emergency password is used", () => {
  it("reaches every admin and founder, the one whose account it is among them, and nobody else", async () => {
    const told = await run();
    expect(told.map((t) => t.userId)).toEqual(["u-wren", "u-ash"]);
    for (const t of told) {
      expect(t.title).toBe("The server's emergency password was used");
      expect(t.body).toContain("the founder account of Wren");
      expect(t.body).toContain("ADMIN_PASSWORD has to change");
      expect(t.words).toEqual({ key: "alert.emergencyPasswordUsed", params: { name: "Wren" } });
      expect(t.actorUserId).toBe("u-wren");
    }
  });

  it("is a new one for each use", async () => {
    const keys = [...(await run({ at: 1 })), ...(await run({ at: 2 }))].map((t) => t.dedupeKey);
    expect(new Set(keys).size).toBe(4);
  });

  it("stays in the bell: no email goes with it", async () => {
    expect(emailCadenceFor((await run())[0].type, resolveNotifyPrefs({}))).toBe("off");
  });

  it("never fails the claim", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(run({ notify: async () => Promise.reject(new Error("the table is gone")) })).resolves.toEqual([]);
    expect(log).toHaveBeenCalledTimes(1);
  });
});
