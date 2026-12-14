/**
 * How the crowdpool pages write a figure and a date. Formatting only: every number handed in here is already a
 * contract function's output (see api.ts), and nothing here adds, splits or rounds a figure the reader relies on.
 *
 * Money arrives as whole MINOR units of the campaign's currency (the contract's rule) and is written in whole
 * units when it is whole, with its cents when it has them.
 *
 * Every date is written in the VILLAGE's zone and says which zone it is (research REC-41): the same offer read from
 * two continents shows the same day and names the same place.
 */
import { minorDigits } from "@shared/seatSettings";
import { displayLocale } from "@/lib/displayLocale";

/**
 * A computed share (a lot's or a place's part of the cash still needed) in whole units of the currency, rounded to the
 * nearest one: a division's cents are noise to a reader (walk W2, 13 Dec 2026). Stated amounts keep moneyMinor.
 */
export function moneyWhole(minor: number, currency: string): string {
  const unit = 10 ** minorDigits(currency);
  return moneyMinor(Math.round(minor / unit) * unit, currency);
}

export function moneyMinor(minor: number, currency: string): string {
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

/** Whole units typed by a person, to minor units. Null when it is not a whole, non-negative amount. */
export function minorFromTyped(text: string, currency: string): number | null {
  const t = text.replace(/[\s,]/g, "").trim();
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
