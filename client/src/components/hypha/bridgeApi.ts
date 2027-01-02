/**
 * How the bridge's screens talk to the server, and nothing else.
 *
 * Every call comes back as an answer that says whether it landed, so a screen
 * never has to guess: `ok` is the server's status, and `reason` is the
 * sentence the server gave when it refused.
 */
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { BridgeTokenView, MyBridge, ProposalCheck, Said } from "@shared/hyphaBridge";
import { formatTokenAmount, toMinorUnits } from "@/lib/tokenAmount";

export type Answer<T> = { ok: true; body: T } | { ok: false; status: number; reason: string };

/** The server's sentence, or the words this screen already knew to say. */
export function reasonOf(body: any, fallback: string): string {
  for (const v of [body?.message, body?.error]) {
    const text = v == null ? "" : String(v).trim();
    if (text) return text;
  }
  return fallback;
}

/** Every sentence of the server's inside an answer: whatever carries a code beside its English. */
function saidIn(v: unknown, found: Said[] = []): Said[] {
  if (!v || typeof v !== "object") return found;
  const one = v as Partial<Said>;
  if (typeof one.code === "string" && typeof one.error === "string") found.push(one as Said);
  else for (const inside of Object.values(v)) saidIn(inside, found);
  return found;
}

/**
 * The same answer with those sentences in the reader's language. A refusal is worded on its way in
 * (lib/serverWords/install.ts); this is the same for an answer that went through and says why something cannot be done.
 */
async function worded<T>(body: T): Promise<T> {
  const said = saidIn(body);
  if (!said.length) return body;
  try {
    const { plainValues, serverWord } = await import("@/lib/serverWords/words");
    for (const s of said) s.error = serverWord(s.code, plainValues(s.values)) ?? s.error;
  } catch {
    // The table did not load. The server's own English says it.
  }
  return body;
}

export async function ask<T>(request: Promise<Response>): Promise<Answer<T>> {
  const fallback = i18n._(msg({ message: "That did not go through. Nothing was changed.", context: "Hypha bridge, a request that failed with no reason given" }));
  try {
    const res = await request;
    const body = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, status: res.status, reason: reasonOf(body, fallback) };
    return { ok: true, body: await worded(body as T) };
  } catch {
    return {
      ok: false,
      status: 0,
      reason: i18n._(msg({ message: "The server did not answer, so we do not know if that went through. Look at the list below before you try again.", context: "Hypha bridge, a request with no answer" })),
    };
  }
}

/** One key per attempt, so pressing twice moves tokens once. */
export const freshNonce = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

/**
 * What a person typed, as ledger units. Null when it is not an amount this
 * token can hold: a finer fraction than the token has is refused, never rounded.
 */
export function typedUnits(typed: string, decimals: number): number | null {
  const text = typed.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const fraction = (text.split(".")[1] ?? "").replace(/0+$/, "");
  if (fraction.length > decimals) return null;
  const units = toMinorUnits(text, decimals);
  return Number.isSafeInteger(units) && units > 0 ? units : null;
}

/** An amount with its token's name, or only the name when the scale is not known. */
export function amountWords(units: number, token: string, tokens: readonly Pick<BridgeTokenView, "slug" | "name" | "decimals">[]): string {
  const row = tokens.find((x) => x.slug === token);
  return row ? `${formatTokenAmount(units, row.decimals)} ${row.name}` : token;
}

/** Whether this member has anything on Hypha, in any wallet of theirs, or on its way there or back. An unread balance counts: it is not a zero. */
export function hasSomethingOnHypha(mine: MyBridge): boolean {
  if (mine.moves.some((m) => m.state === "held" || m.state === "listed" || m.state === "unclaimed")) return true;
  return mine.tokens.some((x) => x.inWallets.some((w) => w.units === null || w.units > 0));
}

/** Nothing to draw: the bridge is not open here and this member has nothing behind it. */
export function nothingToShow(mine: MyBridge): boolean {
  return (!mine.moduleOn || mine.mode === "off") && !hasSomethingOnHypha(mine);
}

/** The check, wherever the answer carries it. */
export function checkIn(body: any): ProposalCheck | null {
  const found = body?.check?.result ? body.check : body?.result ? body : null;
  return found as ProposalCheck | null;
}

/** Hand the browser a file to keep. */
export function keepFile(name: string, body: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(body, null, 1)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
