import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { AGENT_NOTICE_PROOFS } from "../../shared/noticeProofs/agent";

/**
 * THE FULL-ACCESS NOTICES SAY THE SENTENCE THE PRODUCER WRITES (shared/noticeProofs/agent.ts). The producers (server/lib/agentFullAccess.ts) name
 * the role by `role?.name ?? roleId ?? "a role"` (or "the full-access role" for the reads notice). That phrase is English, so a named role is a
 * value and no role is its own whole-sentence key. This test holds all seven keys to the sentences the producers write, with a role's name, with
 * only a role id, and with no role at all, and holds the key for one case out of the other's.
 */

const fill = (message: string, params: Record<string, string>) => message.replace(/\{(\w+)\}/g, (_m, name: string) => params[name]);

// server/lib/agentFullAccess.ts, copied word for word.
const fullTitle = (on: boolean, roleName: string) => (on ? `Full access is on for the agent of whoever holds ${roleName}` : `Full access is off for the agent of ${roleName}`);
const readsTitle = (on: boolean, roleName: string) => (on ? `Reads are open for the agent of whoever holds ${roleName}` : `Reads are closed again for the agent of ${roleName}`);
const FULL_ON = "That role's agent may now make most admin changes through the connector, settings and email among them, each one approved in the chat with its recipients named, and recorded. Money, secrets, erasure, the veto and the agent accounts stay a person's act.";
const FULL_OFF = "That role's agent is back to the paths a person lists for agents, and the changes the village approved one by one.";
const READS_ON = "That role's agent may now read the village's pages without a listed path, as a plain member reads them. Secrets, money, applicant data, contact details, sign-in, the agent list, voice and erasure records stay closed.";
const READS_OFF = "That role's agent reads only the paths a person lists for agents.";

const say = (key: string, params: Record<string, string>) => {
  const m = NOTICE_KEY_MESSAGES[key as NoticeKey];
  return { title: fill(m.title.message, params), body: m.body?.message };
};

/** The role a producer names: its name, else its id (both a value). */
const NAMES = ["Gate Keeper", "role-7f3a"];

describe("the full-access keys say what the producers write", () => {
  it("every proof names a key that exists, with no value (the phrase is in the sentence)", () => {
    for (const [key, proof] of Object.entries(AGENT_NOTICE_PROOFS)) {
      expect(key in NOTICE_KEYS, key).toBe(true);
      expect(NOTICE_KEYS[key as NoticeKey].values, `${key} names a value`).toEqual({});
      expect(Object.keys(proof.params)).toEqual([]);
    }
  });

  it("full access: on and off for a named role, and off with no role at all", () => {
    for (const roleName of NAMES) {
      expect(say("agent.fullAccessOn", { roleName })).toEqual({ title: fullTitle(true, roleName), body: FULL_ON });
      expect(say("agent.fullAccessOff", { roleName })).toEqual({ title: fullTitle(false, roleName), body: FULL_OFF });
    }
    expect(say("agent.fullAccessOffNoRole", {})).toEqual({ title: fullTitle(false, "a role"), body: FULL_OFF });
    // turned on, a role is always named (the switch is on because a role is set), so there is no sentence for on with no role
    expect("agent.fullAccessOnNoRole" in NOTICE_KEYS).toBe(false);
  });

  it("reads: open and closed for a named role, and for no role at all", () => {
    for (const roleName of NAMES) {
      expect(say("agent.readsOpen", { roleName })).toEqual({ title: readsTitle(true, roleName), body: READS_ON });
      expect(say("agent.readsClosed", { roleName })).toEqual({ title: readsTitle(false, roleName), body: READS_OFF });
    }
    expect(say("agent.readsOpenNoRole", {})).toEqual({ title: readsTitle(true, "the full-access role"), body: READS_ON });
    expect(say("agent.readsClosedNoRole", {})).toEqual({ title: readsTitle(false, "the full-access role"), body: READS_OFF });
  });

  it("a key for one case is not the key for another: swapped, the English would be wrong", () => {
    expect(say("agent.fullAccessOffNoRole", {}).title).not.toBe(fullTitle(true, "a role"));
    expect(say("agent.readsOpenNoRole", {}).title).not.toBe(readsTitle(false, "the full-access role"));
    expect(say("agent.readsOpen", { roleName: "x" }).body).not.toBe(READS_OFF);
  });
});
