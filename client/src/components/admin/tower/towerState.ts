/**
 * THE MAIL CONNECTION IN ONE STATE (design/TOWER.md 2.6), checked in the design's order, so the line is never green
 * while the key, the sender or the last test says otherwise. Read from the Mail settings answer only. Pure.
 *
 * It names whether the key is set and never anything of the key itself.
 */
import type { SettingsPayload } from "@/components/admin/comms/commsSettingsApi";

/** A test that went out and did not arrive. */
const TEST_FAILED = ["bounced", "complained", "failed"];

export type ConnectionState =
  /** Required steps are open. `sends` is true when a key and a sender are set, so mail does go out meanwhile. */
  | { kind: "not-connected"; left: number; names: string[]; sends: boolean }
  | { kind: "test-failed"; status: string; to: string }
  | { kind: "paused" }
  | { kind: "rehearsing"; to: string }
  | { kind: "off-connected" }
  | { kind: "live"; sender: string; lastTest: number | null };

export function testFailed(s: Pick<SettingsPayload, "testEmail">): boolean {
  const t = s.testEmail;
  return !!t && !t.delivered && TEST_FAILED.includes(t.status);
}

/** A key and a sender are set: the post office can hand mail over, whatever setup steps are still open. */
export function mailGoes(s: Pick<SettingsPayload, "key" | "sender">): boolean {
  return !!s.key?.configured && !!s.sender?.line;
}

/** Exactly one state. `admins` names the rehearsal inbox when none is set. */
export function connectionState(s: SettingsPayload, admins: string): ConnectionState {
  const failed = testFailed(s);
  const open = (s.checklist ?? []).filter((i) => i.required && !i.done && !(failed && i.key === "test-email"));
  if (open.length > 0) return { kind: "not-connected", left: open.length, names: open.map((i) => i.label), sends: mailGoes(s) };
  if (failed && s.testEmail) return { kind: "test-failed", status: s.testEmail.status, to: s.testEmail.toEmail };
  if (s.settings?.paused) return { kind: "paused" };
  if (s.lifecycle === "preview") {
    const to = Array.isArray(s.settings?.rehearsalTo) && s.settings.rehearsalTo.length > 0 ? s.settings.rehearsalTo.join(", ") : admins;
    return { kind: "rehearsing", to };
  }
  if (s.lifecycle !== "members" && s.lifecycle !== "public") return { kind: "off-connected" };
  return { kind: "live", sender: s.sender?.line ?? "", lastTest: s.testEmail?.delivered ? s.testEmail.createdAt : null };
}
