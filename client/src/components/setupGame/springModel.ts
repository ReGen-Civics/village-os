/**
 * THE SPRING PLOT'S STATE, read off the comms module's own checklist.
 *
 * Nothing here decides that a step is done. The comms setup checklist does
 * (`buildChecklist` in server/lib/comms/setup.ts, items 1 to 5 and 13), the
 * same checklist Comms Settings opens with, so the game and the admin screen
 * can never disagree. The one step the checklist cannot see is the account at
 * Resend itself; a planted key proves it, and before that the founder's own
 * tick stands in, kept only in this browser.
 */
import type { DomainPanel, SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import { keyIsSendOnly } from "@shared/comms/settings";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export type BeatId = "account" | "key" | "stones" | "reports" | "sign" | "nursery" | "transplant" | "trade";

export interface Beat {
  id: BeatId;
  n: number;
  /** The banner's word. */
  short: string;
  done: boolean;
  keystone: boolean;
}

export const BEAT_ORDER: readonly BeatId[] = ["account", "key", "stones", "reports", "sign", "nursery", "transplant", "trade"];

const SHORT: Record<BeatId, MessageDescriptor> = {
  account: msg({ message: "Account", context: "Spring plot, banner word for the account beat" }),
  key: msg({ message: "Key", context: "Spring plot, banner word for the key beat" }),
  stones: msg({ message: "Stones", context: "Spring plot, banner word for the DNS stones beat" }),
  reports: msg({ message: "Reports", context: "Spring plot, banner word for the delivery reports beat" }),
  sign: msg({ message: "Signature", context: "Spring plot, banner word for the sender signature beat" }),
  nursery: msg({ message: "Nursery", context: "Spring plot, banner word for the test letter beat" }),
  transplant: msg({ message: "Transplant", context: "Spring plot, banner word for the open-the-post-office beat" }),
  trade: msg({ message: "Trade", context: "Spring plot, banner word for the trade-the-key beat" }),
};

/**
 * THE LAST PLANTING: the full-access key the setup needed traded for one that
 * can only send, and only from the village's domain (the catalog's
 * `resend-api-key` seed). Done when Resend said THIS key may only send, so a
 * key pasted afterwards through any door reads as not yet asked.
 */
export const keyTraded = (p: SettingsPayload | null): boolean => !!p && keyIsSendOnly(p.settings, p.key);

const itemDone = (p: SettingsPayload | null, key: string): boolean => !!p?.checklist?.find((i) => i.key === key)?.done;

export const commsIsOn = (p: SettingsPayload | null): boolean => p?.lifecycle === "members" || p?.lifecycle === "public";

export function springBeats(p: SettingsPayload | null, local: { account: boolean }): { beats: Beat[]; current: BeatId | "done" } {
  const done: Record<BeatId, boolean> = {
    account: local.account || itemDone(p, "api-key"),
    key: itemDone(p, "api-key"),
    stones: itemDone(p, "domain"),
    reports: itemDone(p, "delivery-reports"),
    sign: itemDone(p, "sender") && itemDone(p, "postal-address"),
    nursery: itemDone(p, "test-email"),
    transplant: commsIsOn(p),
    trade: keyTraded(p),
  };
  const beats = BEAT_ORDER.map((id, i) => ({ id, n: i + 1, short: i18n._(SHORT[id]), done: done[id], keystone: id === "transplant" || id === "trade" }));
  const open = beats.find((b) => !b.done);
  return { beats, current: open ? open.id : "done" };
}

/** The DNS weather: how many of the provider's records it has seen, while the domain waits. */
export function stoneWeather(p: SettingsPayload | null, d: DomainPanel | null): { storm: boolean; seen: number; total: number } {
  if (!p?.settings?.domain || itemDone(p, "domain")) return { storm: false, seen: 0, total: 0 };
  const records = d?.records ?? [];
  const seen = records.filter((r) => /verified|valid/i.test(String(r.status))).length;
  return { storm: true, seen, total: records.length };
}

/** A suggestion for the sending domain: the domain the founders' own addresses already use. */
export function suggestedDomain(p: SettingsPayload | null): string {
  const pool = [p?.me?.email ?? "", ...(p?.admins ?? [])];
  for (const a of pool) {
    const at = a.lastIndexOf("@");
    const host = at > 0 ? a.slice(at + 1).trim().toLowerCase() : "";
    if (host && !/^(gmail|googlemail|outlook|hotmail|yahoo|icloud|proton|protonmail)\./.test(host)) return host;
  }
  return "";
}

export interface JournalLine {
  at: number;
  text: string;
}

/** The forest journal for this plot, from what the server recorded. Never invented. */
export function springJournal(p: SettingsPayload | null): JournalLine[] {
  if (!p) return [];
  const lines: JournalLine[] = [];
  const t = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);
  if (p.key.configured && p.key.setAt) {
    const setBy = p.key.setBy ?? "";
    const ending = p.key.last4 ?? "????";
    lines.push({
      at: t(p.key.setAt),
      text: setBy
        ? i18n._(msg({ message: `Sending key planted in the root cellar by ${setBy}, ending ${ending}.`, context: "Spring plot journal, the sending key was planted, with who planted it" }))
        : i18n._(msg({ message: `Sending key planted in the root cellar, ending ${ending}.`, context: "Spring plot journal, the sending key was planted" })),
    });
  }
  const s = p.settings;
  if (s.domain && s.domainCheckedAt) {
    const domain = s.domain;
    const confirmedBy = s.domainConfirmedBy ?? "";
    const status = s.domainStatus ?? i18n._(msg({ message: "waiting", context: "Spring plot journal, the domain check status when the provider named none" }));
    lines.push({
      at: t(s.domainCheckedAt),
      text: s.domainStatus === "verified"
        ? confirmedBy
          ? i18n._(msg({ message: `${domain} verified, confirmed by ${confirmedBy}.`, context: "Spring plot journal, the domain was verified, with who confirmed it" }))
          : i18n._(msg({ message: `${domain} verified by Resend.`, context: "Spring plot journal, the domain was verified by the provider" }))
        : i18n._(msg({ message: `${domain} checked with Resend: ${status}.`, context: "Spring plot journal, the domain was checked and is not verified yet" })),
    });
  }
  if (p.webhook.connectedAt) {
    const connectedBy = p.webhook.connectedBy ?? "";
    lines.push({
      at: t(p.webhook.connectedAt),
      text: connectedBy
        ? i18n._(msg({ message: `Delivery reports connected by ${connectedBy}.`, context: "Spring plot journal, delivery reports were connected, with who connected them" }))
        : i18n._(msg({ message: "Delivery reports connected.", context: "Spring plot journal, delivery reports were connected" })),
    });
  }
  if (p.testEmail) {
    const toEmail = p.testEmail.toEmail;
    const status = p.testEmail.status;
    lines.push({
      at: p.testEmail.createdAt,
      text: p.testEmail.delivered
        ? i18n._(msg({ message: `Test letter to ${toEmail} reported delivered. The bees came.`, context: "Spring plot journal, the test letter was delivered" }))
        : i18n._(msg({ message: `Test letter to ${toEmail}: ${status}.`, context: "Spring plot journal, the test letter has not been delivered, with its status" })),
    });
  }
  return lines.filter((l) => Number.isFinite(l.at)).sort((a, b) => b.at - a.at);
}
