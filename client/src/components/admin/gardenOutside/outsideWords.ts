/**
 * THE NAMES OF THE PAGES BESIDE ADMIN, in the reader's language. shared/gardenOutsidePages.ts lists the pages and gives
 * each its plain name, for the server and the tests; a person reads the name from here, so a Spanish reader's list in Find
 * and row in a place hold no English. outsideWords.test.ts keeps the two lists equal, page by page.
 */
import { msg } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import type { OutsidePage } from "@shared/gardenOutsidePages";

export const OUTSIDE_PAGE_WORDS: Readonly<Record<string, MessageDescriptor>> = {
  "/admin/review": msg({ message: "Review", context: "admin garden, a page beside Admin, named in its place's row and in Find: /admin/review" }),
  "/admin/proposals": msg({ message: "Proposed changes", context: "admin garden, a page beside Admin, named in its place's row and in Find: /admin/proposals" }),
  "/governance/work": msg({ message: "Approvals", context: "admin garden, a page beside Admin, named in its place's row and in Find: /governance/work" }),
  "/governance/decisions": msg({ message: "Decisions", context: "admin garden, a page beside Admin, named in its place's row and in Find: /governance/decisions" }),
  "/review/structure/:batchId": msg({ message: "Structure review", context: "admin garden, a page beside Admin, named in its place's row and in Find: /review/structure/:batchId" }),
  "/governance/decisions/:id": msg({ message: "A decision", context: "admin garden, a page beside Admin, named in its place's row and in Find: /governance/decisions/:id" }),
  "/governance/decisions/changes/:id": msg({ message: "A change request", context: "admin garden, a page beside Admin, named in its place's row and in Find: /governance/decisions/changes/:id" }),
  "/governance/consent/:id": msg({ message: "A proposal sent for consent", context: "admin garden, a page beside Admin, named in its place's row and in Find: /governance/consent/:id" }),
  "/governance/decisions/drafts/:draftId": msg({ message: "An org chart draft", context: "admin garden, a page beside Admin, named in its place's row and in Find: /governance/decisions/drafts/:draftId" }),
  "/forum": msg({ message: "Forum proposals", context: "admin garden, a page beside Admin, named in its place's row and in Find: /forum" }),
  "/powers": msg({ message: "Powers", context: "admin garden, a page beside Admin, named in its place's row and in Find: /powers" }),
  "/map/circles": msg({ message: "How the village holds power", context: "admin garden, a page beside Admin, named in its place's row and in Find: /map/circles" }),
  "/admin/role-progress": msg({ message: "Role progress", context: "admin garden, a page beside Admin, named in its place's row and in Find: /admin/role-progress" }),
  "/open-proposals/:id": msg({ message: "A proposal", context: "admin garden, a page beside Admin, named in its place's row and in Find: /open-proposals/:id" }),
  "/open-proposals/:id/references": msg({ message: "A proposal's references", context: "admin garden, a page beside Admin, named in its place's row and in Find: /open-proposals/:id/references" }),
  "/role-applications/:id": msg({ message: "A role proposal", context: "admin garden, a page beside Admin, named in its place's row and in Find: /role-applications/:id" }),
  "/roles": msg({ message: "Roles and waiting lists", context: "admin garden, a page beside Admin, named in its place's row and in Find: /roles" }),
  "/season": msg({ message: "Role renewals", context: "admin garden, a page beside Admin, named in its place's row and in Find: /season" }),
  "/rites": msg({ message: "Door requests", context: "admin garden, a page beside Admin, named in its place's row and in Find: /rites" }),
  "/governance/treasury": msg({ message: "Treasury", context: "admin garden, a page beside Admin, named in its place's row and in Find: /governance/treasury" }),
  "/admin/mint": msg({ message: "Mint", context: "admin garden, a page beside Admin, named in its place's row and in Find: /admin/mint" }),
  "/wallet": msg({ message: "Redemptions", context: "admin garden, a page beside Admin, named in its place's row and in Find: /wallet" }),
  "/profile": msg({ message: "Moon review", context: "admin garden, a page beside Admin, named in its place's row and in Find: /profile" }),
  "/funding-rounds": msg({ message: "Funding pots", context: "admin garden, a page beside Admin, named in its place's row and in Find: /funding-rounds" }),
  "/modules": msg({ message: "Starter sets and your plan", context: "admin garden, a page beside Admin, named in its place's row and in Find: /modules" }),
  "/modules/:id": msg({ message: "A module", context: "admin garden, a page beside Admin, named in its place's row and in Find: /modules/:id" }),
  "/network": msg({ message: "Network", context: "admin garden, a page beside Admin, named in its place's row and in Find: /network" }),
  "/map": msg({ message: "Map editor", context: "admin garden, a page beside Admin, named in its place's row and in Find: /map" }),
  "/places": msg({ message: "Place photos", context: "admin garden, a page beside Admin, named in its place's row and in Find: /places" }),
  "/season-places/circles": msg({ message: "Season places", context: "admin garden, a page beside Admin, named in its place's row and in Find: /season-places/circles" }),
  "/governance/how": msg({ message: "Rule changes", context: "admin garden, a page beside Admin, named in its place's row and in Find: /governance/how" }),
  "/quests": msg({ message: "Quests on the board", context: "admin garden, a page beside Admin, named in its place's row and in Find: /quests" }),
  "/village-health": msg({ message: "Village health", context: "admin garden, a page beside Admin, named in its place's row and in Find: /village-health" }),
  "/project-history": msg({ message: "Village board", context: "admin garden, a page beside Admin, named in its place's row and in Find: /project-history" }),
  "/governance": msg({ message: "Agreements and public lines", context: "admin garden, a page beside Admin, named in its place's row and in Find: /governance" }),
  "/sessions": msg({ message: "Meeting templates", context: "admin garden, a page beside Admin, named in its place's row and in Find: /sessions" }),
  "/events": msg({ message: "Event check-in", context: "admin garden, a page beside Admin, named in its place's row and in Find: /events" }),
  "/admin/road": msg({ message: "The road to launch", context: "admin garden, a page beside Admin, named in its place's row and in Find: /admin/road" }),
  "/admin/road/:stone": msg({ message: "A stone on the road", context: "admin garden, a page beside Admin, named in its place's row and in Find: /admin/road/:stone" }),
};

/** What a page beside Admin is called, in the language of the page now. A page with no words here yet keeps its plain name. */
export const outsideName = (page: Pick<OutsidePage, "path" | "label">): string => (OUTSIDE_PAGE_WORDS[page.path] ? i18n._(OUTSIDE_PAGE_WORDS[page.path]) : page.label);
