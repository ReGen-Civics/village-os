/**
 * THANKS FOR FIXES, READ (the Store's view; server/routes/fixThanks.ts answers it). Pure: the server's two answers held
 * to their shapes, so a body that is not the list is never drawn as nobody, and the totals the confirmation states are
 * the server's figures, added up here only for the one account the press names.
 */
import type { SendAnswer, ThanksAccount, ThanksItem, ThanksView } from "@shared/fixThanks";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** The list, or null when the body is not one. */
export function readThanksView(body: unknown): ThanksView | null {
  if (!isObj(body) || !isObj(body.settings) || !Array.isArray(body.accounts) || !Array.isArray(body.waiting) || !Array.isArray(body.choices)) return null;
  const accounts: ThanksAccount[] = [];
  for (const a of body.accounts) {
    if (!isObj(a) || typeof a.userId !== "string" || !Array.isArray(a.items)) return null;
    const items = a.items.filter(isObj).map((i) => i as unknown as ThanksItem);
    accounts.push({ userId: a.userId, name: String(a.name ?? ""), items, owed: num(a.owed), sent: isObj(a.sent) ? (a.sent as Record<string, number>) : {} });
  }
  const s = body.settings;
  return {
    settings: { small: num(s.small), medium: num(s.medium), large: num(s.large), token: String(s.token ?? ""), gratitudeMoonCap: num(s.gratitudeMoonCap) },
    tokenName: strOrNull(body.tokenName),
    blocked: strOrNull(body.blocked),
    choices: body.choices.filter(isObj).map((c) => ({ slug: String(c.slug), name: String(c.name), way: c.way === "game_builder" ? "game_builder" : "mint" })),
    accounts,
    waiting: body.waiting.filter(isObj).map((w) => ({ rootId: String(w.rootId), title: strOrNull(w.title), liveAt: strOrNull(w.liveAt), people: num(w.people) })),
    maySend: body.maySend === true,
    mayConfirm: body.mayConfirm === true,
    whoMaySend: String(body.whoMaySend ?? ""),
    gameBuilderLeft: body.gameBuilderLeft == null ? null : num(body.gameBuilderLeft),
    me: strOrNull(body.me),
  };
}

/** The send's answer, or null. */
export function readSendAnswer(body: unknown): SendAnswer | null {
  if (!isObj(body) || !Array.isArray(body.items) || typeof body.summary !== "string") return null;
  return {
    sent: num(body.sent),
    pending: num(body.pending),
    stillOwed: num(body.stillOwed),
    items: body.items.filter(isObj).map((i) => ({
      reportId: String(i.reportId), userId: String(i.userId), outcome: (i.outcome as SendAnswer["items"][number]["outcome"]) ?? "refused",
      amount: num(i.amount), token: String(i.token ?? ""), said: String(i.said ?? ""), ...(typeof i.requestId === "string" ? { requestId: i.requestId } : {}),
    })),
    summary: body.summary,
  };
}

/** What a press would send: the items still owed (all of them, or the one named), how many, and their total. */
export function pressFigure(account: ThanksAccount, reportId: string | null): { items: ThanksItem[]; count: number; total: number } {
  const items = account.items.filter((i) => i.state === "owed" && (reportId === null || i.reportId === reportId) && i.amount > 0);
  return { items, count: items.length, total: items.reduce((n, i) => n + i.amount, 0) };
}

/** Whether this account's thanks may be sent by this reader at all: never their own. */
export const ownAccount = (view: ThanksView, account: ThanksAccount): boolean => view.me !== null && view.me === account.userId;
