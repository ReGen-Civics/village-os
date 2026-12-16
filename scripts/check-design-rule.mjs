#!/usr/bin/env node
/**
 * The design rule, held (docs/DESIGN_RULE.md).
 *
 * The lead, 10 Nov 2026: "the design of the role proposal flow doesn't match
 * the design of the rest of the site. We should definitely have a built in rule
 * for matching designs." The rule is the profile's own look: the sheet's night
 * world (`.sheet-night`), the semantic colour tokens, the display face, three
 * corner sizes and one shadow. client/src/components/journey/look.ts names it
 * as class strings; this script fails when a journey file draws outside it.
 *
 * WHAT IT CHECKS, on the files in JOURNEY below (comments stripped first):
 *
 *   world      every journey PAGE imports WORLD from components/journey/look
 *              and puts it on an element, so it stands on the sheet's ground.
 *   palette    no Tailwind default-palette colour (`text-stone-600`,
 *              `bg-red-50`): use the semantic token (`text-muted-foreground`,
 *              `bg-destructive/10`).
 *   tone       no tone-layer colour that the night world does not re-theme
 *              (`text-sage`, `bg-cream`, `text-teal-deep`, `bg-white`): use
 *              `text-open`, `bg-card`, `text-notice`. The one brand fill the
 *              profile keeps, `bg-teal-deep` with `hover:bg-teal-deep-dark`
 *              and white text, is allowed.
 *   colour     no literal colour in a class (`bg-[#fff]`, `text-[rgb(...)]`).
 *   font       no ad-hoc family (`font-serif`, `font-mono`, `font-[...]`):
 *              `font-display` for headings, the body face for the rest,
 *              `font-accent` for a signed letter.
 *   radius     corners from the scale only: `rounded-lg` (fields, buttons),
 *              `rounded-xl` (tiles, main buttons), `rounded-2xl` (panels),
 *              `rounded-full` (rings, chips). Never `rounded-md`, `-sm`,
 *              `-3xl` or `rounded-[...]`.
 *   shadow     `shadow-sm` only (the sheet deepens it on the night ground);
 *              never `shadow-md`/`-lg`/`-xl`/`-2xl`/`shadow-[...]`.
 *   type       no arbitrary text size or tracking (`text-[11px]`,
 *              `tracking-[0.14em]`): `text-xs`, `tracking-widest`.
 *
 * WHY A LIST AND NOT THE TREE. The rule landed with the joining journey made to
 * pass it. Most of the rest of client/src predates it; `--report` prints what
 * it WOULD flag there, file by file, so the next page brought into the rule is
 * chosen from a measured list. Adding a file to JOURNEY is how a page joins.
 *
 * A genuine exception takes `design-ok: <reason>` on its line, and the count of
 * waivers is printed so they stay honest.
 *
 * The colour gates beside it (check-tailwind-palette.mjs, check-theme-literals.mjs)
 * are repo-wide ratchets on colour alone; this one is a hard rule on a short
 * list and also covers type, corners, shadow and the world.
 *
 * Usage:
 *   node scripts/check-design-rule.mjs             # the gate
 *   node scripts/check-design-rule.mjs --report    # what it would flag outside the list
 *   node scripts/check-design-rule.mjs --root <dir> --files a.tsx,b.tsx --pages a.tsx   # self-test
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripComments } from "./brand-strip.mjs";

const flag = (name) => {
  const i = process.argv.indexOf(name);
  return i !== -1 ? process.argv[i + 1] : undefined;
};
const ROOT = path.resolve(flag("--root") ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const REPORT = process.argv.includes("--report");

/** Journey pages: each stands in the sheet's world. */
const PAGES = [
  "client/src/pages/Roles.tsx",
  "client/src/pages/RoleDraft.tsx",
  "client/src/pages/ProposeARole.tsx",
  "client/src/pages/Propose.tsx",
  "client/src/pages/LoveLetter.tsx",
  "client/src/pages/ApplicationStatus.tsx",
  "client/src/pages/StewardJourney.tsx",
  // Rights and agreements (the rights fold, 27 Nov 2026): the two rights pages, Good Neighbor and Leaving Well, as one page.
  "client/src/pages/RightsAndAgreements.tsx",
  "client/src/pages/Quests.tsx",
  // The season, one page (the season fold, 27 Nov 2026): it took in Your season, the village's season, Join the Season and Aligned.
  "client/src/pages/Season.tsx",
  "client/src/pages/TodayCard.tsx",
  // The village calendar, moon first (Phase C, decision 3).
  "client/src/pages/Events.tsx",
  "client/src/pages/SeasonalFestivals.tsx",
  // The gratitude wall, its threads in the night world (Phase C, decision 4).
  "client/src/pages/GratitudeWall.tsx",
  "client/src/pages/Places.tsx",
  "client/src/pages/WorkWithUs.tsx",
  "client/src/pages/Modules.tsx",
  "client/src/pages/RequestMembership.tsx",
  "client/src/pages/EmailPages.tsx",
  "client/src/pages/ProposeQuest.tsx",
  "client/src/pages/Crowdpool.tsx",
  "client/src/pages/ChangeRequest.tsx",
  "client/src/pages/VerifyEmail.tsx",
  "client/src/pages/SetPassword.tsx",
  "client/src/pages/Register.tsx",
  "client/src/pages/Login.tsx",
  "client/src/pages/ForgotPassword.tsx",
  "client/src/pages/SeatApplication.tsx",
  "client/src/pages/ResidentJourney.tsx",
  "client/src/pages/Powers.tsx",
  "client/src/pages/Team.tsx",
  "client/src/pages/HowWeCreate.tsx",
  "client/src/pages/OpenProposal.tsx",
  "client/src/pages/Training.tsx",
  // Decider calm (Phase D, decision 4): every page where people decide stands in the night world.
  "client/src/pages/Review.tsx",
  "client/src/pages/Decisions.tsx",
  "client/src/pages/Decision.tsx",
  // The one Treasury under Governance (27 Nov 2026): the cash budget, the pay desks, prices and the mint.
  "client/src/pages/GovernanceTreasury.tsx",
  // The review page as cards (2026-11-16): where every change an agent proposes is decided.
  "client/src/pages/ProposedChanges.tsx",  // The send and receive page (2026-11-23, credits lane 3): born inside the rule.
  "client/src/pages/Pay.tsx",
  // The investor path (24 Nov 2026, investor remake): into the night world with the other paths.
  "client/src/pages/InvestorJourney.tsx",
  "client/src/pages/ProsperityJourney.tsx",
  // The Governance page's Now view (the Governance brief, 26 Nov 2026): born inside the rule.
  "client/src/pages/GovernanceNow.tsx",
  // How roles are going, its own page (the lead, 27 Nov 2026): born inside the rule.
  "client/src/pages/RoleProgress.tsx",
  // How we work together with the game mechanics folded in (26 Nov 2026): into the night world beside its sibling views.
  "client/src/pages/Governance.tsx",
  // The village's own crowdpooling (crowdpool program, lane MEMBER, 12 Dec 2026): born inside the rule.
  "client/src/pages/CrowdpoolHome.tsx",
  "client/src/pages/CrowdpoolVillage.tsx",
  "client/src/pages/CrowdpoolOffer.tsx",
  "client/src/pages/CrowdpoolOfferStatus.tsx",
  "client/src/pages/CrowdpoolHolderConfirm.tsx",
];

/** Every file the joining journey draws with, pages included. */
const JOURNEY = [
  ...PAGES,
  // Share feedback, in the guide's panel since the fold of /feedback (26 Nov 2026): born inside the rule.
  "client/src/components/feedback/GuideFeedback.tsx",
  "client/src/components/feedback/ShotEditor.tsx",
  // What /places draws since the places fold (26 Nov 2026): the shelf, one place, the viewer, every photo and the queue.
  "client/src/components/places/PlaceCard.tsx",
  "client/src/components/places/PlaceGallery.tsx",
  "client/src/components/places/PhotoGrid.tsx",
  "client/src/components/places/PhotoViewer.tsx",
  "client/src/components/places/PhotoIndex.tsx",
  "client/src/components/places/PhotoReportsPanel.tsx",
  "client/src/components/places/placesApi.ts",
  // The applicant flow's new pieces (QA round 1): the applicant's refine form and the team's notes, versions and guide.
  "client/src/components/openProposal/RefineProposal.tsx",
  "client/src/components/openProposal/ConversationNotes.tsx",
  "client/src/components/openProposal/ProposalVersions.tsx",
  "client/src/components/openProposal/ConversationGuide.tsx",
  // The team's walkthrough and its pieces (QA round 4). Held here, beside the pages: a page in PAGES must put WORLD
  // (a min-h-screen night ground) on its outer element, and this is a card inside OpenProposal.tsx, which does.
  "client/src/components/openProposal/Walkthrough.tsx",
  "client/src/components/openProposal/PrivacyNote.tsx",
  "client/src/components/roleCard/RoleArtBeside.tsx",
  "client/src/components/openProposal/Reflections.tsx",
  "client/src/components/openProposal/WithdrawApplication.tsx",
  "client/src/components/openProposal/BuddyPicker.tsx",
  "client/src/components/profile/FirstWeekCard.tsx",
  "client/src/components/profile/ApplicationNextCard.tsx",
  // The Governance page's views (26 Nov 2026): born inside the rule.
  "client/src/components/governance/now/NowView.tsx",
  "client/src/components/governance/now/GovernanceTabs.tsx",
  // The game mechanics' four folds and what How we work together draws (26 Nov 2026).
  "client/src/pages/GameMechanics.tsx",
  "client/src/pages/gameMechanicsAskVillage.tsx",
  "client/src/components/governance/VoiceSpreadBand.tsx",
  "client/src/components/governance/VillageAgreements.tsx",
  "client/src/components/governance/SettingHistory.tsx",
  "client/src/components/canvas/CanvasPublicLines.tsx",
  "client/src/components/canvas/DecisionMatrix.tsx",
  "client/src/components/canvas/ConflictAgreementPublic.tsx",
  "client/src/components/journey/look.ts",
  // The four chapters of /rights and the frame they share (the rights fold, 27 Nov 2026).
  "client/src/components/rights/chapterParts.tsx",
  "client/src/components/rights/GoodNeighborChapter.tsx",
  "client/src/components/rights/ResidentRightsChapter.tsx",
  "client/src/components/rights/StewardRightsChapter.tsx",
  "client/src/components/rights/LeavingWellChapter.tsx",
  // How roles are going, its own page (27 Nov 2026): the pieces it draws with, and a circle's page's door to it.
  "client/src/components/roleMeasures/parts.tsx",
  "client/src/components/roleMeasures/CircleProgressLink.tsx",
  // The /roles coming-soon group (20 Nov 2026): born inside the rule.
  "client/src/components/roleCard/ComingSoonRoles.tsx",
  // The /quests example stamp and "Quests coming soon" (24 Nov 2026): born inside the rule.
  "client/src/components/openWork/ExampleStamp.tsx",
  "client/src/components/openWork/QuestsComingSoon.tsx",
  "client/src/components/journey/Trail.tsx",
  "client/src/components/journey/Leaf.tsx",
  "client/src/components/calendar/MoonSpiral.tsx",
  "client/src/components/calendar/DayStrip.tsx",
  "client/src/components/calendar/MoonTurnings.tsx",
  "client/src/components/agent/ConnectorSetupPanel.tsx",
  "client/src/components/roleDraft/SeasonGoals.tsx",
  // The commons (Phase D): the season's goals as circles with moss, on Your season (it left the landing on 24 Nov 2026).
  "client/src/components/commons/Commons.tsx",
  "client/src/components/commons/CommonsPanel.tsx",
  "client/src/components/roleDraft/ArchetypeStep.tsx",
  "client/src/components/roleDraft/IkigaiDoor.tsx",
  "client/src/components/roleDraft/DiscoverStep.tsx",
  "client/src/components/roleDraft/HumanDesignStep.tsx",
  "client/src/components/roleDraft/DraftCarry.tsx",
  "client/src/components/roleDraft/CastStrip.tsx",
  "client/src/components/roleDraft/Burst.tsx",
  "client/src/components/roleDraft/SelectStepper.tsx",
  "client/src/components/governance/ProposalWizard.tsx",
  "client/src/components/governance/WizardField.tsx",
  "client/src/components/governance/WizardStepper.tsx",
  "client/src/components/governance/GoalsList.tsx",
  "client/src/components/governance/GoalsField.tsx",
  "client/src/components/governance/SeasonGoalField.tsx",
  "client/src/components/governance/SeatPicksField.tsx",
  "client/src/components/governance/DraftCards.tsx",
  "client/src/components/FaqSection.tsx",
  // What the investor page and the landing draw beside it (24 Nov 2026, investor remake).
  "client/src/components/InvestorSummary.tsx",
  "client/src/components/BuildProgress.tsx",
  "client/src/components/approvals/ApprovalInbox.tsx",
  "client/src/components/profile/OnboardingPath.tsx",
  "client/src/components/alignment/EndingActions.tsx",
  "client/src/components/alignment/LeavingEnds.tsx",
  "client/src/components/alignment/AlignmentReview.tsx",
  "client/src/components/alignment/AlignmentMarks.tsx",
  // The send and receive page's parts, and the profile's door to it (2026-11-23).
  "client/src/components/pay/PaySteps.tsx",
  "client/src/components/pay/ReceivePanel.tsx",
  "client/src/components/pay/ScanLink.tsx",
  "client/src/components/pay/QrCode.tsx",
  "client/src/components/pay/PayDoor.tsx",
  "client/src/components/alignment/AlignmentCard.tsx",
  "client/src/components/alignment/RegisterEntry.tsx",
  "client/src/components/alignment/AlignButton.tsx",
  "client/src/components/alignment/ConfidentialityCard.tsx",
  // The season page's tabs and the cards they draw (the season fold).
  "client/src/components/season/JoinSeason.tsx",
  "client/src/components/season/VillagePlans.tsx",
  "client/src/components/season/YourPlan.tsx",
  "client/src/components/season/AlignedPanel.tsx",
  "client/src/components/season/seasonSteps.tsx",
  "client/src/components/season/ReadFailed.tsx",
  "client/src/components/season/TabBoundary.tsx",
  "client/src/components/seasonPlans/PlanCard.tsx",
  "client/src/components/seasonPlans/RoleCarryOn.tsx",
  "client/src/components/seasonPlans/SeasonGoalsFields.tsx",
  // The decider and holder side of a proposal (audit M11). CircleConsent.tsx joined with decider calm, below.
  "client/src/components/openProposal/AboutYou.tsx",
  "client/src/components/openProposal/MembershipAtApplication.tsx",
  "client/src/components/openProposal/ProposalAttachments.tsx",
  "client/src/components/openProposal/RoleCardBridge.tsx",
  "client/src/components/modules/ModuleGate.tsx",
  "client/src/components/admin/OnboardingPathEditor.tsx",
  "client/src/pages/RequestMembership.tsx",
  // Profile Today (Phase B): our first 14 days and the week.
  "client/src/components/today/FirstFourteenDays.tsx",
  "client/src/components/today/WeekStrip.tsx",
  // Decider calm (Phase D, decision 4): what a decider reads and answers in, on the sheet's tokens.
  "client/src/components/roleProposal/CircleConsent.tsx",
  "client/src/components/governance/YourTurn.tsx",
  "client/src/components/governance/ConsentSeal.tsx",
  "client/src/components/governance/DecisionCard.tsx",
  "client/src/components/governance/DecisionOutcome.tsx",
  "client/src/components/governance/VoteWidget.tsx",
  "client/src/components/governance/VoteResult.tsx",
  "client/src/components/governance/VoteClock.tsx",
  "client/src/components/governance/VoterRoll.tsx",
  "client/src/components/governance/ObjectionPanel.tsx",
  "client/src/components/governance/CloseBeat.tsx",
  "client/src/components/governance/StewardSlate.tsx",
  "client/src/components/governance/TransferCeremony.tsx",
  "client/src/components/governance/LandingClock.tsx",
  "client/src/components/governance/QuorumField.tsx",
  "client/src/components/governance/MyStanding.tsx",
  "client/src/components/governance/WeightRecord.tsx",
  "client/src/components/governance/ExportByVote.tsx",
  "client/src/components/review/ConsentQueue.tsx",
  "client/src/components/review/OwedPostings.tsx",
  "client/src/components/review/OwedCancels.tsx",
  "client/src/components/governance/ChangeRequestsSection.tsx",
  "client/src/components/governance/work/ApprovalsSection.tsx",
  "client/src/components/review/QuestProposalCard.tsx",
  // The review page's batch and change cards, in the role card's hand (2026-11-16).
  "client/src/components/proposals/BatchCard.tsx",
  "client/src/components/proposals/ChangeCard.tsx",
  "client/src/components/proposals/Diff.tsx",
  "client/src/components/proposals/ProposalEditor.tsx",
  // Find anything (#1879): the site search's door and its dialog, born inside the rule.
  "client/src/components/search/FindAnything.tsx",
  "client/src/components/search/FindAnythingDialog.tsx",
  // What the crowdpool pages draw with (lane MEMBER, 12 Dec 2026): born inside the rule.
  "client/src/components/crowdpool/Builder.tsx",
  "client/src/components/crowdpool/BuilderPlace.tsx",
  "client/src/components/crowdpool/BuilderParts.tsx",
  "client/src/components/crowdpool/BuilderSend.tsx",
  "client/src/components/crowdpool/CampaignPieces.tsx",
  "client/src/components/crowdpool/Cofounder.tsx",
  "client/src/components/crowdpool/OfferSummary.tsx",
  "client/src/components/crowdpool/NamedOffers.tsx",
  "client/src/components/crowdpool/NotMineDoor.tsx",
  "client/src/components/crowdpool/TestBanner.tsx",
];

const listFlag = (name) => flag(name)?.split(",").filter(Boolean);
const pages = listFlag("--pages") ?? PAGES;
const files = listFlag("--files") ?? JOURNEY;

const TW_FAMILIES =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTIL = "bg|text|border|border-[trblxy]|ring|ring-offset|outline|divide|from|via|to|fill|stroke|accent|caret|decoration|placeholder|shadow";
const PRE = "(?<![\\w-])(?:[\\w-]+:)*";

/** Each rule: an id, a pattern over a stripped line, and the "use X, not Y" it prints. */
const RULES = [
  { id: "palette", re: new RegExp(`${PRE}(?:${UTIL})-(?:${TW_FAMILIES})-\\d{2,3}(?:\\/\\d+)?(?![\\w-])`, "g"), use: "a semantic token (text-foreground, text-muted-foreground, bg-card, bg-muted, border-border, text-notice, text-open, text-destructive)" },
  {
    id: "tone",
    re: new RegExp(`${PRE}(?:${UTIL})-(?:teal|teal-light|teal-band|teal-deep|aqua|aqua-light|cream|cream-dark|sage|sage-light|amber|amber-light|amber-ink|amber-on-band|forest|gold|coral|cyan|green-light|gray-light|ocean|white|black|secondary|accent)(?:\\/\\d+)?(?![\\w-])`, "g"),
    // The profile's own brand fill: bg-teal-deep, its hover partner, and white text on it.
    allow: (m) => /^(?:hover:)?bg-teal-deep(?:-dark)?$/.test(m) || /^text-white$/.test(m),
    use: "the sheet's tokens: text-notice (gold), text-open (living green), bg-card / bg-muted, border-border",
  },
  { id: "colour", re: new RegExp(`${PRE}(?:${UTIL})-\\[(?:#|rgb|hsl|oklch)[^\\]]*\\]`, "g"), use: "a token; a literal colour never re-themes" },
  { id: "font", re: new RegExp(`${PRE}font-(?:serif|sans|mono|\\[[^\\]]*\\])(?![\\w-])`, "g"), use: "font-display for headings (the body face is the default)" },
  { id: "radius", re: new RegExp(`${PRE}rounded(?:-[trblse]{1,2})?-(?:sm|md|3xl|\\[[^\\]]*\\])(?![\\w-])`, "g"), use: "rounded-lg, rounded-xl, rounded-2xl or rounded-full" },
  { id: "shadow", re: new RegExp(`${PRE}shadow-(?:md|lg|xl|2xl|inner|\\[[^\\]]*\\])(?![\\w-])`, "g"), use: "shadow-sm" },
  { id: "type", re: new RegExp(`${PRE}(?:text|tracking|leading)-\\[[^\\]]*\\]`, "g"), use: "text-xs, tracking-widest, leading-snug / leading-relaxed" },
];

/**
 * THE NATURE KIT (game feel wave 2, 11 Nov 2026): the shared drawings the
 * chosen designs grow from, held to the same rule as the journey. Kept apart
 * from JOURNEY so a lane adding pages there never meets this list.
 *
 * THE FIREFLY EXCEPTION. Firefly glow is the one light the art direction
 * allows to loop, and only around the one next act or inside an
 * illustration, resting after about 20 seconds without input. It is drawn in
 * the kit's own stylesheet (components/journey/nature/nature.css), from the
 * sheet's knobs, so no class string here carries a literal glow or an
 * arbitrary shadow, and none needs a waiver. A `shadow-[...]` or a literal
 * colour in these files is still a problem: the glow belongs to the kit's
 * stylesheet, never to a page's classes.
 */
const NATURE_KIT = [
  "client/src/components/journey/nature/Fireflies.tsx",
  "client/src/components/journey/nature/SeedOfLife.tsx",
  "client/src/components/journey/nature/FernUnfurl.tsx",
  "client/src/components/journey/nature/Vesica.tsx",
  "client/src/components/journey/nature/MoonPhase.tsx",
  "client/src/components/journey/nature/RootStrip.tsx",
];
/**
 * THE QUIET STATES (Phase B, lane B3): the shared loader, the empty states and
 * the 404, each in the night world with one door. Kept apart from JOURNEY and
 * NATURE_KIT for the same reason the kit is: a lane adding pages never meets it.
 */
const QUIET_STATES = [
  "client/src/components/quiet/QuietEmpty.tsx",
  "client/src/components/quiet/OffTheTrail.tsx",
  "client/src/components/natural/QuietLoading.tsx",
  "client/src/pages/NotFound.tsx",
];
/** A self-test names its own files; the gate itself also holds the kit and the quiet states. */
const held = listFlag("--files") ? files : [...files, ...NATURE_KIT, ...QUIET_STATES];

/** Comments out: block comments across lines first, then each line's `//` tail. */
function linesOf(src, ext) {
  const blanked = src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  return blanked.split("\n").map((l) => stripComments(l, ext));
}

function scan(rel) {
  const abs = path.join(ROOT, rel);
  const src = fs.readFileSync(abs, "utf8");
  const raw = src.split("\n");
  const hits = [];
  let waived = 0;
  linesOf(src, path.extname(rel)).forEach((line, i) => {
    if (/design-ok:/.test(raw[i] ?? "")) {
      if (RULES.some((r) => (line.match(r.re) ?? []).some((m) => !r.allow?.(m)))) waived++;
      return;
    }
    for (const r of RULES) {
      for (const m of line.match(r.re) ?? []) if (!r.allow?.(m)) hits.push({ line: i + 1, rule: r.id, cls: m, use: r.use });
    }
  });
  return { hits, waived, src };
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name)) out.push(path.relative(ROOT, p).split(path.sep).join("/"));
  }
  return out;
}

if (REPORT) {
  const inList = new Set(held);
  const rows = walk(path.join(ROOT, "client", "src"))
    .filter((f) => !inList.has(f))
    .map((f) => ({ f, n: scan(f).hits.length }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n);
  const total = rows.reduce((s, r) => s + r.n, 0);
  console.log(`design rule, outside the journey: ${total} classes in ${rows.length} files would be flagged.`);
  for (const r of rows.slice(0, Number(flag("--top") ?? 40))) console.log(`  ${String(r.n).padStart(4)}  ${r.f}`);
  process.exit(0);
}

const problems = [];
let waivers = 0;
for (const rel of held) {
  if (!fs.existsSync(path.join(ROOT, rel))) {
    problems.push(`${rel}: listed in JOURNEY but missing. Remove it from the list or restore the file.`);
    continue;
  }
  const { hits, waived, src } = scan(rel);
  waivers += waived;
  for (const h of hits) problems.push(`${rel}:${h.line}  [${h.rule}] ${h.cls}  -> use ${h.use}`);
  if (pages.includes(rel)) {
    const imported = /import\s*\{[^}]*\bWORLD\b[^}]*\}\s*from\s*["']@\/components\/journey\/look["']/.test(src);
    const used = /\$\{WORLD\}|\{WORLD\}/.test(src);
    if (!imported || !used) problems.push(`${rel}  [world] a journey page puts WORLD (components/journey/look) on its outer element, so it stands on the sheet's ground.`);
  }
}

if (problems.length) {
  console.error(`design rule: ${problems.length} problem(s) in the joining journey (docs/DESIGN_RULE.md).`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`design rule: ${held.length} journey and nature kit files, ${pages.length} pages in the sheet's world, 0 problems, ${waivers} waiver(s).`);
