/**
 * K26 AT FLOW'S DELIVERY KEYS, UNTIL THE CONTRACT CARRIES IT (ADV's re-probe, village-os-ops 908e04f, finding 1).
 *
 * A word-for-word copy of ENGINE's `personKeyOf` (server/routes/crowdpoolAdmin.ts:147 at wt/crowdpool-engine
 * 882a1d9a), so FLOW's own-offer check folds an address the same way ENGINE's doors do. Contract v1.2.9 moves it into
 * shared/crowdpool/; when FLOW vendors that, the import in server/lib/crowdpoolDelivery.ts swaps to the contract's
 * and this file is deleted. Not to be edited here: a difference from ENGINE's would make two doors disagree.
 *
 * ENGINE's own words: the person an address names, for K6's "is this offer the steward's own" alone. NFKC first, so a
 * full-width at sign or plus is the same sign; then trimmed and lowercased; then everything from the first + comes off
 * the local part (steward+cp@ and steward+a+b@ are steward@); the domain loses a trailing dot and is read in its ASCII
 * form, so its punycode and Unicode spellings are one. Not covered, by the ruling: Gmail dots, -tags, quoted local parts
 * and look-alike letters. Null for no address. Never used to send mail or to key a store: only to compare.
 */
import { domainToASCII } from "node:url";

export function personKeyOf(address: string | null | undefined): string | null {
  if (typeof address !== "string") return null;
  const a = address.normalize("NFKC").trim().toLowerCase();
  if (a === "") return null;
  const at = a.lastIndexOf("@");
  if (at <= 0) return a;
  const local = a.slice(0, at);
  const plus = local.indexOf("+");
  const domain = a.slice(at + 1).replace(/\.+$/, "");
  const ascii = domainToASCII(domain);
  return `${plus > 0 ? local.slice(0, plus) : local}@${ascii === "" ? domain : ascii}`;
}
