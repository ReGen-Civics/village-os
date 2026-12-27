/**
 * MONEY INSIDE A STRING (the coordinator, 9 Dec 2026, from the second view on #2380). `redactToolResult` drops a key
 * whose NAME is money, but never read a VALUE: an amount, an account number or a pay link written into a sentence,
 * or a whole JSON body serialized into one string, reached the agent untouched. This reads every string value a
 * connector answers with and puts HIDDEN where any of these stands. It fails closed: a shape that could be money is
 * hidden even when it is not, and a JSON string is parsed, redacted by key and by value, and written back.
 *
 *   an amount        a currency sign before a number ($12, ₡5.000, €3,50, US$40), or a currency code or name
 *                    beside one (12 USD, CRC 5000, 40 dólares, 3 colones)
 *   an account       an IBAN (CR05 0152 0200 1026 2840 66, or written together), a run of 14 to 19 digits, or
 *                    four groups of four digits (a card or account written in groups)
 *   a pay route      a link to a payment host (paypal.me, buy.stripe.com, venmo...), any web link whose path names
 *                    pay, payment, payout, checkout, invoice, billing or donate, and a SINPE number
 *
 * What it leaves alone, on purpose: dates and times (2026-12-09, 14:05:57), a millisecond timestamp (13 digits),
 * counts and small numbers ("12 tasks", "moon 3"), versions (1.3.27), phone numbers, and lower-case ids.
 */

export const HIDDEN = "[hidden]";

const NUM = String.raw`\d(?:[\d.,]*\d)?`;
const CODES = "USD|CRC|EUR|GBP|CAD|MXN|AUD|CHF|JPY|BTC|ETH|USDC|USDT";
const NAMES = "colones|col[oó]n|d[oó]lares|d[oó]lar|dollars?|euros?|pesos?|bucks";

/** Each shape a string value may not carry, with its name for the list of what was hidden. */
export const MONEY_SHAPES: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: "amount: a currency sign before a number", re: new RegExp(String.raw`(?:US|CR|CA|AU)?[$€£¥₡₹₩₱]\s?${NUM}(?:\s?[kKmM]\b)?`, "g") },
  { name: "amount: a number before a currency code or name", re: new RegExp(String.raw`(?<![\w.])${NUM}\s?(?:${CODES})\b|(?<![\w.])${NUM}\s?(?:${NAMES})(?![\p{L}])`, "giu") },
  { name: "amount: a currency code before a number", re: new RegExp(String.raw`\b(?:${CODES})\s?${NUM}`, "g") },
  { name: "account: an IBAN", re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g },
  { name: "account: four groups of four digits", re: /(?<![\d])\d{4}(?:[ -]\d{4}){3}(?:[ -]\d{1,4})?(?![\d])/g },
  { name: "account: a run of 14 to 19 digits", re: /(?<![\d])\d{14,19}(?![\d])/g },
  { name: "pay route: a link to a payment host", re: /\b(?:https?:\/\/)?(?:www\.)?(?:paypal\.me|paypal\.com|venmo\.com|cash\.app|revolut\.me|wise\.com|buy\.stripe\.com|checkout\.stripe\.com|donate\.stripe\.com|ko-fi\.com|buymeacoffee\.com|gofundme\.com|onvopay\.com|tilopay\.com)(?:\/[^\s"'<>)]*)?/gi },
  { name: "pay route: a web link whose path names a payment", re: /\bhttps?:\/\/[^\s"'<>/]+\/[^\s"'<>)]*?\b(?:pay|payment|payments|payout|payouts|checkout|invoice|invoices|billing|donate)\b[^\s"'<>)]*/gi },
  { name: "pay route: a SINPE number", re: /\bSINPE\b[^\n\d]{0,24}\+?\d[\d \-]{6,}\d/gi },
];

/** The string with every money shape put as HIDDEN. Unchanged when it holds none. */
export function hideMoneyInText(s: string): string {
  let out = s;
  for (const { re } of MONEY_SHAPES) out = out.replace(re, HIDDEN);
  return out;
}

/** The names of the shapes a string holds, for tests and the pull request's list. */
export function moneyShapesIn(s: string): string[] {
  return MONEY_SHAPES.filter(({ re }) => new RegExp(re.source, re.flags).test(s)).map(({ name }) => name);
}

/**
 * A string that is a whole JSON object or list, parsed, or undefined. A body serialized into a string is read as the
 * body it is, so its money KEYS go too, not only its money-shaped values.
 */
export function parseJsonString(s: string): unknown {
  const t = s.trim();
  if (t.length < 2 || !((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]")))) return undefined;
  try {
    const v = JSON.parse(t) as unknown;
    return v && typeof v === "object" ? v : undefined;
  } catch {
    return undefined;
  }
}
