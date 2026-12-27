/**
 * Moved from client/src/App.tsx (2026-10-22) so the server can give a shared
 * link the same page name the browser tab shows: a crawler runs no JavaScript,
 * so a title painted only on the client is a title no link preview ever reads.
 *
* The page's name, in the browser and to a screen reader.
 *
 * Every one of the twenty-six routes served the single <title> baked into
 * index.html, so this whole application announced itself as one page. Three
 * separate costs: a screen reader reads the title on navigation, so every
 * move sounded identical and gave no confirmation anything had happened; a
 * member with several tabs open could not tell them apart; and the title was
 * a hardcoded village name in a platform that is supposed to be forkable.
 *
 * The village's own name comes from the live config, so a fork's title is
 * the fork's name with no code change. The page part is a plain map — a
 * route that gains a page adds a line, and one that does not falls back to
 * the village name alone rather than to a lie.
 */
export const PAGE_TITLES: Readonly<Record<string, string>> = {
  "/": "", // the home page is the village itself; no prefix
  "/journey-to-launch": "Launch plan", // one name per page: the menu's word (27 Nov 2026)
  "/canvas/workbook": "Canvas workbook",
  "/setup-game": "The Setup Game",
  "/project-history": "Command Centre",
  "/feedback": "Feedback",
  "/fixes": "What people's reports changed", // the fix desk's page of live fixes (docs/FIX_DESK_SPEC.md section 7d)
  "/network": "Village network",
  "/contribute": "Contribute",
  "/seasonal-festivals": "Seasonal festivals",
  "/investor": "Investor journey",
  "/steward": "Steward journey",
  "/resident": "Resident journey",
  "/prosperity": "Prosperity journey",
  "/love-letter": "{commitment}",
  "/request-membership": "Ask to join",
  "/circles": "Circles",
  "/quests": "Quests",
  "/propose-quest": "Propose a quest",
  "/partner": "Become a partner",
  "/pricing": "Pricing desk", // redirects to /governance/treasury#prices (27 Nov 2026)
  "/budget": "Cash budget", // redirects to /governance/treasury#cash-budget (27 Nov 2026)
  // The lead's name for the page, the same as its menu entry and its Governance tab (26 Nov 2026).
  "/governance/how": "How we work together",
  "/governance/treasury": "Treasury", // the cash budget, the pay desks, prices and the mint, folded in (27 Nov 2026)
  "/roles": "Roles",
  "/roles/select": "Find your roles",
  "/roles/draft": "Find your roles",
  "/join": "Roles",
  "/apply": "Roles",
  "/forum": "Forum",
  "/messages": "Messages",
  "/introductions": "Introductions",
  "/feed": "Feed",
  "/map": "Living map",
  "/map/circles": "Circles",
  "/events": "Events",
  // Your First Walk is gone (27 Nov 2026); its old address redirects home, so a tab never reads blank there.
  "/first-walk": "Home",
  "/stay": "Stay",
  "/library": "Library",
  "/badges": "Badges",
  "/powers": "What we look after",
  "/review": "Review",
  "/approvals": "Approvals",
  "/cash-payouts": "Cash to pay out", // redirects to /governance/treasury#cash (27 Nov 2026)
  "/treasury": "Treasury", // redirects to /governance/treasury#desks (27 Nov 2026)
  "/role-proposals": "Propose my roles",
  // Keys here are matched by longest PREFIX against the live location, so a
  // key with no route behind it can never match and is dead weight that
  // reads like a promise. /health, /exchange and /profiles were all three:
  // the health dashboard is /village-health, the exchange lives inside the
  // wallet, and the member directory is /profile.
  "/village-health": "Village health",
  // Both spellings resolve to the same page. /tokens is what the nav links to
  // and what a member sees; /wallet stays mounted because Stripe return URLs
  // and order notifications already carry it (server/index.ts), and a member's
  // own balances now also live in a Wallet section on their profile.
  "/tokens": "Wallet",
  "/wallet": "Wallet",
  "/pay": "Pay", // one name per page: the menu's word (27 Nov 2026)
  "/profile": "My profile",
  "/my-moon": "My profile", // an address in notices already sent: it redirects to /profile#my-moon
  "/nest": "Your agents",
  "/path": "Your path",
  "/login": "Sign in",
  "/set-password": "Set your password", // the page's own heading (the visitor audit, 27 Dec 2026)
  "/verify-email": "Confirm your address",
  "/forgot-password": "Set a new password",
  "/game-mechanics": "Game Mechanics",
  // Change requests: the list and, by longest prefix, each one.
  "/changes": "Change requests",
  // Rights and agreements (the rights fold, 27 Nov 2026): four pages in one. Their old addresses redirect here and keep a
  // line each below, so a tab never reads blank for the moment a redirect takes.
  "/rights": "Rights and agreements",
  "/exit-policy": "Leaving well",
  "/tools": "Village tools",
  // One line covers the shelf and every detail page: keys match by longest
  // prefix, so /modules/stays reads as the library too.
  "/modules": "Module Library",
  // Longest-prefix matching makes /campaigns win over /campaign for the list
  // page, so the pair costs two lines and no route can fall through them.
  "/campaigns": "Crowd pooling",
  "/campaign": "Crowdpool",
  // The village's own crowdpooling (lane MEMBER): one line names the list, the campaign, the builder and the status
  // pages by longest prefix; a person named on an offer confirms their address from their own letter.
  "/crowdpool": "Crowd pooling",
  "/crowdpool/holders/confirm": "Confirm you are part of an offer", // the page's own heading
  // One line covers the shelf and every place, by the same longest-prefix
  // rule the module library uses above.
  "/places": "Places",
  // Every photo is a view of the same page (/places#photos) since the fold.
  // /photographs only redirects there, and reads as the page it lands on.
  "/photographs": "Places",
  "/admin": "Village settings",
  "/admin/review": "Review", // the menu's word for the admin's one review page
  "/journal": "Journal",
  "/protocols": "Protocols",
  "/hidden-map": "Hidden map",
  "/funding-rounds": "Funding rounds",
  // One line covers the list and every room, by the longest-prefix rule.
  "/sessions": "Live sessions",
  // The shopfront pages (shared/brochure.ts). They had no entry, so their
  // tabs and their link previews carried the village name alone.
  "/housing": "Housing",
  "/opportunities": "Business opportunities",
  "/visit": "Plan a visit",
  // A visitor's own pages (their profile, roots, lines and sign-in). Needed as a key of its own: "/visit" is a
  // string prefix of "/visitor", so without it every one of them was named "Plan a visit".
  "/visitor": "Your visit",
  "/work-with-us": "Work with us",
  "/team": "Our team", // the menu's word (one name per page, 27 Nov 2026)
  "/master-plan": "Master plan",
  "/good-neighbor": "Good neighbor",
  "/co-creators-guide": "Co-creators guide",
  "/how-we-create": "How we create",
  "/resident-rights": "Resident rights",
  "/steward-rights": "Steward rights",
  // Untitled until a production sweep found them (2026-10-31); each name is
  // the page's own heading. shared/pageTitles.test.ts now reads App.tsx and
  // fails on any route left without one.
  "/claim": "Claim this village",
  "/register": "Join",
  "/reserve": "Reserve your home",
  "/email": "Your email",
  // The two email pages with headings of their own, by longest prefix; the choices page keeps "Your email".
  "/email/a": "Your answer",
  "/email/unsubscribe": "Unsubscribe",
  "/village-email": "Village email",
  "/training": "Training",
  "/training/steward": "Steward training",
  "/training/resident": "Resident training",
  "/governance": "Governance",
  // Governance's views by the menu's words; the hub itself is named in EXACT_TITLES below.
  "/governance/decisions": "Decisions",
  "/governance/work": "Waiting on you",
  // One change request, a kind of decision since 27 Nov 2026; /changes above stays for links already sent.
  "/governance/decisions/changes": "Change request",
  "/decisions": "Decisions",
  "/propose": "Make a proposal",
  "/propose-a-role": "Make a proposal", // the founding application (QA P1-17: without a key the prefix read "Start a proposal"); its own heading reads "Make a proposal: <role>", and the lead's word is proposal, never apply (1 Dec 2026)
  "/role-applications": "Role proposal",
  "/open-proposals": "A proposed role", // somebody with no account proposed it (0305)
  "/reset": "A fresh start", // clears this device's copy of the site (client/src/pages/Reset.tsx)
  "/role-measures": "How roles are going", // the old address: it redirects to /admin/role-progress
  "/admin/role-progress": "How roles are going", // admins see every circle, a circle's lead their own; counts and medians only
  "/application-status": "Where your proposal is", // the applicant's own page, by the emailed link (role journey L5)
  "/seat-applications": "Role proposal",
  "/season": "Season", // the season fold (27 Nov 2026): one page for the season, joining it, plans and Aligned
  "/season-plans": "The village's season",
  "/welcome": "Welcome",
  "/aboard": "Join",
  "/aboard/welcome": "You're in",
  "/camp": "Camp",
  "/camp/admin": "Camp desk",
  "/rites": "Rites",
  "/rites/packet": "Your printed code",
  "/card": "Your card",
  "/fleet": "The village at a glance",
  "/door": "Ask to join",
  "/season-plans/mine": "Your season",
  "/season-places": "Join the season",
  "/season-places/circles": "The season's circles",
  "/role-path": "A role's path",
  "/aligned": "Aligned",
  "/gratitude": "Gratitude",
  "/404": "Page not found",
  // The OAuth consent page a connector sends a member to (B4); the name is the page's own heading.
  "/oauth/authorize": "Connect an agent",
};

/**
 * A name for one address alone, where its prefix names the pages under it: /governance is "What's happening now",
 * the menu's word for it, while every Governance page below it keeps its own or "Governance" (one name per page,
 * 27 Nov 2026).
 */
export const EXACT_TITLES: Readonly<Record<string, string>> = {
  "/governance": "What's happening now",
};

/**
 * The page part of the title for a location, by longest matching prefix, so
 * /forum/123 still reads as the forum. `{commitment}` is the village's own
 * word for what a member signs. Empty means the location has no page name.
 */
export function pageTitleFor(location: string, words: { commitment?: string; names?: Readonly<Record<string, string>> } = {}): string {
  const bare = location.split(/[?#]/)[0]!.replace(/(.)\/$/, "$1");
  // A story page the village names itself (Admin, Pages, Whole site) takes that name, as its menu entry does.
  if (words.names?.[bare]?.trim()) return words.names[bare]!.trim();
  if (EXACT_TITLES[bare]) return EXACT_TITLES[bare]!;
  const match = Object.keys(PAGE_TITLES)
    .filter((p) => (p === "/" ? location === "/" : location.startsWith(p)))
    .sort((a, b) => b.length - a.length)[0];
  const page = match ? PAGE_TITLES[match] : "";
  return page.replace("{commitment}", words.commitment?.trim() || "Membership agreement");
}

/** "Page · Village", or the village alone where the page has no name. */
export function documentTitle(location: string, village: string, words: { commitment?: string; names?: Readonly<Record<string, string>> } = {}): string {
  const page = pageTitleFor(location, words);
  return page ? `${page} · ${village}` : village;
}
