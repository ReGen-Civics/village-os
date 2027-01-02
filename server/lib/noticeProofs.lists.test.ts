import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, type NoticeKey } from "../../shared/noticeKeys";
import { NOTICE_KEY_MESSAGES } from "../../shared/noticeKeyMessages";
import { formatNoticeList } from "../../shared/noticeList";
import { GOVERNANCE_NOTICE_PROOFS } from "../../shared/noticeProofs/governance";
import { WAITING_NOTICE_PROOFS } from "../../shared/noticeProofs/waiting";
import { applicationNoticeTitle } from "../../shared/seatApplications";
import { WAITING_COPY } from "../../shared/waitingOnYou";
import { OPEN_NOTICE_WORDS } from "../../shared/openProposalDecide";

/**
 * THE LIST KEYS' ENGLISH IS THE HELPER'S ENGLISH (shared/noticeProofs/governance.ts and waiting.ts; the same shape as noticeProofs.test.ts).
 * The role-application notices and the notices that wait on a role holder build their title in a helper over the NAMES of the roles. The
 * producer sends the names as a list value (shared/noticeList.ts), and for no names the key that is the whole sentence. The gate
 * (client/src/lib/noticeKeys.gate.test.ts) holds each producer to the exact source text its proof names; this test runs the real helper with
 * sample names (one, two, three and none) and holds the key's message, filled the way the bell fills it in English, to what it says.
 */

type Sample = string | number | readonly string[];

function fill(key: string, message: string, params: Record<string, Sample>): string {
  const kinds = NOTICE_KEYS[key as NoticeKey].values as Record<string, string>;
  return message.replace(/\{(\w+)(?:,\s*number)?\}/g, (_m, name: string) => {
    const v = params[name];
    return Array.isArray(v) ? formatNoticeList(v, "en", kinds[name] as "list" | "commaList") : String(v);
  });
}

const NAMES = [["Gate Keeper"], ["Gate Keeper", "Seed Keeper"], ["Gate Keeper", "Seed Keeper", "Water Keeper"]];
const KINDS = { Adopted: "adopted", NotAdopted: "not-adopted", HeldFull: "held-full", Waiting: "waiting" } as const;

describe("a list key's English is the helper's English, for one, two and three names, and for none", () => {
  for (const [slug, kind] of Object.entries(KINDS)) {
    const key = `governance.application${slug}`;
    for (const names of NAMES) {
      it(`${key}: ${names.length} name(s)`, () => {
        const m = NOTICE_KEY_MESSAGES[key as NoticeKey];
        expect(fill(key, m.title.message, { roles: names }), key).toBe(applicationNoticeTitle(kind, names));
        if (slug === "Waiting") expect(m.body?.message).toBe(WAITING_COPY.holderNoticeBody);
      });
    }
    it(`${key}NoRole: no names`, () => {
      const m = NOTICE_KEY_MESSAGES[`${key}NoRole` as NoticeKey];
      expect(fill(`${key}NoRole`, m.title.message, {}), key).toBe(applicationNoticeTitle(kind, []));
      expect(NOTICE_KEYS[`${key}NoRole` as NoticeKey].values, "the empty case names no list").toEqual({});
      if (slug === "Waiting") expect(m.body?.message).toBe(WAITING_COPY.holderNoticeBody);
    });
  }

  for (const names of NAMES) {
    it(`waiting.openProposal: ${names.length} name(s)`, () => {
      const m = NOTICE_KEY_MESSAGES["waiting.openProposal"];
      expect(fill("waiting.openProposal", m.title.message, { roles: names })).toBe(OPEN_NOTICE_WORDS.waitingTitle(names));
      expect(m.body?.message).toBe(OPEN_NOTICE_WORDS.waitingBody);
    });
    it(`waiting.applicationReminder: ${names.length} name(s)`, () => {
      const m = NOTICE_KEY_MESSAGES["waiting.applicationReminder"];
      expect(fill("waiting.applicationReminder", m.title.message, { roles: names })).toBe(WAITING_COPY.reminderTitle(names));
      expect(m.body?.message).toBe(WAITING_COPY.reminderBody);
    });
  }

  it("the two empty cases say the helper's words for no names", () => {
    expect(fill("waiting.openProposalNoRole", NOTICE_KEY_MESSAGES["waiting.openProposalNoRole"].title.message, {})).toBe(OPEN_NOTICE_WORDS.waitingTitle([]));
    expect(fill("waiting.applicationReminderNoRole", NOTICE_KEY_MESSAGES["waiting.applicationReminderNoRole"].title.message, {})).toBe(WAITING_COPY.reminderTitle([]));
    expect(NOTICE_KEY_MESSAGES["waiting.openProposalNoRole"].body?.message).toBe(OPEN_NOTICE_WORDS.waitingBody);
    expect(NOTICE_KEY_MESSAGES["waiting.applicationReminderNoRole"].body?.message).toBe(WAITING_COPY.reminderBody);
  });

  it("every proof here names a key that exists, and each key with names has its empty twin", () => {
    const proofs = { ...GOVERNANCE_NOTICE_PROOFS, ...WAITING_NOTICE_PROOFS };
    for (const key of Object.keys(proofs)) expect(key in NOTICE_KEYS, key).toBe(true);
    for (const key of Object.keys(proofs).filter((k) => !k.endsWith("NoRole"))) expect(`${key}NoRole` in proofs, `${key} has no empty case`).toBe(true);
  });
});
