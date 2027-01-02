/**
 * How the crowdpool pages write a figure and a date. Formatting only: every number handed in here is already a
 * contract function's output (see api.ts), and nothing here adds or splits a figure; money is rounded in the text alone.
 *
 * Money arrives as whole MINOR units of the campaign's currency (the contract's rule) and is written in whole units
 * (walk 4 W29, 14 Dec 2026): a role's value worked out to the cent read "$207,791.31". The exact minor units stay in
 * the data and in every comparison; only the text is rounded, and only here. The rule, shared with ROOM (the room)
 * and FLOW (the letters) so all three say the same figure:
 *   - what is ASKED or STILL NEEDED (a minimum, a target, the cash still needed, a lot's or a place's share of it, a
 *     shortfall) rounds UP to the next whole unit (`moneyNeeded`): a short offer never reads "short by $0", and
 *     bringing the figure shown always meets it;
 *   - every other figure (what a part is worth, what a person brings, a total, a tally, a delivery) rounds DOWN to
 *     the whole unit (`moneyMinor`): it never shows more than counts. Together the two keep every comparison on
 *     screen the same as the exact one against a whole minimum: an offer short by 40 cents of $120,000 reads
 *     "$119,999 against $120,000, $1 still needed", never "$120,000 against $120,000"; a tally reads full only
 *     when it is;
 *   - a price PER UNIT (the village's guide for goods) keeps its cents (`moneyRate`): a rounded rate is wrong on
 *     every unit it is multiplied by;
 *   - a figure ABOVE 0 and UNDER one whole unit is written exact, with its cents, either way (K44 b, 14 Dec 2026): a
 *     part worth $0.50 rounded down read "$0", so nothing that counts reads 0, and 40 cents still needed reads
 *     "$0.40" (it read "$1" under W29 alone). Zero reads "$0".
 *
 * Every date is written in the VILLAGE's zone and says which zone it is (research REC-41): the same offer read from
 * two continents shows the same day and names the same place.
 */
import { minorDigits } from "@shared/seatSettings";
import { displayLocale } from "@/lib/displayLocale";

/** Minor units to whole units, down or up. Integer arithmetic, so a figure is never off by a float's last digit. */
function wholeUnits(minor: number, currency: string, way: "down" | "up"): number {
  if (!Number.isFinite(minor)) return minor;
  const unit = 10 ** minorDigits(currency);
  const rem = ((minor % unit) + unit) % unit;
  const down = (minor - rem) / unit;
  if (rem === 0) return down;
  return way === "up" ? down + 1 : down;
}

function wholeText(units: number, currency: string): string {
  try {
    return new Intl.NumberFormat(displayLocale("en"), { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(units);
  } catch {
    return `${units.toLocaleString(displayLocale("en"))} ${currency}`.trim();
  }
}

/** K44 b: above 0 and under one whole unit, so rounding either way would misstate it. */
function underOneUnit(minor: number, currency: string): boolean {
  return Number.isFinite(minor) && minor > 0 && minor < 10 ** minorDigits(currency);
}

/** A figure a person reads, in whole units rounded DOWN (W29): what a part is worth, a total, a tally, a delivery. */
export function moneyMinor(minor: number, currency: string): string {
  if (underOneUnit(minor, currency)) return moneyRate(minor, currency);
  return wholeText(wholeUnits(minor, currency, "down"), currency);
}

/**
 * What is asked or still needed, in whole units rounded UP (W29): a minimum, a target, the cash still needed, a lot's
 * or a place's share of it (walk W2's shares, rounded to the nearest until W29), a shortfall. Under one whole unit it
 * keeps its cents (K44 b), so above zero it never reads zero.
 */
export function moneyNeeded(minor: number, currency: string): string {
  if (underOneUnit(minor, currency)) return moneyRate(minor, currency);
  return wholeText(wholeUnits(minor, currency, "up"), currency);
}

/** A price per unit, exact: whole units when it is whole, with its cents when it has them (W29's one exception). */
export function moneyRate(minor: number, currency: string): string {
  const digits = minorDigits(currency);
  const whole = minor / 10 ** digits;
  const hasCents = Number.isFinite(minor) && minor % 10 ** digits !== 0;
  try {
    return new Intl.NumberFormat(displayLocale("en"), {
      style: "currency",
      currency,
      minimumFractionDigits: hasCents ? digits : 0,
      maximumFractionDigits: hasCents ? digits : 0,
    }).format(whole);
  } catch {
    return `${whole.toLocaleString(displayLocale("en"))} ${currency}`.trim();
  }
}

/**
 * Whole units typed by a person, to minor units. Null when it is not a whole, non-negative amount.
 *
 * A comma or a space counts only where it parts thousands (1,250,000 or 40 000). Taking every comma out read the
 * decimal comma of "1,25" as 125, in silence (live QA, 23 Dec 2026).
 */
export function minorFromTyped(text: string, currency: string): number | null {
  const typed = text.trim();
  const t = /^\d{1,3}(?:[,\s]\d{3})+(?:\.\d+)?$/.test(typed) ? typed.replace(/[\s,]/g, "") : typed;
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const digits = minorDigits(currency);
  const [w, f = ""] = t.split(".");
  if (f.length > digits) return null;
  const minor = Number(w) * 10 ** digits + Number((f + "0".repeat(digits)).slice(0, digits) || "0");
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Minor units back to the whole-unit text a field shows. */
export function typedFromMinor(minor: number, currency: string): string {
  const digits = minorDigits(currency);
  const whole = Math.floor(minor / 10 ** digits);
  const cents = minor % 10 ** digits;
  return cents === 0 ? String(whole) : `${whole}.${String(cents).padStart(digits, "0")}`;
}

/** "Costa Rica" from "America/Costa_Rica": the place a zone is named for, as a person says it. */
export function zonePlace(zone: string): string {
  const last = (zone || "UTC").split("/").pop() ?? "UTC";
  return last.replace(/_/g, " ");
}

/**
 * A calendar day (YYYY-MM-DD) as the village says it. A civil date has no zone to move it: it reads as written. The
 * weekday is written out in full (walk 3 W27): Spanish shortens Tuesday to "mar", which reads as "the sea".
 */
export function villageDay(day: string | null | undefined): string | null {
  const s = String(day ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return new Intl.DateTimeFormat(displayLocale("en-GB"), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${s}T12:00:00Z`));
}

/** An instant as the day and time it falls on in the village, its weekday in full (walk 3 W27). */
export function villageMoment(iso: string | Date | null | undefined, zone: string): string | null {
  if (!iso) return null;
  const t = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" };
  try {
    return new Intl.DateTimeFormat(displayLocale("en-GB"), { ...opts, timeZone: zone || "UTC" }).format(t);
  } catch {
    return new Intl.DateTimeFormat(displayLocale("en-GB"), { ...opts, timeZone: "UTC" }).format(t);
  }
}

/** Today's calendar day in the village's zone, YYYY-MM-DD: what `deliveryState` and `takesOffersOn` read. */
export function villageToday(zone: string, now: Date = new Date()): string {
  const parts = (z: string) => new Intl.DateTimeFormat("en-CA", { timeZone: z, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  let p: Intl.DateTimeFormatPart[];
  try {
    p = parts(zone || "UTC");
  } catch {
    p = parts("UTC");
  }
  const get = (k: string) => p.find((x) => x.type === k)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
