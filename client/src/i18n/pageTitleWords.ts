/**
 * THE PAGES' NAMES IN THE READER'S LANGUAGE (the roles walk in Spanish, 9 Dec 2026; Rye, 10 Dec 2026).
 *
 * shared/pageTitles.ts names every page in English, which the server writes into a shared link's preview. Each name
 * is a catalog line here, keyed by its English, so the browser tab (App.tsx `PageTitle`, through `documentTitle`
 * below) and a page named by its title (the More sheet's recent pages) read in the reader's language. A name with no
 * line in the reader's catalog, or one the village gave a page itself, reads as written. A page name added to
 * shared/pageTitles.ts gets its line here, or pageTitleWords.test.ts fails.
 *
 * THE TAB (Rye, 10 Dec 2026: "we can increase it for this", the front door's ceiling, if the tab needed it). App.tsx
 * fetches this module instead of the bare title table, still lazily, never in the first page's scripts. It costs the
 * front door 17 bytes gzipped and fit under its 226 KB ceiling (231393 to 231410 of 231424 on 0a9f284e), so the
 * ceiling stayed where it was (scripts/route-first-view.json).
 */
import { i18n as appI18n, type I18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { pageTitleFor } from "@shared/pageTitles";

export const PAGE_NAMES: Readonly<Record<string, MessageDescriptor>> = {
  "Launch plan": msg({ message: "Launch plan", context: "browser tab: a page's name" }),
  "Canvas workbook": msg({ message: "Canvas workbook", context: "browser tab: a page's name" }),
  "The Setup Game": msg({ message: "The Setup Game", context: "browser tab: a page's name" }),
  "Command Centre": msg({ message: "Command Centre", context: "browser tab: a page's name" }),
  "Feedback": msg({ message: "Feedback", context: "browser tab: a page's name" }),
  "What people's reports changed": msg({ message: "What people's reports changed", context: "browser tab: a page's name" }),
  "Village network": msg({ message: "Village network", context: "browser tab: a page's name" }),
  "Contribute": msg({ message: "Contribute", context: "browser tab: a page's name" }),
  "Seasonal festivals": msg({ message: "Seasonal festivals", context: "browser tab: a page's name" }),
  "Investor journey": msg({ message: "Investor journey", context: "browser tab: a page's name" }),
  "Steward journey": msg({ message: "Steward journey", context: "browser tab: a page's name" }),
  "Resident journey": msg({ message: "Resident journey", context: "browser tab: a page's name" }),
  "Prosperity journey": msg({ message: "Prosperity journey", context: "browser tab: a page's name" }),
  "Ask to join": msg({ message: "Ask to join", context: "browser tab: a page's name" }),
  "Circles": msg({ message: "Circles", context: "browser tab: a page's name" }),
  "Quests": msg({ message: "Quests", context: "browser tab: a page's name" }),
  "Propose a quest": msg({ message: "Propose a quest", context: "browser tab: a page's name" }),
  "Become a partner": msg({ message: "Become a partner", context: "browser tab: a page's name" }),
  "Pricing desk": msg({ message: "Pricing desk", context: "browser tab: a page's name" }),
  "Cash budget": msg({ message: "Cash budget", context: "browser tab: a page's name" }),
  "How we work together": msg({ message: "How we work together", context: "browser tab: a page's name" }),
  "Treasury": msg({ message: "Treasury", context: "browser tab: a page's name" }),
  "Roles": msg({ message: "Roles", context: "browser tab: a page's name" }),
  "Find your roles": msg({ message: "Find your roles", context: "browser tab: a page's name" }),
  "Forum": msg({ message: "Forum", context: "browser tab: a page's name" }),
  "Messages": msg({ message: "Messages", context: "browser tab: a page's name" }),
  "Introductions": msg({ message: "Introductions", context: "browser tab: a page's name" }),
  "Feed": msg({ message: "Feed", context: "browser tab: a page's name" }),
  "Living map": msg({ message: "Living map", context: "browser tab: a page's name" }),
  "Events": msg({ message: "Events", context: "browser tab: a page's name" }),
  "Home": msg({ message: "Home", context: "browser tab: a page's name" }),
  "Stay": msg({ message: "Stay", context: "browser tab: a page's name" }),
  "Library": msg({ message: "Library", context: "browser tab: a page's name" }),
  "Badges": msg({ message: "Badges", context: "browser tab: a page's name" }),
  "What we look after": msg({ message: "What we look after", context: "browser tab: a page's name" }),
  "Review": msg({ message: "Review", context: "browser tab: a page's name" }),
  "Approvals": msg({ message: "Approvals", context: "browser tab: a page's name" }),
  "Cash to pay out": msg({ message: "Cash to pay out", context: "browser tab: a page's name" }),
  "Propose my roles": msg({ message: "Propose my roles", context: "browser tab: a page's name" }),
  "Village health": msg({ message: "Village health", context: "browser tab: a page's name" }),
  "Wallet": msg({ message: "Wallet", context: "browser tab: a page's name" }),
  "Pay": msg({ message: "Pay", context: "browser tab: a page's name" }),
  "My profile": msg({ message: "My profile", context: "browser tab: a page's name" }),
  "Your agents": msg({ message: "Your agents", context: "browser tab: a page's name" }),
  "Your path": msg({ message: "Your path", context: "browser tab: a page's name" }),
  "Sign in": msg({ message: "Sign in", context: "browser tab: a page's name" }),
  "Set your password": msg({ message: "Set your password", context: "browser tab: a page's name" }),
  "Confirm your address": msg({ message: "Confirm your address", context: "browser tab: a page's name" }),
  "Set a new password": msg({ message: "Set a new password", context: "browser tab: a page's name" }),
  "Game Mechanics": msg({ message: "Game Mechanics", context: "browser tab: a page's name" }),
  "Change requests": msg({ message: "Change requests", context: "browser tab: a page's name" }),
  "Rights and agreements": msg({ message: "Rights and agreements", context: "browser tab: a page's name" }),
  "Leaving well": msg({ message: "Leaving well", context: "browser tab: a page's name" }),
  "Village tools": msg({ message: "Village tools", context: "browser tab: a page's name" }),
  "Module Library": msg({ message: "Module Library", context: "browser tab: a page's name" }),
  "Crowd pooling": msg({ message: "Crowd pooling", context: "browser tab: a page's name" }),
  "Crowdpool": msg({ message: "Crowdpool", context: "browser tab: a page's name" }),
  "Places": msg({ message: "Places", context: "browser tab: a page's name" }),
  "Village settings": msg({ message: "Village settings", context: "browser tab: a page's name" }),
  "Journal": msg({ message: "Journal", context: "browser tab: a page's name" }),
  "Protocols": msg({ message: "Protocols", context: "browser tab: a page's name" }),
  "Hidden map": msg({ message: "Hidden map", context: "browser tab: a page's name" }),
  "Funding rounds": msg({ message: "Funding rounds", context: "browser tab: a page's name" }),
  "Live sessions": msg({ message: "Live sessions", context: "browser tab: a page's name" }),
  "Housing": msg({ message: "Housing", context: "browser tab: a page's name" }),
  "Business opportunities": msg({ message: "Business opportunities", context: "browser tab: a page's name" }),
  "Plan a visit": msg({ message: "Plan a visit", context: "browser tab: a page's name" }),
  "Your visit": msg({ message: "Your visit", context: "browser tab: a page's name" }),
  "Work with us": msg({ message: "Work with us", context: "browser tab: a page's name" }),
  "Our team": msg({ message: "Our team", context: "browser tab: a page's name" }),
  "Master plan": msg({ message: "Master plan", context: "browser tab: a page's name" }),
  "Good neighbor": msg({ message: "Good neighbor", context: "browser tab: a page's name" }),
  "Co-creators guide": msg({ message: "Co-creators guide", context: "browser tab: a page's name" }),
  "How we create": msg({ message: "How we create", context: "browser tab: a page's name" }),
  "Resident rights": msg({ message: "Resident rights", context: "browser tab: a page's name" }),
  "Steward rights": msg({ message: "Steward rights", context: "browser tab: a page's name" }),
  "Claim this village": msg({ message: "Claim this village", context: "browser tab: a page's name" }),
  "Join": msg({ message: "Join", context: "browser tab: a page's name" }),
  "Reserve your home": msg({ message: "Reserve your home", context: "browser tab: a page's name" }),
  "Your email": msg({ message: "Your email", context: "browser tab: a page's name" }),
  "Your answer": msg({ message: "Your answer", context: "browser tab: a page's name" }),
  "Unsubscribe": msg({ message: "Unsubscribe", context: "browser tab: a page's name" }),
  "Confirm you are part of an offer": msg({ message: "Confirm you are part of an offer", context: "browser tab: a page's name" }),
  "Village email": msg({ message: "Village email", context: "browser tab: a page's name" }),
  "Training": msg({ message: "Training", context: "browser tab: a page's name" }),
  "Steward training": msg({ message: "Steward training", context: "browser tab: a page's name" }),
  "Resident training": msg({ message: "Resident training", context: "browser tab: a page's name" }),
  "Governance": msg({ message: "Governance", context: "browser tab: a page's name" }),
  "Decisions": msg({ message: "Decisions", context: "browser tab: a page's name" }),
  "Waiting on you": msg({ message: "Waiting on you", context: "browser tab: a page's name" }),
  "Change request": msg({ message: "Change request", context: "browser tab: a page's name" }),
  "Make a proposal": msg({ message: "Make a proposal", context: "browser tab: a page's name" }),
  "Role proposal": msg({ message: "Role proposal", context: "browser tab: a page's name" }),
  "A proposed role": msg({ message: "A proposed role", context: "browser tab: a page's name" }),
  "A fresh start": msg({ message: "A fresh start", context: "browser tab: a page's name" }),
  "How roles are going": msg({ message: "How roles are going", context: "browser tab: a page's name" }),
  "Where your proposal is": msg({ message: "Where your proposal is", context: "browser tab: a page's name" }),
  "Season": msg({ message: "Season", context: "browser tab: a page's name" }),
  "The village's season": msg({ message: "The village's season", context: "browser tab: a page's name" }),
  "Welcome": msg({ message: "Welcome", context: "browser tab: a page's name" }),
  "You're in": msg({ message: "You're in", context: "browser tab: a page's name" }),
  "Camp": msg({ message: "Camp", context: "browser tab: a page's name" }),
  "Camp desk": msg({ message: "Camp desk", context: "browser tab: a page's name" }),
  "Rites": msg({ message: "Rites", context: "browser tab: a page's name" }),
  "Your printed code": msg({ message: "Your printed code", context: "browser tab: a page's name" }),
  "Your card": msg({ message: "Your card", context: "browser tab: a page's name" }),
  "The village at a glance": msg({ message: "The village at a glance", context: "browser tab: a page's name" }),
  "Your season": msg({ message: "Your season", context: "browser tab: a page's name" }),
  "Join the season": msg({ message: "Join the season", context: "browser tab: a page's name" }),
  "The season's circles": msg({ message: "The season's circles", context: "browser tab: a page's name" }),
  "A role's path": msg({ message: "A role's path", context: "browser tab: a page's name" }),
  "Aligned": msg({ message: "Aligned", context: "browser tab: a page's name" }),
  "Gratitude": msg({ message: "Gratitude", context: "browser tab: a page's name" }), // village-ok: the /gratitude page's name as shared/pageTitles.ts gives it, mirrored here to translate it
  "Page not found": msg({ message: "Page not found", context: "browser tab: a page's name" }),
  "Connect an agent": msg({ message: "Connect an agent", context: "browser tab: a page's name" }),
  "What's happening now": msg({ message: "What's happening now", context: "browser tab: a page's name" }),
};

/** A page's name in the reader's language, where their catalog has its line; otherwise as written. */
export function pageNameIn(name: string, i18n: I18n = appI18n): string {
  const d = PAGE_NAMES[name];
  return d && i18n.locale && Object.prototype.hasOwnProperty.call(i18n.messages, d.id) ? i18n._(d) : name;
}

type TitleWords = NonNullable<Parameters<typeof pageTitleFor>[1]>;

let last: [location: string, village: string, words: TitleWords] | null = null;

function titleNow(location: string, village: string, words: TitleWords): string {
  const page = pageNameIn(pageTitleFor(location, words));
  return page ? `${page} · ${village}` : village;
}

/**
 * "Page · Village" in the reader's language, with the arguments of shared/pageTitles.ts `documentTitle`. The tab is
 * renamed again when the reader changes language, since a change of language draws no new page.
 */
export function documentTitle(location: string, village: string, words: TitleWords = {}): string {
  if (!last && typeof document !== "undefined") appI18n.on("change", () => last && (document.title = titleNow(...last)));
  last = [location, village, words];
  return titleNow(location, village, words);
}
