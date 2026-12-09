/**
 * FIND ANYTHING ON YOUR SHEET OR IN SETTINGS (B+, the lead's pick, 8 Dec 2026): what the box at the top of the profile
 * searches. Every entry is a place the reader can go, on this page or on the settings page, named in the reader's
 * language, with the words a person might type for it. Nothing here is fetched or computed from a member's data: the
 * index is the shape of the page, so it is the same for everybody and costs no request.
 *
 * A profile entry goes to an anchor (`/profile#cash-owed`), and the tabs (ProfileTabs.tsx) open the place the anchor
 * lives on and bring it into view. A settings entry opens that group (`/profile/settings#privacy`).
 */
import { msg } from "@lingui/core/macro";
import { i18n as appI18n, type I18n, type MessageDescriptor } from "@lingui/core";
import { SETTINGS_GROUPS, SETTINGS_GROUP_WORDS } from "./settingsGroupWords";

export type SheetEntryKind = "sheet" | "settings";

export interface SheetEntry {
  id: string;
  kind: SheetEntryKind;
  /** Where it goes: an anchor on the profile, or a settings group's address. */
  href: string;
  label: MessageDescriptor;
  words: MessageDescriptor;
}

const sheet = (id: string, anchor: string, label: MessageDescriptor, words: MessageDescriptor): SheetEntry => ({ id, kind: "sheet", href: `/profile#${anchor}`, label, words });

/** The places on the profile itself, in the page's own order. */
export const SHEET_ENTRIES: readonly SheetEntry[] = [
  sheet("about", "about", msg({ message: "About you", context: "sheet search: a place on the profile" }), msg({ message: "bio, about me, a line about you, write", context: "sheet search: words for the about line" })),
  sheet("asks", "waiting", msg({ message: "Asked of you", context: "sheet search: a place on the profile" }), msg({ message: "asks, waiting, someone asked, requests", context: "sheet search: words for the asks" })),
  sheet("tasks", "my-tasks", msg({ message: "Your tasks", context: "sheet search: a place on the profile" }), msg({ message: "tasks, board, to do, quest log, follow-ups", context: "sheet search: words for the task board" })),
  sheet("quests", "your-quests", msg({ message: "Your quests", context: "sheet search: a place on the profile" }), msg({ message: "quests, claimed, doing, done", context: "sheet search: words for the quests" })),
  sheet("path", "your-path", msg({ message: "Your next step", context: "sheet search: a place on the profile" }), msg({ message: "road, path, next step, growth, stage", context: "sheet search: words for the next step" })),
  sheet("paths", "sheet-paths", msg({ message: "Paths you may walk", context: "sheet search: a place on the profile" }), msg({ message: "paths, investor, steward, resident, creator, walk", context: "sheet search: words for the paths" })),
  sheet("roles", "roles", msg({ message: "Your roles", context: "sheet search: a place on the profile" }), msg({ message: "roles, my roles, role card, commitment, how much you give", context: "sheet search: words for the roles" })),
  sheet("moon", "my-moon", msg({ message: "My moon", context: "sheet search: a place on the profile" }), msg({ message: "moon, review, recap, invoice, end of moon", context: "sheet search: words for My moon" })),
  sheet("powers", "powers", msg({ message: "Your powers", context: "sheet search: a place on the profile" }), msg({ message: "powers, permissions, groups, keys, what you can do", context: "sheet search: words for the powers" })),
  sheet("treasury", "treasury", msg({ message: "Treasury", context: "sheet search: a place on the profile" }), msg({ message: "tokens, credits, balance, give, thanks", context: "sheet search: words for the treasury" })),
  sheet("cash", "cash-owed", msg({ message: "Cash owed", context: "sheet search: a place on the profile" }), msg({ message: "cash, money, owed, paid, pay", context: "sheet search: words for cash owed" })),
  sheet("wallet", "wallet", msg({ message: "Wallet", context: "sheet search: a place on the profile" }), msg({ message: "wallet, purse, hold", context: "sheet search: words for the wallet" })),
  sheet("send", "send-tokens", msg({ message: "Send tokens", context: "sheet search: a place on the profile" }), msg({ message: "send, transfer, pay someone", context: "sheet search: words for sending tokens" })),
  sheet("ledger", "ledger", msg({ message: "Where it came from", context: "sheet search: a place on the profile" }), msg({ message: "ledger, history, flows, progression, firsts", context: "sheet search: words for the ledger" })),
  sheet("invite", "invite", msg({ message: "Invite someone", context: "sheet search: a place on the profile" }), msg({ message: "invite, invitation, friend, link", context: "sheet search: words for inviting" })),
  sheet("agents", "agents", msg({ message: "Your agents", context: "sheet search: a place on the profile" }), msg({ message: "agents, Claude, connector, token, Macaw Nest, waiting for your yes", context: "sheet search: words for the agents" })),
  sheet("needs", "my-needs", msg({ message: "What you need", context: "sheet search: a place on the profile" }), msg({ message: "needs, help, support", context: "sheet search: words for needs" })),
];

export const SETTINGS_ENTRIES: readonly SheetEntry[] = SETTINGS_GROUPS.map((g) => ({
  id: `settings-${g}`,
  kind: "settings" as const,
  href: `/profile/settings#${g}`,
  label: SETTINGS_GROUP_WORDS[g].label,
  words: SETTINGS_GROUP_WORDS[g].words,
}));

/** The hints under the box: a few words that each find something, typed for the reader when pressed. */
export const SHEET_SEARCH_HINTS: readonly MessageDescriptor[] = [
  msg({ message: "notifications", context: "sheet search: a hint under the box, typed when pressed" }),
  msg({ message: "my roles", context: "sheet search: a hint under the box, typed when pressed" }),
  msg({ message: "invite", context: "sheet search: a hint under the box, typed when pressed" }),
  msg({ message: "Gene Keys", context: "sheet search: a hint under the box, typed when pressed" }),
];

export interface SheetHit {
  entry: SheetEntry;
  label: string;
}

const norm = (s: string) => s.toLocaleLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * The entries a query finds, best first: a name that starts with the query, then a name that holds it, then a
 * search word that starts with it, then a word that holds it. Every word of the query has to be found for an entry
 * to count, so "my roles" finds the roles and not everything with "my" in it. An empty query finds nothing. `extra`
 * adds words to an entry by its id: the village's own name for its recognition token goes on the treasury, since every
 * village names that token itself.
 */
export function findOnSheet(query: string, i18n: Pick<I18n, "_"> = appI18n, limit = 8, extra: Readonly<Record<string, string>> = {}): SheetHit[] {
  const q = norm(query.trim());
  if (!q) return [];
  const parts = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ hit: SheetHit; score: number; at: number }> = [];
  [...SHEET_ENTRIES, ...SETTINGS_ENTRIES].forEach((entry, at) => {
    const label = i18n._(entry.label);
    const name = norm(label);
    const words = norm([i18n._(entry.words), extra[entry.id] ?? ""].filter(Boolean).join(", ")).split(/\s*,\s*/);
    const hay = `${name} ${words.join(" ")}`;
    if (!parts.every((p) => hay.includes(p))) return;
    const score = name.startsWith(q) ? 0 : name.includes(q) ? 1 : words.some((w) => w.startsWith(q)) ? 2 : words.some((w) => w.includes(q)) ? 3 : 4;
    scored.push({ hit: { entry, label }, score, at });
  });
  return scored
    .sort((a, b) => a.score - b.score || a.at - b.at)
    .slice(0, limit)
    .map((s) => s.hit);
}
