/**
 * THE CLOSED CARD'S FRONT (the lead, 23 Nov 2026): what a reader sees of a role before "Read the card".
 *
 *   - the role's kind, said by its status pill: "Open paid role" for a paid track, "Open role" otherwise (`pillKind`).
 *   - its pay mix, drawn as a thin split bar with a one-line legend ("60% cash · 40% Amora tokens", PaySplitMini.tsx),
 *     each share above zero only. A volunteer role says "Volunteer role" in its place.
 *   - ITS PAY, AT THE TOP (the lead, 1 Dec 2026, changing the 23 Nov rule that the front named no amount: "we can add the
 *     pay to the top of the card (and do a max in USD based on the token/cash split)"; layout A, chosen the same day):
 *     "Up to $6,000 a month" under the pill, from the card's own ceiling (`sections.payCeiling`), and the legend then
 *     names each part's amount in place of its percent ("$3,600 cash · $2,400 in Amora tokens"; `frontPay`).
 *       - Only for a reader who already receives the ceiling: the card's own "who sees the pay" setting decides, on the
 *         server (shared/roleCardSections.ts `sectionsForReader`). With no ceiling, or none for this reader, the front
 *         shows the percents as before and never a guessed or default amount.
 *       - In the card's own currency and period (a month, a moon or a year): nothing is converted or invented.
 *       - The parts add up to the ceiling exactly: each is rounded and the token part takes what rounding leaves.
 *       - The token part is the value the village counts its tokens at ("in Amora tokens"), never something to sell.
 *       - A 0% share is said as before ("0% Village Credits, not in use yet"), with no amount.
 *   - the last day to apply, when the card names one (`sections.applyBy`): a seal and a ribbon (`applyByParts`).
 *   - an upcoming role is a paid role unless its track says otherwise: every upcoming role will be paid.
 *
 * The mix names only the shares above zero, read from the card's own shape or the village's default (`cardPay`),
 * with the village's own token names (useShareNames). A shape whose labels read as no share is said as written.
 */
// A value import of the runtime, as cardWordsT.ts has, so precompileEnglish compiles these messages.
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { PAID_TRACKS, readTrack, roleKindOf } from "@shared/roleTracks";
import { partsOfShape } from "@shared/rewardShare";
import type { ShareNames } from "@shared/contributionToken";
import type { CeilingPeriod, PayCeiling, PayShare } from "@shared/roleCardSections";
import { shareLabelFor } from "@/components/ContributionWord";

export type FrontKind = "paid" | "volunteer";

/**
 * The role's kind for its front: its track when it has one (the server reads the village's default track in,
 * `card.track`), else paid when the card says it is paid or names its pay. A venture and an AI role have none.
 */
export function frontKind(seat: Record<string, any> | null | undefined, sections: { paid?: boolean; payCeiling?: unknown } | null | undefined): FrontKind | null {
  return seat ? roleKindOf({ futureVenture: seat.futureVenture, track: seat.card?.track, publicPay: seat.card?.publicPay }, sections) : null;
}

/** An upcoming role reads as paid unless its track says it is not: every upcoming role will be paid (the lead, 23 Nov 2026). */
export function soonIsPaid(seat: Record<string, any> | null | undefined): boolean {
  const track = readTrack(seat?.card?.track);
  return !track || PAID_TRACKS.includes(track);
}

/** One share of the mix above zero: which part it is (cash, the contribution token, credits, or as the card names it). */
export interface MixPart {
  part: "cash" | "equity" | "credits" | "named";
  pct: number;
  words: string;
}

/**
 * The shares above zero, each in words ("60% cash"), in the order cash, tokens, credits; [] with no shape to read.
 * `withCredits`: the credits share always, even at 0% (the lead, 23 Nov 2026: the split points to the future), as the
 * opened card's tiles show a 0% share.
 */
export function payMixParts(i18n: I18n, shape: readonly PayShare[], names: ShareNames, { withCredits = false }: { withCredits?: boolean } = {}): MixPart[] {
  const parts = partsOfShape(shape, { equity: [names.equity, names.equityShort], credits: names.credits });
  const said: MixPart[] = [];
  if (parts) {
    const { cash, equity, credits } = parts;
    if (cash > 0) said.push({ part: "cash", pct: cash, words: i18n._(msg({ message: `${cash}% cash`, context: "role card front: the cash share of the pay mix" })) });
    const token = names.equityShort;
    if (equity > 0) said.push({ part: "equity", pct: equity, words: i18n._(msg({ message: `${equity}% ${token}`, context: "role card front: a token share of the pay mix" })) });
    const usage = names.credits;
    if (credits > 0 || withCredits) said.push({ part: "credits", pct: credits, words: i18n._(msg({ message: `${credits}% ${usage}`, context: "role card front: a token share of the pay mix" })) });
  } else {
    for (const s of shape) {
      if (s.pct <= 0) continue;
      const pct = s.pct;
      const label = shareLabelFor(s.label, names);
      said.push({ part: "named", pct, words: i18n._(msg({ message: `${pct}% ${label}`, context: "role card front: a share of the pay mix as the card names it" })) });
    }
  }
  return said;
}

/** A sum of money in the card's own currency, whole units: "$6,000". */
export function moneyWords(i18n: I18n, amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(i18n.locale || "en", { style: "currency", currency, maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(amount);
  } catch {
    return `${amount.toLocaleString(i18n.locale || "en")} ${currency}`;
  }
}

/**
 * Each part's share of the ceiling, in whole units, in the parts' own order: a part at 0% gets 0. Each is rounded, and
 * the token part (else the last part above zero) takes what rounding leaves, so the parts always add up to the
 * ceiling. Pure.
 */
export function ceilingAmounts(amount: number, parts: readonly Pick<MixPart, "part" | "pct">[]): number[] {
  const total = parts.reduce((n, p) => n + Math.max(0, p.pct), 0);
  if (!(amount > 0) || total <= 0) return parts.map(() => 0);
  const out = parts.map((p) => (p.pct > 0 ? Math.round((amount * p.pct) / total) : 0));
  let rest = parts.findIndex((p) => p.part === "equity" && p.pct > 0);
  if (rest < 0) for (let i = parts.length - 1; i >= 0; i--) if (parts[i].pct > 0) { rest = i; break; }
  if (rest >= 0) out[rest] = amount - out.reduce((n, a, i) => (i === rest ? n : n + a), 0);
  return out;
}

/** The front's pay line and each part's amount in words, or null when there is no ceiling to read. */
export interface FrontPay {
  /** "Up to $6,000 a month". */
  headline: string;
  /** Each part of the mix (as `payMixParts` with credits), its amount in words, or null for a part at 0%. */
  amounts: Array<string | null>;
}

const PERIOD_HEADLINE: Record<CeilingPeriod, (i18n: I18n, money: string) => string> = {
  month: (i18n, money) => i18n._(msg({ message: `Up to ${money} a month`, context: "role card front: the most the role pays, at the top of the card" })),
  moon: (i18n, money) => i18n._(msg({ message: `Up to ${money} a moon`, context: "role card front: the most the role pays, at the top of the card" })),
  year: (i18n, money) => i18n._(msg({ message: `Up to ${money} a year`, context: "role card front: the most the role pays, at the top of the card" })),
};

/** One part's amount in words: "$3,600 cash", "$2,400 in Amora tokens". */
function partAmountWords(i18n: I18n, p: MixPart, money: string, shape: readonly PayShare[], names: ShareNames, i: number): string {
  if (p.part === "cash") return i18n._(msg({ message: `${money} cash`, context: "role card front: the cash part of the pay, as an amount" }));
  if (p.part === "equity") {
    const token = names.equityShort;
    return i18n._(msg({ message: `${money} in ${token}`, context: "role card front: the token part of the pay, as the value the village counts it at" }));
  }
  if (p.part === "credits") {
    const usage = names.credits;
    return i18n._(msg({ message: `${money} in ${usage}`, context: "role card front: the token part of the pay, as the value the village counts it at" }));
  }
  const label = shareLabelFor(shape.filter((s) => s.pct > 0)[i]?.label ?? "", names);
  return i18n._(msg({ message: `${money} in ${label}`, context: "role card front: a part of the pay as the card names it, as an amount" }));
}

/**
 * The front's pay (the lead, 1 Dec 2026): the headline and each part's amount, from the card's own ceiling and shares.
 * Null with no ceiling: the front then shows the percents, and never a guessed amount.
 */
export function frontPay(i18n: I18n, ceiling: PayCeiling | null | undefined, shape: readonly PayShare[], names: ShareNames): FrontPay | null {
  if (!ceiling || !(ceiling.amount > 0)) return null;
  const headline = PERIOD_HEADLINE[ceiling.per]?.(i18n, moneyWords(i18n, ceiling.amount, ceiling.currency));
  if (!headline) return null;
  const parts = payMixParts(i18n, shape, names, { withCredits: true });
  const sums = ceilingAmounts(ceiling.amount, parts);
  let named = 0;
  const amounts = parts.map((p, i) => {
    if (p.pct <= 0) return null;
    const words = partAmountWords(i18n, p, moneyWords(i18n, sums[i], ceiling.currency), shape, names, p.part === "named" ? named++ : 0);
    return words;
  });
  return { headline, amounts };
}

/** The mix with no shape to read: "Compensation in cash and tokens". */
export const noMixWords = (i18n: I18n): string => i18n._(msg({ message: "Compensation in cash and tokens", context: "role card front: the pay mix when the card names no shares" }));

/** "60% cash, 40% Amora tokens": the shares above zero, or "Compensation in cash and tokens" with no shape to read. */
export function payMixWords(i18n: I18n, shape: readonly PayShare[], names: ShareNames): string {
  const said = payMixParts(i18n, shape, names).map((p) => p.words);
  return said.length ? said.join(", ") : noMixWords(i18n);
}

/** "Volunteer role", said where a paid role draws its split; null for any other kind. */
export function volunteerLine(i18n: I18n, kind: FrontKind | null): string | null {
  return kind === "volunteer" ? i18n._(msg({ message: "Volunteer role", context: "role card front: the role's kind" })) : null;
}

/** The status pill's kind: "Open paid role" for a paid track, "Open role" for every other (the lead, 23 Nov 2026). */
export type PillKind = "open" | "openPaid" | "upcoming" | "upcomingPaid" | "filled";
/**
 * `soon`: the role is coming soon, so its pill never says open (Nikita's QA, 9 Dec 2026: "Open role" beside "Join the
 * waitlist"). `filled`: its holders cover it and it asks for nobody more (`filledSeat`), so the pill says so.
 */
export const pillKind = (kind: FrontKind | null, soon = false, filled = false): PillKind =>
  filled ? "filled" : soon ? (kind === "paid" ? "upcomingPaid" : "upcoming") : kind === "paid" ? "openPaid" : "open";

/**
 * A featured role its holders cover now, asking for nobody more (the roles e2e pass, 9 Dec 2026: a held founding role
 * read "Open paid role" with "Make a proposal by 17 December" above its own "Covered"). Its row stops saying open, gives
 * no last day to apply, and counts as filled. The fill decides where the village sent one, because a shared role stays
 * open below its target (Rye, 14 Nov 2026, ruling 4); the seat's state decides where it did not. A role still
 * recruiting ("More players welcome") stays open whatever it holds.
 */
export const filledSeat = (seat: { state?: unknown; recruiting?: unknown } | null | undefined, fill?: { covered?: boolean } | null): boolean =>
  seat?.recruiting !== true && (fill ? fill.covered === true : seat?.state === "filled");

/**
 * A role that is coming soon, read the way the full card's act reads it (FullRoleCard.tsx `soon`): its act is the
 * waitlist, so its pill and its apply-by date must not say it is open.
 */
export const comingSoonSeat = (seat: { comingSoon?: unknown; futureVenture?: unknown; state?: unknown } | null | undefined): boolean =>
  seat?.comingSoon === true && seat?.futureVenture !== true && seat?.state !== "filled";

/** Today as a civil day on this device, YYYY-MM-DD. */
export function todayDay(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/**
 * THE APPLY-BY STAMP AND RIBBON (the lead, 24 Nov 2026: "really obvious the cut off date to apply"): the last day to
 * apply in the pieces a seal draws ("APPLY BY", "30", "NOV", "MONDAY"), the ribbon's line ("Applications close Mon 30
 * Nov"), the whole sentence a screen reader hears ("Applications close Monday 30 November"), and, inside the last
 * seven days, how many are left ("6 days left", "Closes today"). Null for no day, a day that does not read, or one
 * gone by.
 */
export interface ApplyByParts {
  /** "Apply by", the seal's top line. */
  eyebrow: string;
  /** "30" */
  day: string;
  /** "Nov", the short month. */
  month: string;
  /** "Monday", the whole weekday. */
  weekday: string;
  /** "Applications close Mon 30 Nov", the ribbon's line. */
  line: string;
  /** "Applications close Monday 30 November", the sentence a screen reader hears. */
  label: string;
  /** "Apply by 30 November", the plain line the card shows (the team, 26 Nov 2026: "just keep it the text"). */
  plain: string;
  /** Whole days from today to the last day: 0 on the day itself. */
  daysLeft: number;
  /** "6 days left" inside the last seven days, "Closes today" on the day; null before. */
  soon: string | null;
}

/** "30 November" in English; other languages take their own day and month ("30 de noviembre"). "" when it does not read. */
function dayMonthWords(locale: string, at: Date): string {
  try {
    return new Intl.DateTimeFormat(locale.startsWith("en") ? "en-GB" : locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(at);
  } catch {
    return "";
  }
}

/**
 * The last day to apply, in words, once it has gone by ("30 November"); null for no day, one that does not read, or one
 * still to come. The ribbon goes the day after (`applyByParts`) and the role stays open, so this is what tells the people
 * who may edit the card (NoCeilingNote.tsx `ApplyByPassedNote`, 22 Dec 2026). It closes nothing.
 */
export function applyByPassed(i18n: I18n, day: string | null | undefined, today: string = todayDay()): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= today) return null;
  const at = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? null : dayMonthWords(i18n.locale || "en", at) || day;
}

/** The days that count as closing soon: the last week. */
export const CLOSING_SOON_DAYS = 7;

export function applyByParts(i18n: I18n = appI18n, day: string | null | undefined, today: string = todayDay()): ApplyByParts | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today) return null;
  const at = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return null;
  const locale = i18n.locale || "en";
  const pick = (opts: Intl.DateTimeFormatOptions) => {
    try {
      const parts = new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).formatToParts(at);
      return (type: string) => parts.find((p) => p.type === type)?.value.replace(/\.$/, "") ?? "";
    } catch {
      return () => "";
    }
  };
  const short = pick({ weekday: "short", day: "numeric", month: "short" });
  const long = pick({ weekday: "long", day: "numeric", month: "long" });
  const dayNum = short("day") || day.slice(8).replace(/^0/, "");
  const when = [short("weekday"), dayNum, short("month")].filter(Boolean).join(" ") || day;
  // English reads "Monday 30 November", as the short form; other languages take their own whole date ("lunes, 30 de noviembre").
  let whenLong: string;
  try {
    whenLong = locale.startsWith("en") ? [long("weekday"), dayNum, long("month")].filter(Boolean).join(" ") : new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(at);
  } catch {
    whenLong = when;
  }
  const whenKept = when.replace(/ /g, "\u00a0");
  const dayMonth = dayMonthWords(locale, at) || day;
  const daysLeft = Math.round((at.getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000);
  const soon =
    daysLeft > CLOSING_SOON_DAYS
      ? null
      : daysLeft === 0
        ? i18n._(msg({ message: "Closes today", context: "role card front: applications close today" }))
        : i18n._(msg({ message: plural(daysLeft, { one: "# day left", other: "# days left" }), context: "role card front: days left to apply" }));
  return {
    eyebrow: i18n._(msg({ message: "Propose by", context: "role card front: the apply-by stamp's top line, over the day and month" })),
    day: dayNum,
    month: short("month"),
    weekday: long("weekday"),
    // The short date never splits across lines: "Mon 30 Nov" is one piece on a narrow ribbon.
    line: i18n._(msg({ message: `Proposals close ${whenKept}`, context: "role card front: the apply-by ribbon, a short date" })),
    label: i18n._(msg({ message: `Proposals close ${whenLong}`, context: "role card front: the apply-by date said whole, for a screen reader" })),
    plain: i18n._(msg({ message: `Make a proposal by ${dayMonth}`, context: "role card front: the last day to apply, as plain text beside the card" })),
    daysLeft,
    soon,
  };
}
