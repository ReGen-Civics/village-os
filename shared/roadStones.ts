/**
 * THE FOURTEEN STONES of the road to launch, and the stone every requirement
 * sits on.
 *
 * A village meets four lists on its way to the launch vote, each written at a
 * different time and each with a page of its own:
 *
 *   launch rows     shared/launchRequirements.ts   the Journey to Launch page
 *   setup seeds     shared/guilds.ts               the setup game
 *   module needs    shared/setupNeeds.ts           no page at all, until now
 *   wizard fields   the Setup Wizard's steps       Admin, "Make this yours"
 *
 * The road is ONE list. This file is the whole of how the four become one:
 * every item of every source sits on exactly one stone, and the stones have
 * one order. Nothing here checks anything, gates anything or holds a word a
 * person reads. The view that carries state is server/lib/roadView.ts.
 *
 * ── THE RULES THIS FILE IS HELD TO (shared/roadStones.test.ts) ─────────────
 *
 *   1. Every launch row, seed, module need, wizard step and wizard field that
 *      exists today has a stone, by a line in a table below. A new one fails
 *      the test until somebody places it, which is the point: an item with no
 *      stone is an item a founder never meets.
 *   2. No table names an id that no longer exists.
 *   3. THE IDS NEVER CHANGE. A stone's id is its address (`/admin/road/<id>`),
 *      what the server remembers, and what an old link lands on. The test
 *      holds the list to the fourteen below, in this order.
 *
 * ── WHAT IS DERIVED AND WHAT IS TYPED ───────────────────────────────────────
 *
 * A seed that names a launch row (`launchRequirement`) sits on that row's
 * stone, always, so the proof and the thing it proves are never two stones
 * apart. Only a seed with no row has a line of its own.
 *
 * The launch rows a module's listing generates (`listing-credential-<id>` and
 * its two siblings) are placed by their prefix, because the catalogue makes
 * them and a new connected module must not need an edit here.
 *
 * ── AT RUN TIME NOTHING IS EVER DROPPED ─────────────────────────────────────
 *
 * A village may run a fork with a module, a seed or a row of its own that
 * these tables have never heard of. `stoneOf...` then answers with a fallback
 * stone and says so (`placed: "fallback"`), so the item is still on the road.
 * The test above is what keeps upstream's own items off the fallback.
 */

/** The fourteen, in the order a village walks them. Frozen: see rule 3. */
export const ROAD_STONE_IDS = [
  "host",
  "claim",
  "name",
  "purpose",
  "modules",
  "agreements",
  "people",
  "seating",
  "connect",
  "money",
  "honour",
  "rehearse",
  "handover",
  "vote",
] as const;

export type RoadStoneId = (typeof ROAD_STONE_IDS)[number];

export type RoadSource = "launch" | "seed" | "need" | "wizard";

/** Where the road lives. A stone's own page is this plus its id. */
export const ROAD_PATH = "/admin/road";

export function roadStonePath(stone: RoadStoneId): string {
  return `${ROAD_PATH}/${stone}`;
}

/** The Ceiba's view for the road itself, the stone list; each stone is a view under its own id beside it. */
export const CEIBA_ROAD_VIEW = "road";

/**
 * A Ceiba view's address in the garden: the shell's `viewAddress("ceiba", view, params)`
 * (client/src/components/admin/gardenMount/placeKit.ts), held equal by client/src/components/admin/ceiba/place.test.ts.
 * Kept here so the road's pages and the old doors reach it without loading the shell.
 */
export function ceibaViewPath(view: string, params: Readonly<Record<string, string>> = {}): string {
  const q = new URLSearchParams({ place: "ceiba", view });
  for (const [k, v] of Object.entries(params)) if (k !== "place" && k !== "view") q.set(k, v);
  return `/admin?${q.toString()}`;
}

/** The launch row the backup drill is (shared/launchRequirements.ts), opened in view from the stone list. */
export const BACKUP_DRILL_ROW = "backups-drilled";

export function isRoadStoneId(v: unknown): v is RoadStoneId {
  return typeof v === "string" && (ROAD_STONE_IDS as readonly string[]).includes(v);
}

export interface Placed {
  stone: RoadStoneId;
  /** "table": a line in this file. "row": a seed following its launch row. "prefix": a generated row. "fallback": nothing knew it. */
  placed: "table" | "row" | "prefix" | "fallback";
}

/* ── 1. LAUNCH ROWS ────────────────────────────────────────────────────────── */

export const LAUNCH_ROW_STONES: Readonly<Record<string, RoadStoneId>> = {
  // Host: every variable the hosting service holds, in one sitting.
  "admin-password": "host",
  "break-glass-email": "host",
  "village-secrets-key": "host",
  "session-secret": "host",
  "site-address": "host",
  // The backup drill is a host fact first, and re-proved in the Spring after launch (WEAVE.md list (b), 28 Nov).
  "backups-drilled": "host",
  // Claim: the first founder exists.
  "founder-appointed": "claim",
  // Name it: name, token names, timezone, currency, look.
  "brand-basics": "name",
  "brand-token-names": "name",
  // The timezone goes with the first season it belongs to, and the currency with the money (WEAVE.md).
  "village-timezone": "modules",
  "village-currency": "money",
  // Say what it is for: purpose statement, needs, welcome and walk.
  "gps-written": "purpose",
  "welcome-walk": "purpose",
  // Choose what runs: modules, opening governance to members, the first season, starter quests.
  "modules-decided": "modules",
  "season-seeded": "modules",
  "starter-quests": "modules",

  // Agree how you decide and part: exit terms, closing policy, conflict door, canvas.
  "exit-policy-terms": "agreements",
  "closing-policy-named": "agreements",
  "conflict-door": "agreements",
  "canvas-on-record": "agreements",
  // Opening governance to members is how the village decides, so it sits with the agreements (WEAVE.md).
  "governance-on-for-members": "agreements",
  // Bring your first people: everybody with a login of their own.
  "admin-identities": "people",
  // Seat the people: terms for roles that pay cash.
  "unpriced-cash-seats": "seating",
  // Connect: email, the guide, payments.
  "resend-key": "connect",
  "email-domain": "connect",
  "email-sender": "connect",
  "email-postal-address": "connect",
  "email-delivery-reports": "connect",
  "stripe-keys": "connect",
  "stripe-webhook": "connect",
  // The Anthropic key is the guide's, and the guide sits on Say what it is for (40a), so the two are one item there
  // (WIZARD_STEP_ROWS below). A village's own key for its own agent stays with the other connections.
  "assistant-key": "purpose",
  "assistant-own-key": "connect",
  // Set the money: somewhere for the pool token to go, the issuance cap.
  "pool-token-spendable": "money",
  "issuance-cap": "money",
  // The village's own domain is a connection (WEAVE.md). Rehearse holds the test run and the practice launch.
  "custom-domain": "connect",
};

/** Rows the module catalogue generates, placed by how their id starts. */
export const LAUNCH_ROW_PREFIX_STONES: ReadonlyArray<readonly [string, RoadStoneId]> = [
  ["listing-member-driver-", "connect"],
  ["listing-credential-", "connect"],
  ["listing-lent-key-", "connect"],
];

/** Where a row nobody placed goes, by the group the old page drew it in. */
const LAUNCH_GROUP_FALLBACK: Readonly<Record<string, RoadStoneId>> = {
  identity: "people",
  brand: "name",
  integrations: "connect",
  modules: "modules",
  governance: "agreements",
  reach: "host",
};

export function stoneOfLaunchRow(row: { id: string; group?: string }): Placed {
  const typed = LAUNCH_ROW_STONES[row.id];
  if (typed) return { stone: typed, placed: "table" };
  for (const [prefix, stone] of LAUNCH_ROW_PREFIX_STONES) {
    if (row.id.startsWith(prefix)) return { stone, placed: "prefix" };
  }
  return { stone: LAUNCH_GROUP_FALLBACK[String(row.group ?? "")] ?? "modules", placed: "fallback" };
}

/* ── 2. SETUP SEEDS ────────────────────────────────────────────────────────── */

/** Seeds with no launch row of their own. A seed that names a row follows the row. */
export const SEED_STONES: Readonly<Record<string, RoadStoneId>> = {
  // Host: the hosting service, the database, the keys the server seals with.
  "railway-root": "host",
  "database-url": "host",
  "frontend-url": "host",
  "member-secrets-key": "host",
  "trusted-proxy-hops": "host",
  "error-webhook-url": "host",

  // Connect: every outside service the village talks to.
  "dns-root": "connect",
  "resend-account": "connect",
  "resend-setup-key": "connect",
  "email-from": "connect",
  "google-oauth-client": "connect",
  "founder-emails": "connect",
  "voice-transcription-key": "connect",
  "voice-transcription-groq-key": "connect",
  "voice-transcription-selfhosted-key": "connect",
  "turnstile-secret-key": "connect",
  "entrance-pass-token": "connect",
  "calendar-booking-webhook-secret": "connect",
  "brevo-api-key": "connect",
  "governance-hub-secret": "connect",
  "hypha-voice-webhook-secret": "connect",
  "consent-hub-read-key": "connect",
  "fix-desk-token": "connect",
  "basescan-api-key": "connect",
  "hypha-space-key": "connect",
  "hypha-operator-key": "connect",
  "base-rpc-url": "connect",
  "satellite-imagery-key": "connect",
  "riverside-webhook-secret": "connect",
};

export function stoneOfSeed(seed: { id: string; launchRequirement?: string | null }): Placed {
  if (seed.launchRequirement) {
    const row = stoneOfLaunchRow({ id: seed.launchRequirement });
    // A row the tables know decides. A row they do not know leaves the seed to its own line.
    if (row.placed !== "fallback") return { stone: row.stone, placed: "row" };
  }
  const typed = SEED_STONES[seed.id];
  if (typed) return { stone: typed, placed: "table" };
  return { stone: "connect", placed: "fallback" };
}

/* ── 3. MODULE NEEDS ───────────────────────────────────────────────────────── */

/** A need's id is unique only inside its module, so its key here is both. */
export function needKey(moduleId: string, needId: string): string {
  return `${moduleId}/${needId}`;
}

export const NEED_STONES: Readonly<Record<string, RoadStoneId>> = {
  // Choose what runs: what a chosen module needs before it has anything to show, and its first decisions.
  "map/first-circle": "modules",
  "resources/first-flow": "modules",
  "stays/first-room": "modules",
  "automation/first-recording": "modules",
  "health/first-measurement": "modules",
  "library/first-item": "modules",
  "badges/first-badge": "modules",
  "exchange/first-listing": "modules",
  "redemption/process-text": "modules",
  "commerce/first-product": "modules",
  "crowdpool/first-campaign": "modules",
  "tools/first-tool": "modules",
  "events/hemisphere": "modules",
  "hidden-map/basemap": "modules",
  "season-places/dated-seasons": "modules",
  "hypha/dho-address": "modules",
  "hypha/choose-parts": "modules",
  "hypha/space-number": "modules",
  "comms/consent-words": "modules",
  "saberra/service-address": "modules",
  // Seat the people: a power somebody has to hold.
  "funding-rounds/pot-holder": "seating",
  "places/registry-keeper": "seating",
  "hidden-map/map-keeper": "seating",
  "camp/camp-host": "seating",
  "moon-review/work-approver": "seating",
  "moon-review/invoice-approver": "seating",
  "comms/who-runs-comms": "seating",
  // Connect: the village's email, and the services a module talks to.
  "comms/sender": "connect",
  "comms/postal-address": "connect",
  "comms/test-email": "connect",

};

export function stoneOfNeed(moduleId: string, needId: string): Placed {
  const typed = NEED_STONES[needKey(moduleId, needId)];
  if (typed) return { stone: typed, placed: "table" };
  return { stone: "modules", placed: "fallback" };
}

/* ── 4. THE SETUP WIZARD ───────────────────────────────────────────────────── */

/**
 * The wizard's eight steps, by the key the wizard itself uses
 * (`SetupStepKey`, client/src/components/admin/setupProgress.ts). The label is
 * the wizard's own, held equal to it by the test, so the road never renames a
 * step a founder already knows.
 */
/*
 * ONE SETUP JOURNEY (the lead, 2 Dec 2026, item 40: Make this yours folds into the road, "not just linking in but
 * folding it into one coherent path"). Each step sits on the stone it belongs to:
 *   - the guide on Say what it is for (40a), beside the purpose it helps write;
 *   - Map & styling on Say what it is for too, beside the welcome walk it shapes;
 *   - Go live's hosting on Host, where the hosting is done.
 */
export const WIZARD_STEP_STONES = {
  guide: { stone: "purpose", label: "Bring your agent or guide" },
  identity: { stone: "name", label: "Identity" },
  needs: { stone: "purpose", label: "What this village is for" },
  images: { stone: "name", label: "Pictures" },
  numbers: { stone: "money", label: "Numbers" },
  content: { stone: "modules", label: "Content" },
  map: { stone: "purpose", label: "Map & styling" },
  technical: { stone: "host", label: "Go live" },
} as const satisfies Record<string, { stone: RoadStoneId; label: string }>;

export type RoadWizardStep = keyof typeof WIZARD_STEP_STONES;

/*
 * NOTHING ASKED TWICE (the one setup road, item 40). Where a wizard step and a launch row ask the same thing, the road
 * shows ONE item: the launch row, carrying the step's boxes and what is still blank in them. The row's own check
 * decides a blocking or recommended row; an optional row is done when either the row or the step says done, because
 * the step also counts a village that brought its own agent and the row only sees the Anthropic key.
 *   - Identity and "Name your village": the name blocks launch, the other boxes are optional.
 *   - What this village is for and "Write your governing purpose statement": the statement blocks, the needs do not.
 *   - Bring your agent or guide and "Connect the AI guide".
 * The test holds each pair on one stone.
 */
export const WIZARD_STEP_ROWS = {
  identity: "brand-basics",
  needs: "gps-written",
  guide: "assistant-key",
} as const satisfies Partial<Record<RoadWizardStep, string>>;

/*
 * THE VILLAGE'S PUBLISHED WORDS, EACH ON THE STONE IT DESCRIBES (the lead, 2 Dec 2026, item 40b). Make this yours drew
 * every editor of published words in one Content step; on the road each sits where a founder is already thinking about
 * the thing it describes. Keyed by the editor's admin tab (client/src/components/admin/setupProgress.ts,
 * SETUP_CONTENT_EDITORS), plus the character classes panel under `archetypes`. The test holds every editor placed.
 */
export const CONTENT_EDITOR_STONES = {
  "org-chart": "seating",
  team: "people",
  faqs: "purpose",
  milestones: "purpose",
  "training-modules": "people",
  "visit-config": "name",
  "investor-summary": "money",
  season: "modules",
  "quests-admin": "modules",
  archetypes: "people",
} as const satisfies Record<string, RoadStoneId>;

export type ContentEditorKey = keyof typeof CONTENT_EDITOR_STONES;

/** The stones that draw any of the village's published words. */
export const CONTENT_STONES: readonly RoadStoneId[] = Array.from(new Set(Object.values(CONTENT_EDITOR_STONES)));

export const ROAD_WIZARD_STEPS = Object.keys(WIZARD_STEP_STONES) as RoadWizardStep[];

export function stoneOfWizardStep(step: string): Placed {
  const typed = (WIZARD_STEP_STONES as Record<string, { stone: RoadStoneId }>)[step];
  if (typed) return { stone: typed.stone, placed: "table" };
  return { stone: "name", placed: "fallback" };
}

/** The `setting=` an address names a setup step by: `step.needs`. The old Setup tab's address opens that step's stone. */
const STEP_SETTING = "step.";
export function wizardStepSetting(step: RoadWizardStep): string {
  return `${STEP_SETTING}${step}`;
}
/** The setup step a `setting=` names, or null when it names none. */
export function stepOfSetting(setting: string): RoadWizardStep | null {
  const step = setting.startsWith(STEP_SETTING) ? setting.slice(STEP_SETTING.length) : "";
  return (ROAD_WIZARD_STEPS as readonly string[]).includes(step) ? (step as RoadWizardStep) : null;
}

/**
 * Every box the wizard draws, as `<group>.<key>` of the brand record, with the
 * step it is drawn in. A field sits on its step's stone. The test holds this
 * list to the two lists the wizard publishes (`IDENTITY_WIZARD_FIELDS` and
 * each step's measured `fields`). The last four are drawn inline by the wizard
 * and published nowhere, so they are here by reading the page, and a box added
 * there the same way is one this file cannot see.
 */
export const WIZARD_FIELD_STEPS: Readonly<Record<string, RoadWizardStep>> = {
  "project.name": "identity",
  "project.tagline": "identity",
  "project.heroHeadline": "identity",
  "project.heroBody": "identity",
  "project.memberName": "identity",
  "project.catalystName": "identity",
  "project.roleName": "identity",
  "project.seatName": "identity",
  "project.commitmentName": "identity",
  "project.location": "identity",
  "project.footerBlurb": "identity",
  "images.hero": "images",
  "images.investorHero": "images",
  "images.residentHero": "images",
  "images.stewardHero": "images",
  "images.prosperityHero": "images",
  "images.masterPlanHero": "images",
  "images.logo": "images",
  "images.heartLogo": "images",
  "images.favicon": "images",
  // Drawn inline by the wizard's Identity step (currency: see below).
  "project.siteUrl": "identity",
  "project.eventsUrl": "identity",
  "project.contactEmail": "identity",
  // Drawn on the road with the Numbers step, on Set the money, beside the currency's own launch row (item 40). The old
  // Setup tab still draws it under Identity.
  "project.fiatCurrency": "numbers",
};

export function stoneOfWizardField(field: string): Placed {
  const step = WIZARD_FIELD_STEPS[field];
  if (step) return { stone: WIZARD_STEP_STONES[step].stone, placed: "table" };
  return { stone: "name", placed: "fallback" };
}
