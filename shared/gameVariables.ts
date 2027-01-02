/**
 * THE VARIABLES REGISTRY: the foundation every other system reads from.
 *
 * Every tunable number, toggle, threshold and address in the game lives here as
 * data, editable from Admin, so a village customizes its game without a
 * developer and without a deploy. This is the layer that makes the platform
 * genuinely re-usable: two land projects running the same code can play very
 * different games purely by editing these values.
 *
 * The rule going forward: if a rule of the game is expressed as a literal in
 * code, it belongs here instead. `shared/gameConfig.ts` keeps IDENTITY (names,
 * paths, stage ladder, images); this file keeps BEHAVIOUR (how much, how often,
 * which mode).
 *
 * Values are stored as strings and parsed by `type`, so one table holds numbers,
 * booleans, choices and contract addresses without a column per kind. Regen
 * civics' equivalent table is numeric-only (`decimal(20,6)`), which cannot
 * express "equal voice or mirror Hypha" or an ERC-20 address; this shape can.
 */

import { MINT_CAP_SCOPE } from "./mintCapWords";
import { GAME_CONFIG } from "./gameConfig";
import { STAGE_UNLOCKS } from "./capabilities";
import { NEED_DEPTHS, NEED_DEPTH_LABELS } from "./needs";
import { TIER_FLOORS, type Criticality } from "./governanceEngine";
import { MINT_RULE, SUBJECT_THRESHOLDS, VILLAGE_LAUNCH } from "./ballotSubjects";
import { isAnchorDateAcceptable } from "./villageMoon";
import { villageSeasonsProblem } from "./villageSeasons";
import { PREREQUISITES_KEY, prerequisitesProblem } from "./rolePrerequisites";
import { villageWordsProblem } from "./applyLimits";
import { legacyChoice } from "./choiceValue";
import { autonym, LOCALES, offerLocaleKey } from "./i18nLocales";
import { CHANGE_SET_CAP_DEFAULT, CHANGE_SET_CAP_KEY, CHANGE_SET_CAP_MAX, CHANGE_SET_CAP_MIN } from "./changeSetCap";
import { CONFLICT_INTRO_DEFAULT, CONFLICT_INTRO_KEY } from "./conflictIntro";
import { askedRolesProblem, ROLE_ID_LIST_KEYS, ROLE_PROPOSAL_ADVISE_ROLES_KEY, ROLE_PROPOSAL_CONSENT_ROLES_KEY, ROLE_PROPOSAL_MIN_CONSENTS_KEY } from "./proposalAskedRoles";
import { CRASH_ALERT_RECIPIENTS_KEY, crashAlertRecipientsProblem } from "./crashAlerts";
import { GATHERING_LIMIT_DEFAULT, GATHERING_LIMIT_KEY, REVIEW_DAYS_DEFAULT, REVIEW_DAYS_KEY } from "./changeRequestLimits";

export type VariableType = "integer" | "decimal" | "percentage" | "boolean" | "choice" | "text" | "longtext";

/**
 * How long a `longtext` value may be, in characters.
 *
 * `text` stops at 255 because that is what `game_variables`.`value` held.
 * Migration 0212 widened that column to TEXT, which is 65,535 BYTES, and a
 * character is up to four of them under utf8mb4. 4,000 characters therefore
 * cannot overflow the column even when every character is an emoji, which is
 * the property worth having: MySQL in strict mode REFUSES an oversized write
 * rather than truncating it, so a cap that could be wrong would show up as a
 * village losing a paragraph it had already typed.
 */
export const LONGTEXT_MAX = 4000;

/** How much of `characters.forge_style` a portrait provider is handed. */
export const FORGE_STYLE_MAX = 1500;

/**
 * What a `longtext` value becomes before it is validated, stored, or compared.
 *
 * Three things happen here and each one is a decision:
 *
 *   1. CRLF and a lone CR become one newline. The founders editing these
 *      paragraphs are on Windows browsers, a textarea submits CRLF, and a
 *      value that round-trips through the database with a carriage return in
 *      it compares unequal to the same words typed on a Mac. `setVariable`
 *      stores deltas only and DELETES the row when the value equals the
 *      platform default (except for a `placeDependent` dial, which keeps its
 *      row on purpose), so an invisible CR is the difference between a village
 *      inheriting future defaults and being frozen on today's.
 *   2. Control characters go, and newlines and tabs stay. A NUL or an escape
 *      sequence in a value that is rendered to members is never something a
 *      person typed on purpose; \n and \t are, and they are the whole reason
 *      this type exists.
 *   3. The bidi overrides and isolates go (U+202A-U+202E, U+2066-U+2069).
 *      They are not control characters in the Cc sense and are worth naming
 *      separately: they reorder the characters AROUND them when rendered, so
 *      a value carrying one can display words in an order nobody wrote. They
 *      are stripped here rather than escaped at render time because there are
 *      several render sites and one write path.
 */
export function normaliseLongText(raw: string): string {
  return String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\x00---]/g, "")
    .replace(/[‪-‮⁦-⁩]/g, "")
    .trim();
}

/**
 * THE THREE RINGS (Game Mechanics initiative, decided 2026-07-31).
 *
 * Ring 0 — constitutional — is not in this file at all: conservation, the one
 * capability gate, fiat-in-only and their siblings live in code and are
 * PUBLISHED (shared/constitution.ts) but never tunable. This registry holds
 * the other two rings:
 *
 *   "open"    — Ring 2: community-governable dials. These appear as editable
 *               mechanics on the public Game Mechanics page and are the
 *               domain of the Hypha proposal loop. The platform's min/max
 *               BOUNDS stay Ring 0: governance moves a value within its
 *               bounds, never the bounds.
 *   "founder" — Ring 1: held by the founders — legal posture,
 *               infrastructure, privacy windows, abuse guards. Shown on the
 *               public page (everything is visible) and marked founder-held.
 *               Anyone may PROPOSE a change to one (Rye, 2026-09-25); before
 *               the start a founder adopts it, and after it the village votes
 *               (server/lib/founderDials.ts).
 *
 * The ring on a def is the PLATFORM CEILING. A founder can close an "open"
 * variable to their community; nothing can open a "founder" one to it.
 */
export type VariableRing = "open" | "founder";

/**
 * When a governance-passed change takes effect. "instant" is the default;
 * "cycle-close" marks variables whose mid-cycle change corrupts a settlement
 * basis (budgets, pools, multipliers — the sticky-split lesson): a passed
 * proposal for one of these applies at the next cycle close, giving humans
 * the window between passage and effect the governance design calls for.
 */
export type VariableApplyTiming = "instant" | "cycle-close";

export interface VariableDef {
  key: string;
  category: string;
  label: string;
  /** Plain language, shown in Admin. Written for a founder, not a developer. */
  description: string;
  type: VariableType;
  default: string;
  min?: number;
  max?: number;
  /** For `choice`: the allowed values and how to label them. */
  choices?: Array<{ value: string; label: string; hint?: string }>;
  unit?: string;
  /**
   * WHAT A BLANK NUMBER MEANS, for a number dial that may be left blank, in a
   * few words ("no ceiling"). Absent, blank is not an answer of its own and
   * reads as 0. Present, blank and 0 are different answers, and the dial is
   * read with `optionalNumberVar` (server/lib/variables.ts), which returns
   * null for blank. Redemption's money ceilings are why (Rye, 2026-11-05):
   * caps fail closed, so 0 must mean zero, and "no ceiling" needs its own
   * spelling.
   */
  blank?: string;
  /** Ring override. Absent = derived by ringOf() from category/key rules. */
  ring?: VariableRing;
  /** Apply-timing override. Absent = derived by applyTimingOf(). */
  applyTiming?: VariableApplyTiming;
  /**
   * THIS DIAL'S DEFAULT DEPENDS ON WHERE THE VILLAGE IS, so the platform's
   * value is a starting guess and never an answer.
   *
   * `calendar.hemisphere` is the case that named the field. It ships "north",
   * which is right for a village in Costa Rica and silently upside down for
   * one south of the equator: the solstices swap over and the moon is lit on
   * the other side. Nothing in the product could tell the two apart, because a
   * village that never looked and a village that looked and agreed both leave
   * the same trace, which is none.
   *
   * TWO THINGS FOLLOW, and they are the whole field.
   *
   *   1. `setVariable` KEEPS THE ROW for a flagged dial even when the value
   *      equals the default, so the row itself is the fossil of a choice —
   *      the same rule `decidedModuleIds` already reads a module_settings row
   *      by. `storedOverride(key) !== undefined` is then "somebody here
   *      answered this", which is a question no value comparison can answer.
   *   2. The module that owns it may not say `setup: "none"`. A fork is owed
   *      the question, and shared/moduleCatalog.test.ts holds that pairing.
   *
   * The cost is small and named: a flagged dial stops inheriting a later
   * platform default once it is answered. That is correct here rather than
   * regrettable, because the answer is a fact about the village, not an
   * opinion the platform is entitled to revise.
   */
  placeDependent?: true;
  /**
   * HOW CRITICAL THIS DIAL IS, and therefore how much of the village has to
   * show up and agree before it moves (the founder's ruling of 2026-09-02,
   * Q11: nothing is un-votable, and the more critical it is the higher the
   * bar). Absent = `routine`, which asks for nothing beyond the village's own
   * unity and quorum, so a dial that says nothing behaves exactly as every
   * dial behaved before this field existed.
   *
   * The tiers and their floors live in `shared/governanceEngine.ts`, because
   * they are governance arithmetic and this registry is one of two readers.
   */
  criticality?: Criticality;
  /**
   * WHAT THE VALUE NAMES, when it is more than its type says. "roleIds": one role id from the org chart, or several
   * separated by commas, so every card and page shows the roles' names in place of the ids (shared/roleIdsValue.ts; the
   * lead, 8 Dec 2026). Marked here, never guessed from the description.
   */
  valueKind?: "roleIds";
  /**
   * THIS DIAL'S VALUE CAN CARRY A CREDENTIAL, so the anonymous mechanics feed
   * (`GET /api/game/mechanics`) lists the dial and withholds the value.
   *
   * `tokens.base_rpc_url` named the field. A provider's dedicated endpoint
   * puts its key in the path (`https://base-mainnet.g.alchemy.com/v2/<key>`),
   * and on 2026-10-05 Amora's feed was publishing exactly that to anyone who
   * asked. The dial stays listed and proposable (Rye, 2026-09-25: villagers
   * see every dial and may propose a change to any of them); only the value is
   * held back. Admin still reads it behind auth, because Admin has to edit it.
   *
   * `withheldFromPublic` below also withholds any value SHAPED like a
   * credential on a dial nobody flagged, so the next dial to grow a key is
   * covered before somebody remembers to mark it.
   */
  withheld?: true;
  /**
   * MEMBERS ONLY ON THE PUBLIC SURFACES. The whole dial, label and value, is
   * left out of what a signed-out visitor reads: the anonymous mechanics feed
   * (`GET /api/game/mechanics`), its change history
   * (`GET /api/game/mechanics/history`) and the public pulse
   * (`publicSettingLabel`, server/lib/pulseWords.ts). Every signed-in member
   * still sees it in full and may propose a change to it (constitution I.3),
   * and Admin is untouched. For a dial whose plain description is accurate for
   * the village and reads, to a stranger, as a claim the village has not
   * worded for the public yet. `membersOnlyOnPublic` is the one test.
   */
  membersOnly?: true;
  /**
   * THIS DIAL'S VALUE NOW LIVES IN THE SEALED INTEGRATION SECRETS, under the
   * slot named here (server/lib/secrets.ts). The dial stays listed so the
   * village can still see that the setting exists; its value is never stored
   * as a game rule again.
   *
   * `tokens.base_rpc_url` is the case. A dedicated endpoint carries its key in
   * the address, and as a plain variable it sat in every database dump, in the
   * admin listing and in the amendment ledger. So `validateVariable` refuses
   * any value but the default on every write path (an admin, a passed
   * proposal, a change set), the admin listing reports the default instead of
   * what is stored, and the boot pass in secrets.ts seals any value an older
   * release left behind and then clears the row.
   */
  movedToSecret?: string;
}

/** The one refusal a dial whose value moved into the sealed store answers with. */
export const MOVED_TO_SECRET_SENTENCE =
  "This setting is kept under Admin, Integrations now, where it is sealed, because the address can carry a provider key. Save it there.";

/**
 * Does this value look like it carries a credential? A provider key in the
 * path after `/v2/` or `/v3/` (Alchemy, Infura), a key or token in the query
 * string, or a password in the address itself. Deliberately broad, because it
 * only ever decides whether a public feed shows a value, and a false positive
 * costs a member one hidden URL while a false negative publishes a key.
 */
export function looksLikeCredential(value: unknown): boolean {
  if (typeof value !== "string" || value === "") return false;
  return (
    /\/v[23]\/[A-Za-z0-9_-]{16,}/.test(value) ||
    /[?&#](?:api[-_]?key|apikey|key|token|access[-_]?token|secret|auth)=/i.test(value) ||
    passwordInAddress(value)
  );
}

/**
 * `scheme://user:password@host`: a colon between the `//` and an `@`, with no
 * slash, question mark, hash or space before that `@`.
 *
 * Read once from the left. Same answer as the single pattern it took over
 * from, for every string (shared/gameVariables.withheld.test.ts holds the two
 * side by side).
 */
function passwordInAddress(value: string): boolean {
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.exec(value);
  if (!scheme) return false;
  let colon = false;
  for (let i = scheme[0].length; i < value.length; i += 1) {
    const c = value[i];
    if (c === "@") return colon;
    if (c === "/" || c === "?" || c === "#" || /\s/.test(c)) return false;
    if (c === ":") colon = true;
  }
  return false;
}

/**
 * Whether a signed-out visitor may not read this dial at all (`membersOnly`).
 * An unknown key answers false: nothing to hide is known about it here, and
 * every reader already treats an unknown key on its own terms.
 */
export function membersOnlyOnPublic(key: string): boolean {
  return VARIABLES_BY_KEY[key]?.membersOnly === true;
}

/** Whether the public mechanics feed must hold this dial's value back. */
export function withheldFromPublic(v: Pick<VariableDef, "withheld"> & { value: string }): boolean {
  return !!v.withheld || looksLikeCredential(v.value);
}

/**
 * The value fields the anonymous mechanics feed sends for one dial. A withheld
 * dial keeps its place, its label and its default (a platform default is
 * public code), and sends an empty value with `withheld: true` so the page can
 * say the value is set and kept private.
 */
export function publicValueFields(
  v: Pick<VariableDef, "withheld" | "default"> & { value: string; parsed: number | boolean | string },
): { default: string; value: string; parsed: number | boolean | string | null; withheld: boolean } {
  if (!withheldFromPublic(v)) return { default: v.default, value: v.value, parsed: v.parsed, withheld: false };
  return { default: looksLikeCredential(v.default) ? "" : v.default, value: "", parsed: null, withheld: true };
}

/**
 * Voice weighting is decision 5, and the distinction matters: this app is the
 * INFORMAL sense-making step, Hypha is where formal decisions bind. So the app
 * never computes binding vote weight. It only chooses how to DISPLAY and tally
 * informal sensing, and the village picks which feels true to them.
 */
export const VOICE_WEIGHTING_CHOICES = [
  {
    value: "equal",
    label: "One person, one voice",
    hint: "Everyone's sensing counts the same, regardless of what they hold. Simplest and most equal.",
  },
  {
    value: "hypha-mirror",
    label: "Mirror Hypha Voice holdings",
    hint: "Sensing is weighted by each member's Voice token balance, so the informal step previews how a formal Hypha decision would land.",
  },
] as const;

/**
 * WHETHER THE GARDEN IS ADMIN FOR A VILLAGE THAT NEVER SET IT (`platform.admin_garden`, below).
 *
 * One constant in one place, so whether the garden ships on or off is a one-line change. The founder, 28 Nov
 * 2026: "yes new one live with the old as a 'return to old' button for now". ON since 1.4.14, on the lead's yes
 * (29 Nov 2026) once the live village had used the garden on 1.4.12 and 1.4.13 and three live passes found nothing
 * that blocked it. "See the old admin dashboard" stays until the old admin is reviewed for retirement (12 Dec 2026),
 * and a village that wants the old admin sets this dial off.
 */
export const ADMIN_GARDEN_DEFAULT: "true" | "false" = "true";

export const VARIABLES: VariableDef[] = [
  // ── Gratitude: the in-site recognition economy ────────────────────────────
  {
    key: "membership.vouches_required",
    category: "Membership",
    label: "Vouches that admit a member",
    /*
     * STRUCTURAL, which is what main's own `membership.vouch_threshold` carried
     * before this dial replaced it, and the merge that retired that dial left
     * this one routine. It prices a proposal to move the bar: who gets in is
     * not a routine change.
     */
    criticality: "structural",
    description:
      "How many people have to say they know somebody before that person becomes a member. The default matches how a village starts: it launches when a founder brings two more and all three carry the launch, which leaves exactly the vouchers the fourth member needs, so this number is read from the launch bar itself. A vouch cannot be taken back, so this bar is only ever crossed forwards. 0 turns vouching off: no number of vouches admits anybody, and a steward's super vouch is how people are admitted. Raise it and a young village may not be able to admit anybody at all, which is what the steward override exists for.",
    type: "integer",
    unit: "vouches",
    /*
     * DERIVED. A village launches with `minElectorate` founders precisely so
     * that the next arrival has that many vouchers available, so the two
     * numbers are one fact. Typed here it was a copy, and the sentence
     * explaining the coupling was written three times with nothing comparing
     * them. See DEFAULT_VOUCHES_FOR_MEMBERSHIP in server/lib/vouches.ts, which
     * reads the same field.
     */
    default: String(SUBJECT_THRESHOLDS[VILLAGE_LAUNCH].minElectorate),
    /*
     * ZERO IS OFF, and the floor is 0 rather than 1. The contract is not new:
     * main's own `membership.vouch_threshold` documented "0 keeps vouching
     * off" with a minimum of 0 before this dial replaced it. A minimum of 1
     * would not be a default, it would be a mandate: thirteen forks inherit
     * this file, and a village that already admits people by interview or by
     * a circle's consent would have gained a second gate it could not remove,
     * with the steward override as its only way through. An override used for
     * every arrival stops being read as an override. `vouchBar` in
     * server/lib/vouches.ts is the one reading of this number.
     */
    min: 0,
    max: 20,
  },
  {
    key: "membership.invite_only",
    category: "Membership",
    label: "Joining is by invitation",
    /*
     * Rye's ruling, 2026-09-09: "all members are by invitation". ON by default
     * because that is the ruling. A dial because thirteen forks inherit this
     * file, and a village that already welcomes anybody through its door keeps
     * a way to say so. STRUCTURAL for the reason the bar above is: who may make
     * an account here is not a routine change.
     */
    criticality: "structural",
    description:
      "When on, an account can only be made with an invitation link a member sent, by email sign-up or by Google. Anybody else can still look around, and is asked to send a request to join, which lands in the admin queue. When off, anybody can make an account, and an invitation link still counts as the inviter's vouch.",
    type: "boolean",
    default: "true",
  },
  // ── Season places (module `season-places`, shared/seasonPlaces.ts) ────────
  // Read only while the module is on; each is a dial so every member sees it
  // and any member may propose a change (Rye, 2026-09-25 and 2026-11-06).
  {
    key: "season_places.who",
    category: "Season places",
    label: "What takes part each season",
    // Moving it changes who is asked to propose, which is not a routine tune.
    criticality: "structural",
    description:
      "Who proposes to take part in a season: each circle, which a live holder of any role in it proposes for, or each member for themselves. Places, the waitlist and seasons served are all counted in this unit.",
    type: "choice",
    default: "circle",
    choices: [
      { value: "circle", label: "Each circle", hint: "A circle proposes together, and holds one place." },
      { value: "member", label: "Each member", hint: "Every member proposes for themselves." },
    ],
  },
  {
    key: "season_places.free_after",
    category: "Season places",
    label: "Seasons before no proposal is needed",
    criticality: "structural",
    description:
      "After holding a place in this many seasons, a circle takes part in the next one without a proposal. The season it is in now counts. Leave it blank and every season needs a proposal. 0 means nobody ever needs one.",
    type: "integer",
    default: "",
    blank: "every season needs a proposal",
    unit: "seasons",
    min: 0,
    max: 40,
  },
  {
    key: "season_places.cap",
    category: "Season places",
    label: "Places in a season",
    description:
      "How many circles can take part in one season. Over it, a circle that was adopted, or that has served its seasons, waits in order and takes the first place that frees, and its people are told. Lowering it removes nobody: places already held stand. Leave it blank for no cap. 0 means no places.",
    type: "integer",
    default: "",
    blank: "no cap",
    unit: "places",
    min: 0,
    max: 100000,
  },
  {
    key: "season_crew.picker_role",
    category: "Season places",
    label: "The role that picks a circle's team",
    criticality: "structural",
    description:
      "Every season starts fresh: each member applies, and each circle's team for the season is picked from everyone who applied. Name the role whose holder in each circle picks it, as your circles call it. Leave it blank, or leave a circle without a live holder of that role, and every role holder in the circle can pick.",
    type: "text",
    default: "",
  },
  {
    key: "season_crew.needs_place",
    category: "Season places",
    label: "A circle needs a season place to pick a team",
    criticality: "structural",
    description:
      "When on, a circle picks a team for a season only while it holds a place in that season, so the places in a season cap how many circles take part.",
    type: "boolean",
    default: "false",
  },
  {
    key: "roles.prerequisites",
    category: "Governance",
    label: "What a role asks for before anyone applies",
    criticality: "structural",
    description:
      "Roles that ask for something completed before a member may apply: a product they paid for, a quest consented to them, or both. One entry per role, joined by semicolons: role-id = product:product-id, quest:quest-id. A reversed payment does not count. Leave it blank and no role asks for anything.",
    // A paragraph's length because a path of lessons runs to eight items or so,
    // which overflows 255; the grammar is still checked (validateVariable).
    type: "longtext",
    default: "",
  },
  {
    key: "arrival.greeter_role",
    category: "Membership",
    label: "The role that greets a new arrival",
    description:
      "The role whose holders are told the moment somebody joins. Greeting belongs to a role, so the village re-seats it each season and the message follows with nobody editing a setting. Leave it empty and the founders hear it, which is also what happens when the role is named and nobody is sitting in it: a village that has not built its org chart yet, and one whose greeter stepped down last week, both still find out that a person arrived. Paste the role id from the org chart.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    // Budgets spec R34: every budget line that counts names a circle, so a line
    // for the whole village sits on the village's own circle.
    key: "budgets.village_circle_id",
    category: "Village",
    label: "The village's own circle, for budget lines about the whole village",
    description:
      "Every cash budget line belongs to a circle. A line for the whole village, like a sheet row that names no circle, goes on this one. Leave it empty and the budget finds it on the org chart: the active circle set as the link circle, or else the lead circle, or else the one circle with no parent. With none of those, an upload row that names no circle is refused until this is set. Paste the circle id from the org chart.",
    type: "text",
    default: "",
  },
  {
    key: "gratitude.base_budget",
    category: "Gratitude",
    label: "Base sending allowance per cycle",
    description:
      "THE allowance behind every way of giving in this village: written acknowledgments on the Gratitude page, and taps of appreciation on the feed. A member's own figure is this number times their stage multiplier under Progression, so the stock ladder runs from 105 a cycle at Guest to 525 at Sage. Set it to 0 and nobody gives anything at any stage. Raise it and every stage rises with it, and so does the amount any one person may receive, because that ceiling is this figure divided by 'Full sends per cycle'. The default is 105 because it divides evenly by the default of 7 full sends, which is what makes a full send a whole 15 Gratitude at Guest and 75 at Sage. A figure that does not divide evenly still works: the ceiling rounds down and the remainder is given as a smaller gift. Unused allowance does not roll over. Giving mints fresh Gratitude for the person being thanked and takes nothing from the giver's own balance, so this allowance is what bounds it. Works with: 'Full sends per cycle', 'Gratitude each heart sends', 'Hearts one member can tap for another per cycle', and 'Sending-budget multiplier' under Progression.",
    type: "integer",
    default: "105",
    min: 0,
    max: 100000,
    unit: "Gratitude",
  },
  {
    key: "gratitude.pool_per_cycle",
    category: "Gratitude",
    label: "Value pool distributed at each cycle close",
    description:
      "How many tokens the village shares out when a lunar cycle closes. The pool is split among everyone in proportion to the recognition they received that cycle, so you decide how much there is and the community's appreciation decides where it goes. Set it to 0 to turn distribution off and let gratitude stay a signal on its own.",
    type: "integer",
    default: "1000",
    min: 0,
    /*
     * SIZED FOR A COLON VILLAGE. The pool pays a credit, and credits are priced
     * in the village's own currency, so a village counting in colones (about
     * 500 to the dollar) holds about 500 times the numbers a dollar village
     * does. The old 1,000,000 let it reach twice its scaled default.
     *
     * 1,000,000,000 IS THE CEILING THE STORAGE ALLOWS. One member can be
     * credited the whole pool, and `gratitude_distributions.credited` is a
     * signed INT (0010), so the next power of ten would overflow it and fail
     * the close. In minor units it is 1e11 at two decimals, a safe integer.
     * shared/currencyScaleBounds.test.ts holds both limits.
     */
    max: 1000000000,
    unit: "tokens",
  },
  {
    key: "gratitude.pool_token",
    category: "Gratitude",
    label: "Which token the pool pays",
    description:
      "The token the cycle pool pays out, for example your village's credits. The list holds the tokens this village issues itself, and it leaves out the recognition token on purpose: recognition is the signal, this is the value, and keeping them apart is what stops appreciation from becoming a price. Rename your tokens in the token registry and they change here too.",
    // Kept as text in the registry so validation stays permissive: the
    // fail-loud refusal at cycle close is the real guard, and it must keep
    // catching a value set by any other route. Admin decorates this key with
    // the deployment's own tokens (server/index.ts, GET /api/admin/variables),
    // so the ordinary path cannot reach the misconfiguration at all.
    type: "text",
    default: "credits",
  },
  {
    key: "ledger.admin_mint_cycle_cap",
    category: "Ledger",
    label: "Issuance cap per lunar cycle",
    description:
      "The most this village can bring into existence of one token in one lunar cycle. " +
      `${MINT_CAP_SCOPE} ` +
      "COUNTED IN WHOLE TOKENS, so 100 means a hundred of the token and not a hundred of whatever the ledger stores underneath. It is counted NET, so a credit a member spends back into the faucet inside the same cycle stops counting and can be issued again. Two consequences worth knowing before you set it. A busy month of stays or quests can use the cap up before a steward has minted anything by hand, and the refusal a steward then meets says how much of the lunation's issuance came from those doors. And 0 disables every door of the mint faucet for this token, because a cap of zero means zero.",
    type: "integer",
    default: "10000",
    min: 0,
    max: 10000000,
    unit: "tokens",
  },
  {
    key: "ledger.admin_mint_cosign_over",
    category: "Ledger",
    label: "Second steward needed above",
    description:
      "A hand-mint larger than this waits for a SECOND steward to agree before any tokens move. COUNTED IN WHOLE TOKENS, so 100 means a hundred of the token. Set it against what a large grant looks like in your village. Tokens that came home from Hypha with no known owner are held to the same line, when a steward says whose they are. The record keeps who asked, who agreed, when, and the exact amount and token, so nobody can change what was signed for afterwards. 0 turns the second signature off. Minting to your own account is refused at any amount and this dial does not reach that rule.",
    type: "integer",
    default: "100",
    min: 0,
    max: 10000000,
    unit: "tokens",
  },
  {
    // 0419, credits lane 1: a venture holds its own credits (server/lib/orgAccounts.ts). Ships off.
    key: "ledger.org_accounts_open",
    category: "Ledger",
    label: "Members can pay a venture's account",
    description:
      "When on, a member can send credits to the account of a venture the village has opened one for, and the people seated in that venture's role see what it holds and every payment in and out. Admins can open venture accounts and read them while this is off, so you can set one up before you switch the door on. A member who runs a venture cannot pay that venture with their own credits. Credits in a venture's account never expire.",
    type: "boolean",
    default: "false",
  },
  {
    // 0465, credits lane: usage credits expire at a month's end for the person first given them
    // (server/lib/usageCredits.ts). Ships off; whether expiry runs by itself is the lead's question 4.
    key: "ledger.usage_expiry_on",
    category: "Ledger",
    label: "Credits marked to expire do expire at month end",
    description:
      "When on, at the start of each month in the village's timezone, whatever a member still holds of a token marked \"Expires each month\" in Admin, Tokens moves out of their account and is gone. Only what they held when the month ended is taken. A venture's balance never expires, and a member with a departure open is left for the departure to settle. Off, those credits do not expire. Tokens not marked to expire are never touched.",
    type: "boolean",
    default: "false",
  },
  {
    key: "ledger.org_service_routing",
    category: "Ledger",
    label: "A venture keeps the seat fees for its own gatherings",
    description:
      "When on, the seat fee for a gathering you have marked as run by a venture goes to that venture's account once the gathering is held. Off, or for any gathering no venture runs, the fee goes to the village treasury as it always has. A fee paid by somebody who runs that venture still goes to the treasury.",
    type: "boolean",
    default: "false",
  },
  /*
   * A VENTURE REDEEMS ITS CREDITS (0420, the lead's decisions of 23 Nov 2026).
   * Members never cash out; a venture does, and a redemption key holder (the
   * Treasury role) confirms each one after paying it outside the platform.
   * Four dials, the door shipping off until the village's legal review clears
   * it. Read by server/lib/orgRedemptions.ts.
   */
  {
    key: "ledger.org_redemption_open",
    category: "Ledger",
    label: "Ventures can redeem their credits",
    description:
      "When on, the people seated in a venture's role can ask to turn credits the venture holds into money. The credits are held at once, the Treasury pays the venture outside the platform and then confirms with the payment's reference, and only then are the credits destroyed. Nobody who runs the venture can confirm its redemption. Leave this off until your legal review says the village may pay out. Turning it off stops new requests; anything already waiting can still be confirmed, refused or cancelled.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },
  /*
   * THE CROWDPOOL'S CASH TOKENS (crowdpool program R5, R24; plan.md section 6). Cash a co-founder
   * brings is recorded on the day it arrives, and the tokens it earns are counted from that day and
   * held as owed until the village's legal review rules on them. Turning this on issues the held
   * tokens, each dated to its receipt. Read by the crowdpool's delivery path (`routeFor`'s
   * `cashTokensOn`, shared/crowdpool/tokens.ts). The village's highest vote decides it.
   */
  {
    key: "crowdpool.cash_tokens_on",
    category: "Ledger",
    label: "Cash brought to the crowdpool earns its tokens",
    description:
      "Off, cash a co-founder brings is recorded on the day it arrives, and the tokens it earns are counted from that day and held as owed. On, every held amount is issued, each dated to the day its cash arrived, and new cash earns as it arrives. Leave this off until your legal review says cash may earn the village's tokens. Roles and other help earn on delivery either way.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },
  /**
   * K20 (d), K21: the village's raise of the crowdpool's per-part cap, in whole units of the campaign's currency.
   * The contract's own cap is ten times the largest live place minimum (`partValueCapMinor`), and a figure below it
   * changes nothing. A village-tier rule (`crowdpool.part_value_cap`), so the village governs it (ring open) and no
   * steward route writes it. Blank keeps the formula; the campaign store reads it into `partValueCapWhole`.
   */
  {
    key: "crowdpool.part_value_cap_whole",
    category: "Ledger",
    label: "Raise the most one crowdpool part may be worth",
    description:
      "No single part of a co-founder's offer may be worth more than ten times the campaign's largest place minimum, in the campaign's own currency. Set a higher figure here, in whole units, to let an unusual offer through. A figure at or below that ceiling changes nothing, so the ceiling can be raised and never lowered. Leave it blank to keep ten times the largest place minimum. Stewards cannot change it.",
    type: "integer",
    default: "",
    min: 0,
    max: 1000000000000,
    blank: "ten times the largest place minimum",
    ring: "open",
  },
  {
    key: "ledger.org_redemption_moon_cap",
    category: "Ledger",
    label: "Most credits ventures may redeem per cycle",
    description:
      "Counted across every venture together, in whole credits, for each cycle: requests still waiting and confirmed ones count, refused and cancelled ones give their credits back and count for nothing. The count starts again at the new cycle. 0 means zero: no venture redeems anything. Start low while the village tries this out, and let whoever holds the village's legal and financial structure set the real number.",
    type: "decimal",
    default: "100",
    min: 0,
    max: 1000000000,
    ring: "founder",
    unit: "credits per cycle",
  },
  {
    key: "ledger.org_redemption_rate",
    category: "Ledger",
    label: "What one credit is worth when a venture redeems",
    description:
      "In the first currency of the list below. A venture paid in another listed currency is converted at that day's rate, and the rate used is written on the redemption. 0 means there is no rate, and no venture can redeem. Works with: 'Currencies a venture may be paid in'.",
    type: "decimal",
    default: "1",
    min: 0,
    max: 1000000000,
    ring: "founder",
    unit: "per credit",
  },
  {
    key: "ledger.org_redemption_currencies",
    category: "Ledger",
    label: "Currencies a venture may be paid in",
    description:
      "Three-letter codes separated by commas. The venture chooses one when it asks. The first one is the currency the rate above is written in.",
    type: "text",
    default: "USD",
    ring: "founder",
  },
  {
    /*
     * THE UNSPENT-CAP BONUS, AND IT BELONGS TO THE CAP MODE ALONE.
     *
     * Rye, ruling on what a circle gets for finishing under its envelope:
     * "if that was the intention then we can just use the other route where
     * the circle mints below the capacity they're meant to then N% of what
     * they didn't mint can still come to them as a bonus". This is N.
     *
     * It is here and not in `circle_budgets` because it is a rule of the game
     * and not a property of one circle: every circle in a village is answered
     * by the same number, the way every hand-mint meets the same cap two dials
     * above. A per-circle share would let a village pay one circle more for
     * the same restraint, which is a negotiation and not a rule.
     *
     * WHY THE DEFAULT IS 10 AND NOT 0, AND NOT 100.
     *
     * 0 would ship the mechanism switched off, and a village that holds the
     * completion vote would then be told its circle earned a bonus of nothing.
     * The vote is the gate: no bonus is ever paid without the village
     * answering that the work was completed, so a non-zero default issues
     * nothing on its own and cannot surprise anybody.
     *
     * 100 would hand back the whole cap, which turns a cap into a treasury and
     * erases the one difference the two modes exist to express. Every value in
     * between shares one property that 10 sits comfortably inside: returning
     * unspent room is worth an order of magnitude less than spending it on the
     * work, so a circle that needs the money still spends it. A circle that
     * leaves 1000 unminted receives 100, which is felt on a real budget and
     * never competes with doing the work.
     *
     * A BONUS MINTS, so it leaves `sys:mint` and meets the village-wide
     * issuance cap in the cycle it is paid, exactly as a treasury funding
     * does. This dial cannot buy room that cap does not have.
     */
    key: "resources.circle_cap_bonus_pct",
    category: "Ledger",
    label: "Bonus for a circle that finished under its cap",
    description:
      "The share of a circle's UNMINTED capacity that comes back to the circle as a bonus, once the village has voted that the circle completed its work. It applies only to circles running on a spending cap, because a cap's unused room disappears when the period turns and there is nothing to reward in a treasury, which the circle simply keeps. COUNTED AS A PERCENTAGE of what the circle did not issue, so 10 against 1000 of unused room pays 100. A bonus is newly minted, so it meets this village's issuance cap for the cycle it is paid in and can be refused there. 0 means no bonus is ever paid, and the completion vote still stands on its own as the village's answer about the work.",
    type: "percentage",
    default: "10",
    min: 0,
    max: 100,
    unit: "%",
    /*
     * CYCLE-CLOSE, because the share is a promise a circle spent a whole
     * period against. Moving it mid-period would change what restraint was
     * worth after the restraint had already been shown. Declared on
     * the def rather than added to CYCLE_APPLY_KEYS, so this lane touches no
     * line another lane is holding.
     */
    applyTiming: "cycle-close",
  },
  // ── Redemption: turning tokens into something real ───────────────────────
  //
  // A member asks for their tokens to become cash, a service, a share, a
  // bicycle. The village settles that off the platform. When a steward
  // confirms that the member has been paid, the tokens are destroyed here.
  // The five dials below are everything a village decides about that.
  // `redemption.confirmed_by` STOOD HERE UNTIL 2026-09-15, and it is retired
  // rather than renamed. Rye's ruling is that a steward confirms, and that a
  // village with no steward votes, so who decides is DERIVED from whether
  // anybody actually holds `redemption.confirm` (`confirmModeFor` in
  // server/lib/redemption.ts). A dial beside that derivation could only
  // disagree with it: a village that set "steward" while holding the key to
  // nobody was promised a fall-back to its admins, which is the behaviour the
  // ruling overturns.
  //
  // A village that stored a value keeps the ROW in `game_variables`, harmlessly:
  // `allVariables` walks the registry and never the table, `variable()` is only
  // reached through a key some code asks for, and nothing asks for this one any
  // more. `redemptionOrphanDial.test.ts` boots with such a row present.
  {
    key: "redemption.holds_on_propose",
    category: "Ledger",
    label: "Hold the tokens while a redemption is open",
    description:
      "When this is on, asking to redeem moves the tokens into a holding account straight away. They stay the member's, they stop being spendable, and they come back in full if the redemption is refused, withdrawn, or left to expire. Turning it off leaves them spendable until the moment a steward confirms, which means a member can be paid off the platform on Tuesday, spend the same tokens on Wednesday, and leave the confirmation with nothing to destroy on Thursday. The village has then paid for tokens it never received, and no part of this software notices. Founder held for that reason.",
    type: "boolean",
    default: "true",
    ring: "founder",
  },
  {
    key: "redemption.tokens",
    category: "Ledger",
    label: "Which tokens may be redeemed",
    description:
      "Leave this empty and every token this village issues as a spendable credit may be redeemed. Type a comma-separated list of token slugs to narrow it to exactly those. This dial can only ever NARROW. Tokens governed on Base, recognition, voice and standing examples are refused whatever is typed here, so nothing set on this dial can make this platform the source of truth for a cap table, and nothing set here turns governance weight into money. Of the credits a module issues against its own service, a stay credit may be redeemed and a library credit may not: a library credit is a deposit against a shelf and it comes back when the item does.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "redemption.per_member_per_cycle",
    category: "Ledger",
    label: "Redemptions one member may open per cycle",
    description:
      "How many redemptions one member may open in one lunar cycle, counting the ones still waiting on a steward. This is deliberately its own number and not the rule-change proposal cap: asking for value back is a different act from asking to change how the village works, and spending one budget on the other would mean a member who redeems twice has three rule changes left for the moon. 0 closes redemption to everybody.",
    type: "integer",
    default: "2",
    min: 0,
    max: 100,
  },
  {
    key: "redemption.expires_after_days",
    category: "Ledger",
    label: "A redemption expires after",
    description:
      "How long a redemption waits for an answer before it expires on its own and the held tokens go back to the member in full. It is here so a request nobody answers ends by itself instead of holding somebody's balance for as long as the village stays busy. Set it to 0 and a redemption waits forever, which is a real choice for a village that would sooner answer late than expire something.",
    type: "integer",
    default: "30",
    min: 0,
    max: 3650,
    unit: "days",
  },
  // ── What a redemption is worth, and what the village will pay (ruling 23) ──
  //
  // Everything below turns an amount of tokens into an amount of money the
  // village settles off the platform. Nothing here moves value: the tokens are
  // destroyed in full at confirmation whatever these say, and the fee is taken
  // out of the payment the village makes, which happens somewhere this software
  // cannot see. What these dials buy is that the member and the steward read the
  // same number before either of them agrees to anything.
  //
  // Every one of them is SNAPSHOTTED onto the request when a member asks, the
  // same law `held_account` already follows, so moving a dial never changes what
  // an open request is worth.
  {
    key: "redemption.currencies",
    category: "Ledger",
    label: "Currencies a member may redeem into",
    description:
      "Leave this empty and redemptions are counted in the currency this project counts in, which you set on the road to launch, at Set the money. Type a comma-separated list of three-letter codes to offer more than one, and a member chooses which one when they ask. A currency this village cannot convert into still works: what it cannot do is follow the exchange's posted price, and the request then carries what the member asked for and no arithmetic.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "redemption.rate_source",
    category: "Ledger",
    label: "Where the rate comes from",
    description:
      "Following the exchange means a token is worth what this village currently sells it for, so the two prices can never drift apart while nobody is looking. Setting a rate here is for a village that pays back at a different number from the one it sells at, and it is shown with a warning whenever it pays more than the exchange sells for, because a member could then buy on the exchange and redeem at a profit until the treasury is empty. The warning never blocks anything.",
    type: "choice",
    default: "exchange",
    ring: "founder",
    choices: [
      {
        value: "exchange",
        label: "Follow the exchange's posted price",
        hint: "The token is worth what this village sells it for right now. A token with no posted price has no rate, and a request for one carries words instead of a number.",
      },
      {
        value: "set",
        label: "Set a rate here",
        hint: "The village pays back at its own number, whatever it sells at. Set it below.",
      },
    ],
  },
  {
    key: "redemption.rate_per_token",
    category: "Ledger",
    label: "Rate set here, per whole token",
    description:
      "What one whole token is worth in the first of this village's redemption currencies, read only while the rate above is set here instead of followed. A rate of 0 means there is no rate, so a request carries what the member asked for and no arithmetic, which is the honest state for a village that redeems into services or a share and prices neither. Works with: 'Where the rate comes from' and 'Currencies a member may redeem into'.",
    type: "decimal",
    default: "0",
    min: 0,
    max: 1000000000,
    ring: "founder",
    unit: "per whole token",
  },
  {
    key: "redemption.fee_pct",
    category: "Ledger",
    label: "Fee taken from the payment",
    description:
      "A share of what a redemption is worth, kept by the village and taken out of the payment it makes off the platform. The tokens are still destroyed in full: a fee is never a smaller burn, and nothing about it is posted to the ledger, because the money it comes out of never entered this software. The member is shown what they asked for, the fee, and what is left, before they ask.",
    type: "percentage",
    default: "0",
    min: 0,
    max: 100,
    ring: "founder",
  },
  {
    key: "redemption.fee_fixed",
    category: "Ledger",
    label: "Fixed fee taken from the payment",
    description:
      "A flat amount in the redemption's own currency, kept by the village on top of the share above, for the cost of making a payment at all: a transfer fee, a trip to the bank. Taken out of the payment the same way, and the tokens are still destroyed in full. Works with: 'Fee taken from the payment'.",
    type: "decimal",
    default: "0",
    min: 0,
    max: 1000000000,
    ring: "founder",
  },
  {
    key: "redemption.min_amount",
    category: "Ledger",
    label: "Smallest redemption, in money",
    description:
      "The least a member may ask to redeem at once, counted in the redemption's own currency, so a village is not settling payments worth less than the transfer costs. 0 means there is no floor. A token with no rate cannot be measured against this, so while this is above 0 a request for an unpriced token is refused instead of passing unmeasured.",
    type: "decimal",
    default: "0",
    min: 0,
    max: 1000000000,
  },
  {
    key: "redemption.max_per_request",
    category: "Ledger",
    label: "Most in one redemption, in money",
    description:
      "The most a member may ask for at once, counted in the redemption's own currency. Leave it blank for no ceiling. 0 means zero: no redemption may be worth anything. Same rule as the floor: while this holds a number, 0 included, a token with no rate is refused instead of passing unmeasured.",
    type: "decimal",
    default: "",
    blank: "no ceiling",
    min: 0,
    max: 1000000000,
  },
  {
    key: "redemption.max_per_member_per_cycle",
    category: "Ledger",
    label: "Most one member may redeem per cycle, in money",
    description:
      "Counted across every request one member opens in a lunar cycle, the ones still waiting included, in the redemption's own currency. This is the money twin of 'Redemptions one member may open per cycle', which counts requests and not value: a village that cares how much it pays wants this one, and a village that cares how often it is asked wants that one. Leave it blank for no ceiling. 0 means zero: no member may redeem anything.",
    type: "decimal",
    default: "",
    blank: "no ceiling",
    min: 0,
    max: 1000000000,
  },
  {
    key: "redemption.process_text",
    category: "Ledger",
    label: "How redemption works here",
    description:
      "The village's own words for what happens after a member asks: who to speak to, what they will be asked for, how the money actually reaches them. A member reads this before they ask and on every request they have open, and whoever confirms reads it beside the request, so both sides are working from the same instructions. It is shown as plain text with the line breaks you type, and web addresses become links. It is never read as HTML, so nothing typed here can style or script a member's page. Leave it empty and no such card is shown.",
    type: "longtext",
    default: "",
    ring: "founder",
  },
  {
    key: "redemption.max_village_per_cycle",
    category: "Ledger",
    label: "Most the village will redeem per cycle, in money",
    description:
      "Counted across every member's requests in a lunar cycle, the ones still waiting included. This is the village's own ability to pay, said as a number, and it is the one cap that two members asking at the same moment could otherwise walk through together. Leave it blank for no ceiling. 0 means zero: the village redeems nothing.",
    type: "decimal",
    default: "",
    blank: "no ceiling",
    min: 0,
    max: 1000000000,
  },
  // ── The valuation engine's no-sign band ──────────────────────────────────
  //
  // Inside the band one setter's word sets a role's pay or a quest's price;
  // outside it, a reason and a second signer, or the village. The band used to
  // be one symmetric dial on the valuation model (`engine.bandPct`, plus or
  // minus 10). These two let a village set each side on its own, such as a
  // band from 20% under the suggestion up to the suggestion itself. Blank
  // follows the valuation model, which is plus or minus 10 unless a saved
  // version says otherwise, so a village that sets nothing sees no change.
  // The server lays them over the model it prices with (`currentModel`,
  // server/lib/valuationStore.ts), so every surface reads one band.
  {
    key: "valuation.band_below_pct",
    category: "Ledger",
    label: "How far under the suggestion one person may set pay",
    description:
      "The valuation engine suggests a figure for a role's pay or a quest's price. A figure from this far under the suggestion up to the top of the band is set by one person's word. A figure lower than that needs a written reason and a second signer, or the village decides. A whole percent of the suggestion: 20 means the band starts at 80% of it, and 0 means nothing under the suggestion is inside. Leave it blank to follow the valuation model, which is 10% unless the village saved its own.",
    type: "integer",
    default: "",
    blank: "follows the valuation model",
    unit: "%",
    min: 0,
    max: 100,
  },
  {
    key: "valuation.band_above_pct",
    category: "Ledger",
    label: "How far over the suggestion one person may set pay",
    description:
      "The other side of the same band. A figure from the bottom of the band up to this far over the suggestion is set by one person's word. A figure higher than that needs a written reason and a second signer, or the village decides. A whole percent of the suggestion: 0 means the suggestion itself is the top of the band, and 10 means up to 110% of it. Leave it blank to follow the valuation model, which is 10% unless the village saved its own.",
    type: "integer",
    default: "",
    blank: "follows the valuation model",
    unit: "%",
    min: 0,
    max: 100,
  },
  // ── R73, 2026-08-29: one allowance, one per-recipient rule ────────────────
  //
  // Three dials used to live here and just above. The economy engine carried
  // its own flat `economy.giving_allowance_per_moon` (30) beside the
  // acknowledgement flow's stage-scaled `gratitude.base_budget` (100), and
  // each channel carried its own per-recipient cap:
  // `economy.hearts_per_recipient_per_moon` counted GRATITUDE (10) and
  // `gratitude.max_per_recipient_per_cycle` counted SENDS (1).
  //
  // The sends cap is the one that had to go, and the reason is not tidiness.
  // A cap on the COUNT never bounds the SIZE, so a member at the top of the
  // ladder could hand one person 500 Gratitude in a single send and break no
  // rule. Gratitude is `governance.weight_token` by default, so that was a
  // limit on how much voice one member can concentrate in another, and it did
  // not exist. `gratitude.max_share_per_recipient` replaced both caps with a
  // share of the giver's own allowance, which means the same thing at 100 and
  // at 500: doubling the base budget cannot silently double how much of one
  // person's standing may come from one relationship.
  //
  // That share is itself retired now, by 0179, and `gratitude.full_sends_per_cycle`
  // holds the same ceiling in the unit a founder actually reasons in. A share of
  // 1/N and a count of N are the same constraint written two ways, which is why
  // 0179 TRANSLATES a village's setting instead of dropping it the way 0110 had
  // to: 25% becomes 4, and nothing a village voted for is lost. The comment on
  // `shareCapFor` made the point before the dial caught up with it, that a cap of
  // 1/N is the sentence "at least N people" written as one number.
  //
  // The retired keys are dropped from the registry by 0110. An override row
  // for a key the registry no longer holds is never read (`variable()` throws
  // on an unknown key and `allVariables()` iterates the registry), so a
  // leftover row would be invisible instead of wrong. It is still deleted, so
  // a founder reading the table sees what the game reads.
  // ── The voice claim ───────────────────────────────────────────────────────
  {
    key: "economy.voice_claim_threshold",
    category: "The Mint",
    label: "Voice needed before a member can claim",
    description:
      "How much voice someone gathers before their chip turns claimable. What this really sets is how much attention your governance spends: every claim becomes a real proposal in your Hypha space, so a low number fills that space with small ones and a high number leaves people waiting a year for a loop that never visibly closes. At the seeded rates, 100 is ten confirmed quests, or two seasons holding a role, or a mix of both. A good way to pick it: decide how many claim proposals your circle can genuinely consider in one Claims Week, then set this so about that many members qualify.",
    type: "integer",
    default: "100",
    min: 1,
    /*
     * SIZED FOR A COLON VILLAGE (Rye, 2026-10-31: Voice is paid at one per
     * unit of the village's currency). A village counting in colones gathers
     * about 500 times the Voice a dollar village does, and the old 100,000 let
     * it reach twice its scaled default. 100,000,000 is 1e10 minor units at
     * two decimals, a safe integer, and fits `voice_claims.amount`
     * (decimal(18,4)). shared/currencyScaleBounds.test.ts holds both.
     */
    max: 100000000,
    unit: "voice",
  },
  {
    // The equity twin of the dial above (0266). A claim on equity rides the
    // same Claims Week, the same Hypha space and the same bridge gate as a
    // claim on voice; only how much a member gathers first is its own.
    key: "economy.equity_claim_threshold",
    category: "The Mint",
    label: "Earned equity needed before a member can claim",
    description:
      "How much earned equity someone gathers before they can carry it across to Hypha. Each claim becomes one proposal in your Hypha space and takes the member's whole balance, and claims open only in Claims Week, so each member raises at most one equity proposal a window. The default of 1 means any equity a member has earned can be claimed. Raise it if your circle would sooner consider fewer, larger claims. Nothing pays earned equity until your village turns on a rule that pays it.",
    type: "integer",
    default: "1",
    min: 1,
    // Sized for a colon village for the reason on the voice threshold above:
    // Earned Equity matches the base pay 1:1, in the village's own currency.
    max: 100000000,
    unit: "equity",
  },
  {
    // R36 (Rye, 2026-12-12): "build a switch to set at what % voice is issued
    // for cash". A percent of the village model's `voicePerUnit`, the same
    // scale work Voice reads, so the two never drift. 10 is constitution
    // II.18's "investment and dues 1/10" (`CASH_VOICE_PCT_DEFAULT`,
    // shared/voiceFromMoney.ts). Read by server/lib/moneyIn.ts when a cash
    // record's units issue.
    key: "voice.cash_pct",
    category: "The Mint",
    label: "Voice for cash, as a share of the work rate",
    description:
      "How much Voice one unit of cash earns, as a percent of what one unit of paid work earns. It applies to cash from the investor path and to a co-founder's crowdpool cash alike; goods and other help earn no Voice from it. The Voice issues when the cash's own units issue, and waits with them while the village's legal switch for cash holds them. Only a member who has signed the membership agreement earns Voice, so a member who has not signed keeps it waiting until they do. At the default of 10, cash earns a tenth of what the same value of work earns. Set it to 0 and cash earns no Voice.",
    type: "percentage",
    default: "10",
    min: 0,
    max: 100,
    unit: "% of the work rate",
  },
  {
    key: "economy.claims_week_days",
    category: "The Mint",
    label: "How many days Claims Week stays open",
    description:
      "Claims open for one window each season, so a whole season of contribution formalises in one governance pass instead of a drip of separate proposals. Outside the window a member's chip reads how much they have gathered and when it next opens. Worth lining the window up so it CLOSES just before your governance actually meets: if it shuts six weeks before anyone votes, claims simply sit and wait.",
    type: "integer",
    default: "7",
    min: 1,
    max: 90,
    unit: "days",
  },
  {
    key: "economy.claims_week_starts",
    category: "The Mint",
    label: "When each Claims Week begins",
    description:
      "Four dates a year, one per season, as MM-DD separated by commas. The default follows the solstices and equinoxes, which is the sun's rhythm and a different clock from the cycle the settlement keeps: a season turn and a cycle boundary fall on different days, and the window opens at midnight in the village timezone. Leave it blank to keep claims open all year, which suits a village that would rather not batch.",
    type: "text",
    default: "03-21,06-21,09-23,12-21",
  },
  {
    key: "economy.hypha_space",
    category: "The Mint",
    // FOUNDER ring, explicitly. This names where value is sent, so it is legal
    // and infrastructural posture rather than a community-tunable rule. A
    // governance proposal that could redirect claims would be a way to move the
    // village's voice somewhere the village did not choose.
    ring: "founder",
    label: "Your Hypha space",
    description:
      "The DHO slug that voice claims are raised into, from app.hypha.earth. Until this is set, voice gathers correctly and cannot be claimed, and members are told exactly that. Nobody is shown a button that would fail. Set it ONLY to a space your village controls: a claim is a proposal to move real value, and an intent aimed somewhere else is value leaving through a door you did not open.",
    type: "text",
    default: "",
  },
  // ── Waning (R3, R15, 2026-09-03) ──────────────────────────────────────────
  //
  // "The Mint" and not a new Economy category, because there is no Economy
  // category: every `economy.*` key above sits here and the Mint panel reads
  // them together. A fifth one somewhere else would split one panel across two
  // headings.
  //
  // Ring is derived, and derives to `open`: "The Mint" is not a founder
  // category and neither key is in FOUNDER_KEYS. That is the ruling, which is
  // that any village may set any percent.
  //
  // `applyTiming` sits on the def rather than in CYCLE_APPLY_KEYS because that
  // set is edited by two sessions at once and a def-level override cannot be
  // lost in a merge. It needs the timing because a mid-cycle change moves a
  // rule under somebody who has already held a balance through most of the
  // moon, and this rule takes.
  {
    key: "economy.voice_decay_pct",
    category: "The Mint",
    label: "How much Voice wanes each cycle",
    description:
      "How much of each member's Voice wanes at the close of each cycle. Voice that wanes is posted to the village's waning account, so nothing is destroyed and the books still balance. Nobody takes it: it simply does not keep, the way standing does not keep if you stop showing up. Set it to 0 and Voice never wanes. At the default of 1 percent, somebody holding 5 Voice loses 0.05 in a moon and earns it back many times over by holding a role or finishing one quest. An amount too small to reach your token's smallest unit wanes nothing at all, and the settlement counts how many members that was true of. Members who are in the middle of leaving are left alone until their exit is settled. Works with: 'Which Voice wanes' below, and the role and quest payouts under The Mint, because what wanes and what is earned settle against each other over time.",
    type: "percentage",
    default: "1",
    min: 0,
    max: 100,
    // Short, because Game
    // Mechanics renders a value as `${raw} ${unit}` in a chip and three of
    // those share one line.
    unit: "% a cycle",
    applyTiming: "cycle-close",
  },
  {
    key: "economy.voice_decay_basis",
    category: "The Mint",
    label: "Which Voice wanes",
    description:
      "Which of a member's Voice the waning rate is measured against. One answer is offered today and it is the only honest one: all of it. A member's balance already IS the Voice they have never spent, because the two ways Voice leaves a member here are a claim toward Hypha and the settlement of an exit, and each of those takes it out of the balance the moment it happens. So there is no second pot of unspent Voice for the books to point at, and an option promising one would measure the same number twice and call it a choice. The dial is here so that a village which later gains another way to spend Voice can be given a real second setting without renaming the one it already holds.",
    type: "choice",
    default: "all",
    choices: [
      {
        value: "all",
        label: "All of a member's Voice",
        hint: "The whole balance wanes at the rate above. This is the ruling as it stands: waning is uniform, over Voice that was bought and Voice that was earned alike.",
      },
    ],
    applyTiming: "cycle-close",
  },
  {
    key: "gratitude.full_sends_per_cycle",
    category: "Gratitude",
    label: "Full sends per cycle",
    description:
      "How many people it takes to give a whole allowance away, and so how many full-strength gifts a member has each cycle. At the default of 7 the most any one person can receive is a seventh of the giver's allowance, across as many sends as they like, so thanking seven people spends everything. Set it to 1 and one person can receive somebody's whole allowance. Set it to 100 and it takes a hundred people to spend one. Sending to more people than this is allowed and always was: the ceiling bounds the AMOUNT one person may receive and never the number of sends, so a wider circle simply means smaller gifts. It counts written acknowledgments and feed hearts TOGETHER, so neither channel can carry what the other refuses. The ceiling is the base sending allowance times the giver's stage multiplier, divided by this number, so at the stock ladder 7 means 15 Gratitude to one person at Guest and 75 at Sage. It never falls below 1 Gratitude, so a small allowance and a large count cannot combine into a village where nobody can give anything at all. This is also the dial that bounds concentrated VOICE while Gratitude is the weight token under Governance: it decides how much of one member's standing may come from a single relationship. Works with: 'Base sending allowance per cycle', 'Gratitude each heart sends', 'Hearts one member can tap for another per cycle', and 'Sending-budget multiplier' under Progression.",
    type: "integer",
    default: "7",
    min: 1,
    max: 1000,
    // Short on purpose. Game Mechanics renders a value as `${raw} ${unit}` in
    // a chip, and three of those sit on one line ("7 full sends", "village-tuned
    // · default 7 full sends", and a staged arrow), so a longer unit wraps the
    // row. The full sentence is in the description.
    unit: "full sends",
  },
  {
    key: "gratitude.require_message",
    category: "Gratitude",
    label: "Require a message with every acknowledgment",
    description:
      "When on, Gratitude cannot be sent silently. The message is what makes recognition mean something to the person receiving it.",
    type: "boolean",
    default: "true",
  },
  {
    key: "gratitude.nudge_days_before_close",
    category: "Gratitude",
    label: "Days before close to nudge unsent gratitude",
    description:
      "How many days before a cycle closes each member who still has gratitude to send gets one warm note saying how much is left and when the cycle closes, with the people they worked with this cycle one tap away on the send panel. Once per member per cycle, never more. The note sends nothing itself: every gift still goes through the send panel. A member can turn it off in their notification settings. Set it to 0 to switch the nudge off for the whole village.",
    type: "integer",
    default: "3",
    min: 0,
    max: 14,
    unit: "days",
  },
  /*
   * THE RHYTHM DIAL, AND WHY IT IS BACK.
   *
   * `gratitude.cycle_mode` used to sit here offering "lunar" or "month". It
   * was live in the admin panel and reported to every client, and one branch
   * inside `currentCycleId()` was the only code that ever read it, so a
   * founder could switch the village's whole gratitude rhythm to calendar
   * months and nothing changed anywhere.
   *
   * Rye retired it rather than wiring it, 2026-08-29: "let's just stick with
   * lunar months all around, it's good to be on our own rhythm." Migration
   * `0108` cleared the rows.
   *
   * He reopened it on 2026-09-02: "Yes the cycle structure can be changed."
   * So `cycle.mode` below is the dial, and it is a different object from the
   * one that was retired. The old one was a value with no reader. This one is
   * read through `shared/cycleClock.ts`, which every consumer of village time
   * now calls, and `assertCycleSettingsRead` refuses to boot a build where a
   * rhythm setting is shown and nothing reads it. The defect `0108` retired
   * the old dial for cannot come back silently.
   */
  {
    key: "cycle.mode",
    category: "Gratitude",
    // Constitutional. A village's rhythm is the frame every other number sits
    // in: budgets, caps, mint rules, seat terms, the veto window and the
    // instant a passed proposal lands are all counted in cycles. Changing it
    // re-times all of them at once, so it asks for the same bar as the
    // decisions that change who decides.
    criticality: "constitutional",
    label: "The rhythm the village keeps time by",
    description:
      "Whether a cycle is a moon or a calendar month. The moon is the default and is what every village has run on: budgets refill, caps reset and the settlement lands at the new moon, so the village keeps its own rhythm instead of the one on an office wall. Calendar months suit a village whose money and reporting already run that way. The switch is a constitutional change and lands only where a cycle ends, with every finished cycle settled first, so no cycle is ever cut in half or settled against a clock it was not played on. Every cycle already closed keeps the name and the dates it closed under, whichever rhythm the village moves to.",
    type: "choice",
    default: "lunar",
    choices: [
      {
        value: "lunar",
        label: "The moon",
        hint: "New moon to new moon, about 29.5 days. Boundaries come from a checked-in table of true new moons.",
      },
      {
        value: "calendar",
        label: "The calendar month",
        hint: "First of the month to first of the month, UTC. Cycles carry ids like month-2026-09.",
      },
    ],
  },

  /*
   * WHO ASKS, NEVER WHO DECIDES.
   *
   * Neither value of this dial lets a machine mint anything. `manual` is the
   * founder's button; `proposal` is the scheduler opening a vote and the
   * village pressing the button together. In both, a person decides that value
   * moves, which is Rye's ruling of 2026-09-05 and the property
   * `shared/moonSettlement.ts` exists to hold.
   *
   * Structural, not routine: this decides HOW a village settles, and the thing
   * being settled is the release of real value. It is a smaller decision than
   * changing the rhythm itself (`cycle.mode`, constitutional) and a larger one
   * than a cap.
   */
  {
    key: "cycle.settlement_mode",
    category: "Gratitude",
    criticality: "structural",
    label: "How the end of a moon comes to a decision",
    description:
      "What happens when a moon ends and its value is waiting to be released. On 'The village votes', which is the default, the platform notices the moon ended, works out exactly what each member would receive, writes that split down and opens a ballot on it; the value moves only if the village passes it, and it pays precisely the amounts the ballot showed even if a setting changes while the vote is open. On 'A founder settles by hand', no ballot is opened and the moon waits for somebody to press Close on the Cycles desk, which is how every village worked before this dial existed. Neither setting lets the platform release value on its own. A moon the village votes down stays open and no value moves; a moon nobody votes on is asked once more and then waits for a person. Works with: 'How long the village has to answer a settlement' below, and 'Cycle pool size' under Gratitude, which is the value being decided.",
    type: "choice",
    default: "proposal",
    choices: [
      {
        value: "proposal",
        label: "The village votes",
        hint: "The moon's split is frozen and put to a ballot. Passing it releases exactly the amounts shown.",
      },
      {
        value: "manual",
        label: "A founder settles by hand",
        hint: "No ballot is opened. The moon waits for the Close button on the Cycles desk.",
      },
    ],
  },
  {
    key: "cycle.settlement_vote_days",
    category: "Gratitude",
    criticality: "routine",
    label: "How long the village has to answer a settlement",
    description:
      "How many days a settlement ballot stays open. It is held under a moon on purpose: a window longer than a cycle means each moon's vote is still running when the next moon's opens, and a village would be answering two settlements at once with no way to tell them apart. Only read when 'How the end of a moon comes to a decision' is set to 'The village votes'. Works with: 'How the end of a moon comes to a decision' above.",
    type: "integer",
    default: "3",
    min: 1,
    max: 21,
  },
  {
    key: "moon.invoice_due_days_after_review",
    category: "Gratitude",
    criticality: "routine",
    label: "When a member's moon invoice is due",
    description:
      "How many days after the new moon review a member's invoice for that moon is due. 0 means the same day: the invoice goes in with the review, on the same day each moon (the lead's rule, 8 Dec 2026). The moon popover and My moon show the date. Works with: the review's send-by day, which the village's moon rhythm sets.",
    type: "integer",
    default: "0",
    min: 0,
    max: 14,
  },
  {
    key: "season.review_window_days",
    category: "Progression",
    criticality: "routine",
    label: "How long a member has for their season review",
    description:
      "A member's season review is due in the last this-many days of the season: it opens this many days before the season's last day and is due on that day. 7 is the last week, so a season ending 20 March asks for it from 13 to 20 March (the lead's rule, 8 Dec 2026). The moon popover shows the window.",
    type: "integer",
    default: "7",
    min: 1,
    max: 30,
  },

  // ── The org chart and its seasons ─────────────────────────────────────────
  {
    key: "org.reassignment_cadence",
    category: "Progression",
    label: "How often every role reopens",
    description:
      "A season can end with every role vacated and offered again. Reopening on a rhythm is how a village keeps roles from calcifying, because correcting a bad fit stops needing a confrontation and becomes a date everyone already knew about. A role can opt out on its own card, and a term can always end sooner.",
    type: "choice",
    default: "season_turn",
    choices: [
      {
        value: "season_turn",
        label: "Every season turn",
        hint: "Recommended while a village is young: three months is short enough to learn fast and change what is not working.",
      },
      {
        value: "pattern_change",
        label: "When the season's shape changes",
        hint: "A founding season can run across several turns without reopening every role each time.",
      },
      { value: "annual", label: "Once a year", hint: "One reopening a year, whatever the seasons did." },
      { value: "never", label: "Never", hint: "Roles end only on their own term date, or when somebody steps down." },
    ],
  },
  {
    /*
     * Rye, 2026-09-14: "the 3 changes per account seems to be a broken limit!
     * Let's definitely make this a setting and set it to much higher as the
     * beginnings will all have massive changes like this to get a village up."
     *
     * It replaced `max(3, activeMembers * 3)`, which gave a village of two
     * accounts a limit of six and blocked twelve lines of an eighteen-seat
     * first import. Read through `draftChangeCap` in server/lib/orgDrafts.ts.
     */
    key: "org.proposal_change_limit",
    category: "Progression",
    label: "Most changes one outside batch can propose",
    description:
      "How many roles one batch from an outside service can put into a single draft. A village's first import is often its whole structure arriving at once, so the limit starts high. Nothing publishes on a batch's say-so: a steward still reads every line and accepts it before any of it becomes the chart. Lower it once the village is built and imports settle into small changes. A draft somebody builds by hand is never held to it.",
    type: "integer",
    default: "500",
    min: 1,
    max: 10000,
    unit: "changes",
  },
  /*
   * A ROLE STARTS ONLY AFTER (role journey L7). Each agreement a person aligns
   * with before an adopted role starts, as its own switch, every one off by
   * default so a village that sets nothing keeps today's behaviour. Read
   * together by `roleStartDials` (server/lib/roleStartAgreements.ts): the role
   * waits, adopted, until each one that is on exists, and the hourly
   * `season-plan-turn` starts it within the hour after.
   */
  {
    key: "org.start_after_confidentiality",
    category: "Progression",
    label: "A role starts only after: confidentiality",
    description:
      "When on, an adopted role does not start until its holder has aligned with the village's confidentiality agreement as it reads now. Write the agreement's words first (Admin, content, the confidentiality section): with no words written, nobody can align, and roles wait.",
    type: "boolean",
    default: "false",
  },
  {
    key: "org.start_after_membership",
    category: "Progression",
    label: "A role starts only after: membership",
    description:
      "When on, an adopted role does not start until its holder has aligned with the village's membership letter. Somebody who aligned when they applied is not asked again. No payment is ever part of it.",
    type: "boolean",
    default: "false",
  },
  {
    key: "org.start_after_paid_terms",
    category: "Progression",
    label: "A paid role starts only after its terms",
    description:
      "When on, a role whose terms carry pay, an allowance or a bonus does not start until its holder has aligned with those terms, the agreed rate included. Roles with no money in their terms are not asked.",
    type: "boolean",
    default: "false",
  },

  // ── Quests: how finished work is witnessed ────────────────────────────────
  // The three dials that bounded a Gratitude grant at consent left with the
  // grant (Rye, 2026-10-21): no quest pays Gratitude, and a quest pays what it
  // says (0265). A village's stored row for one is harmless and read by nothing.
  {
    key: "quest.require_submission_before_consent",
    category: "Quests",
    label: "Require submitted work before consent",
    description:
      "When on, value can only be released for work that was actually filed. Turning this off lets an admin credit a quest nobody submitted, which breaks the promise that credit follows shown work.",
    type: "boolean",
    default: "true",
  },
  {
    // Rye, 2026-11-09: quests are fun, and families are encouraged.
    key: "quest.minimum_ages",
    category: "Quests",
    label: "Let quests ask a minimum age",
    description:
      "Off, no quest asks anybody's age, and families are welcome on every one. On, a quest's editor can ask 16 or 18 of everyone who joins it, and a member says their age band once, never a birth date. Turning it off again lifts every minimum at once and keeps each quest's choice for the next time it is on.",
    type: "boolean",
    default: "false",
  },
  {
    key: "quest.self_consent_until_members",
    category: "Quests",
    label: "Founder may self-consent below this many members",
    description:
      "Consent normally needs a second person to witness the work: nobody may consent to their own claim. A founder building alone has nobody to ask, so while the village has FEWER than this many members and has not yet started its Game, an admin or founder may consent to their own claims. Once the village reaches this size or its launch vote carries, the witness rule applies to everyone, admins included. 0 means self-consent is never allowed, even for a founder alone.",
    type: "integer",
    default: "6",
    min: 0,
    max: 1000,
    unit: "members",
  },

  // ── Governance: sensing, which runs before a ballot wherever the vote binds ─
  {
    key: "governance.voice_weighting",
    category: "Governance",
    label: "How sensing is weighted",
    description:
      "Sensing gathers support before a ballot opens. Choose whether it gives everyone an equal voice, or mirrors Voice holdings so you can see how a weighted vote would land. Where the binding vote itself happens, here or on your DAO, is decided by the governance module and its own weight setting.",
    type: "choice",
    default: "equal",
    choices: VOICE_WEIGHTING_CHOICES.map((c) => ({ ...c })),
  },
  {
    // The KEY is forever; the label moved to "proposer bar" language when the
    // on-site engine landed, because the bar gates proposing wherever the
    // binding vote happens, on-site or on Hypha.
    key: "governance.hypha_threshold",
    category: "Governance",
    label: "The proposer bar: earned recognition to propose",
    description:
      "Earned recognition a member needs before they can OPEN mechanics proposals and sponsor others' drafts (below it, they can still draft; a qualified member's sponsorship opens a draft). The base posture is 0: any member may propose. Raise it to ask for earned standing first. Admins and founders always qualify.",
    type: "integer",
    default: "0",
    min: 0,
    max: 10000000,
    unit: "Gratitude",
  },
  {
    key: "governance.sensing_days",
    category: "Governance",
    label: "How long a topic stays open for sensing",
    description:
      "Days a proposal collects perspectives before it can move to a decision. Long enough that quiet people get heard, short enough that momentum survives.",
    type: "integer",
    default: "7",
    min: 1,
    max: 90,
    unit: "days",
  },
  {
    key: "governance.proposals_per_member_per_cycle",
    // Rye, 2026-11-06: "great go with all suggestions" (change requests C17).
    // It steers when proposals reach the vote, so it is structural and meta.
    criticality: "structural",
    category: "Governance",
    label: "Mechanics proposals per member per cycle",
    description:
      "How many game-rule change proposals one member may open per cycle. A ceiling on flooding, not on participation: supporting and sponsoring other proposals is never limited.",
    type: "integer",
    default: "5",
    min: 1,
    max: 100,
    unit: "per cycle",
  },
  {
    // The KEY is forever; the label named Hypha as the only destination and
    // stopped being true when the on-site engine landed, the same way
    // governance.hypha_threshold's did. This gate stands in front of the
    // binding vote wherever the binding vote happens, so it says that.
    key: "governance.proposal_support_threshold",
    // Rye, 2026-11-06: "great go with all suggestions" (change requests C17).
    // It steers when proposals reach the vote, so it is structural and meta.
    criticality: "structural",
    category: "Governance",
    label: "Supporters before a proposal can go to the vote",
    description:
      "How many members must support a mechanics proposal in-game before it can be taken to the binding vote. The sensing step: proposals gather perspectives here first, and only what the village actually wants reaches a ballot. Where that ballot happens is set by how village-wide ballots decide, on this village's own dials or in your Hypha space. 0 turns the gate off, and any open proposal can go straight to the vote.",
    type: "integer",
    default: "0",
    min: 0,
    max: 10000,
    unit: "supporters",
  },
  {
    key: "governance.hub_url",
    category: "Governance",
    label: "Governance hub URL",
    description:
      "Base URL of the hub that listens to the chain for this village. When a proposal's Hypha URL is pasted in, the platform registers the on-chain proposal id with this hub (signed with the shared governance secret) so the verified outcome can find its way home. Empty means this village has no hub: nothing is registered and nothing is sent anywhere. Fill it in only if you run a hub or have been given one to point at.",
    type: "text",
    /*
     * SHIPS BLANK, the way `FEEDBACK_HUB_URL` was blanked once a fork could
     * inherit it. This repository is public and every village that forks it
     * gets these defaults as its constitution, so a default naming one
     * organisation's hub would quietly point every new village's governance
     * relay at that organisation. Empty is the honest default: it means no
     * hub, and every reader already treats empty as off.
     */
    default: "",
    ring: "founder",
  },
  {
    key: "governance.auto_apply_enabled",
    category: "Governance",
    label: "Apply verified proposals automatically",
    criticality: "structural",
    description:
      "When on, a proposal verified as passed on-chain applies itself: instantly for instant dials, at the next cycle close when the set touches any cycle-timed dial (the whole set waits together; a set applies atomically or not at all). Turning this OFF is the founder's emergency brake: verified proposals hold, stewards are notified, and applying becomes a human act until it is turned back on. Founder-held on purpose.",
    type: "boolean",
    default: "true",
    ring: "founder",
  },
  // The steward's reach, as one list. It was two lists while the steward
  // approved things, one for what waited and one for what carried itself.
  // Nothing waits any more: a decision the village carried lands at its
  // landing time whether or not anybody holds the seat, so the second list
  // said nothing the first one did not, and it is gone.
  // `governance.auto_apply_enabled` is untouched and still means exactly what
  // it always meant: the mechanics brake.
  {
    key: "governance.steward_subjects",
    category: "Governance",
    label: "Which decisions a steward can stop",
    criticality: "constitutional",
    description:
      "A steward can stop a decision the village has already carried, inside the window before it lands, and has to say why. This names which kinds of decision are inside that reach. Leave it as all while the village is young; name a shorter list, or none, as it learns to trust its own agreements. A village with no steward and self-executing agreements is a healthy village, not a broken one. Advisory votes are never in reach, because they change nothing. Neither is the ballot that seats or unseats a steward, so the role can never stop its own removal.",
    type: "text",
    default: "all",
  },
  /*
   * THE SECOND HALF OF THE REACH, AND IT IS THE ONE THAT NARROWS BY DEFAULT.
   *
   * Rye, 2026-09-04: "for now as the default let's have constitutional able to
   * be vetoed but let it be a setting in admin for which of these 3 categories
   * a steward can veto".
   *
   * `steward_subjects` above names WHICH KINDS of decision are in reach. This
   * names WHICH SIZES. A veto needs both: the subject in the first list and the
   * tier in this one, so a village can say "the seat may pause a constitutional
   * mechanics change and nothing else" without writing two half-rules that
   * disagree.
   *
   * The default is deliberately narrower than the code shipped with. Every tier
   * was stoppable before this; now the seat reaches the changes that reshape the
   * village and stays out of the way of the rest, which is the founder's own
   * framing that power sits with the community and the community governs the
   * seat.
   */
  {
    key: "governance.steward_veto_tiers",
    category: "Governance",
    label: "Which sizes of decision a steward can stop",
    criticality: "constitutional",
    description:
      "Every decision carries a size: routine, structural, or constitutional. This names the sizes a steward may stop inside the window before a decision lands, and a veto needs the decision to be in reach on both this list and the one above. The default is constitutional on its own, so the role can pause the changes that reshape the village and leaves the smaller ones alone. Write them separated by commas, or write all. Leave it empty and no steward can stop anything, which is a healthy village and not a broken one. Changing this is priced at the top tier and no steward can stop the change, because a role that could veto an edit to its own limits would have none.",
    type: "text",
    default: "constitutional",
  },
  /*
   * A PAYOUT GOES THE MOMENT IT PASSES, UNLESS IT IS BIG (Rye, 2026-09-04).
   *
   * Asked whether token sends should take the three-day window: "No, they go
   * the moment they pass all conditions (minimum time set by the whole system
   * for a proposal duration) quorum and unity) And then also another settings
   * where you can say which payouts require a 3 day delay to confirm and set it
   * above $1000 as a default."
   *
   * So the small payout keeps its speed, which is what makes a quest loop feel
   * like a quest loop, and the size of payout that would hurt to get wrong
   * waits where somebody can catch it. Zero delays every payout, which is the
   * fail-closed direction this codebase already uses for every cap: zero means
   * zero and never unlimited.
   */
  {
    key: "governance.payout_delay_over",
    category: "Governance",
    label: "Payouts above this wait three days before they are sent",
    criticality: "structural",
    description:
      "A payout the village votes through is sent the moment it passes. Above this amount it waits the steward window first, so somebody can catch a send that would empty a purse or reward the wrong work. The amount is counted in whole tokens of whatever token is being sent, so a village holding several tokens with very different sizes should set this against the one it actually pays people in. Zero makes every payout wait.",
    type: "integer",
    default: "1000",
  },
  {
    key: "governance.steward_council",
    category: "Governance",
    label: "A veto needs a majority of the stewards",
    criticality: "constitutional",
    description:
      "Off by default, and off means any one seated steward can stop a decision on their own. Turn it on and a village with several stewards runs them as a council: stopping a decision then takes a majority of the seated roles, so one role alone cannot hold the village up. Changing this is priced at the top tier, and no steward can stop the change, because a role that could veto an edit to its own limits would have none.",
    type: "boolean",
    default: "false",
  },
  // The veto window. The other two settings the 2026-09-03 rulings need are
  // `governance.steward_council` above and `governance.highest_tier` further
  // down: three lanes wrote those two keys between them, and the duplicate
  // definitions came out at the merge rather than shipping a registry that
  // throws on its own duplicate check at boot.
  {
    key: "governance.veto_hours",
    category: "Governance",
    label: "How long a steward has to stop a change",
    criticality: "constitutional",
    description:
      "A change to the Game that the village has passed does not take effect straight away. It is stamped with a landing instant and a steward may stop it until then, with a reason that goes on the record. This is the least notice a steward gets, counted from the moment the vote closes. 72 hours is the floor and cannot be lowered; a village may give its stewards longer. A decision that sends tokens is not held by this: a steward stops one of those by voting no while the ballot is still open.",
    type: "integer",
    default: "72",
    min: 72,
    max: 720,
    unit: "hours",
  },
  // Rye, 2026-09-14: "if all stewards already voted yes, then there is no veto
  // window needed", and "It's also the villages countdown (they share it)". So
  // consent removes the veto and shortens the wait to this notice. It defaults
  // to a day, not to zero: the countdown is the village's notice as well as the
  // stewards' door. Veto-locked (`CONSENT_NOTICE_HOURS_KEY` in
  // server/lib/stewardship.ts) for the same reason the window length is.
  {
    key: "governance.consent_notice_hours",
    category: "Governance",
    label: "How long a change waits when every steward already said yes",
    criticality: "constitutional",
    description:
      "When every seated steward votes yes on a decision, nobody is left to stop it, so it does not need the whole steward window. It still waits this many hours after the vote closes, because the countdown is the village's notice that a change is coming. It only ever shortens the wait: a number above the steward window counts as the steward window. A village with no seated stewards never gets this, because nobody said yes. Zero lets a change land as soon as the vote closes whenever every steward agrees.",
    type: "integer",
    default: "24",
    min: 0,
    max: 720,
    unit: "hours",
  },
  // A decision that carried and then never landed. It happens: the auto-apply
  // brake sits off for a season, a village goes quiet, a landing keeps throwing.
  // Without a limit the row waits forever and a member reads a countdown that
  // never reaches zero, which is the one outcome nobody can act on.
  {
    key: "governance.landing_expiry_cycles",
    category: "Governance",
    label: "Cycles a passed decision waits before it is written off",
    criticality: "structural",
    description:
      "A decision the village passed is stamped with the instant it takes effect. If it is still sitting there this many cycles after that instant, it is closed and the village is told. The door back is to withdraw and rewrite it, which keeps everybody who backed it. Set it higher for a village that turns the automatic landing off for long stretches.",
    type: "integer",
    default: "3",
    min: 1,
    max: 12,
    unit: "cycles",
  },
  {
    key: "governance.change_cooldown_days",
    // Rye, 2026-11-06: "great go with all suggestions" (change requests C17).
    // It steers when proposals reach the vote, so it is structural and meta.
    criticality: "structural",
    category: "Governance",
    label: "Cooldown after a governed rule change",
    description:
      "After a dial is changed by a passed proposal, this many days must pass before a new proposal may move that same dial again. Prevents rule-thrash and vote fatigue. 0 turns the cooldown off.",
    type: "integer",
    default: "0",
    min: 0,
    max: 365,
    unit: "days",
  },
  {
    // Rye, 2026-11-06: the cap rises from 12 to 22 and each village may move
    // it by vote. The floor and the ceiling live in shared/changeSetCap.ts,
    // which the validator reads too, so the two can never disagree.
    key: CHANGE_SET_CAP_KEY,
    category: "Governance",
    label: "Changes one proposal may carry",
    criticality: "structural",
    description:
      `The most changes a single proposal may gather and put to one vote. Connected changes travel together and pass or fail as one, at the bar of the hardest change among them. A smaller number keeps every proposal short enough to read in one sitting. ${CHANGE_SET_CAP_MIN} to ${CHANGE_SET_CAP_MAX}.`,
    type: "integer",
    default: String(CHANGE_SET_CAP_DEFAULT),
    min: CHANGE_SET_CAP_MIN,
    max: CHANGE_SET_CAP_MAX,
    unit: "changes",
  },
  {
    // Change requests (Rye, 2026-11-06; spec C7, R20). A ceiling on
    // flooding: commenting on and supporting other change requests is never
    // limited. Meta, so a trial can never lift it for a moon.
    key: GATHERING_LIMIT_KEY,
    category: "Governance",
    label: "Change requests one member may gather at once",
    criticality: "structural",
    description:
      "How many change requests one member may be gathering at the same time, before they open them for review. Reviewing, commenting on and supporting other members' change requests is never limited.",
    type: "integer",
    default: String(GATHERING_LIMIT_DEFAULT),
    min: 1,
    max: 50,
    unit: "change requests",
  },
  {
    // Change requests (Rye, 2026-11-06, 3c; spec C3, R20). The review
    // round before a vote. Meta, so a trial can never set it to nothing for
    // a moon, and a lowered value never shortens a review already running.
    key: REVIEW_DAYS_KEY,
    category: "Governance",
    label: "Days a change request is reviewed before its vote",
    criticality: "structural",
    description:
      "How long the village has to ask questions, raise concerns and objections, and suggest edits before a change request may go to the vote. The clock starts again whenever a change or the why is edited. 0 lets a change request go to the vote as soon as its objections are answered.",
    type: "integer",
    default: String(REVIEW_DAYS_DEFAULT),
    min: 0,
    max: 30,
    unit: "days",
  },

  // ── Governance windows, per proposal kind (19E, 19F, 20.11) ──────────────
  //
  // "we can also block all proposals from not happening within defined
  // governance windows. Some can be 'always open' but some can have set
  // windows (like the last week of every month or last 2 weeks of every
  // season or whatever) but those two are the default choices we offer to
  // guide." A governance month is a lunar month (19F), so "the last week of
  // every month" is the last seven days of the ACTIVE clock's cycle.
  //
  // Every one of these ships ALWAYS OPEN, so a village that never touches
  // them behaves exactly as every village behaved before windows existed.
  // The grammar, the arithmetic and the refusals live in
  // `server/lib/governanceWindows.ts`; `WINDOW_KINDS` there holds the same
  // ten keys and `governanceWindows.test.ts` pins the two lists equal.
  //
  // The tier is structural: a window decides when the village may open a
  // proposal at all, which is a rule about how the village decides. 20.11
  // classes the window settings with the other dials that price proposals,
  // so none of them may be trialled at a discount.
  {
    key: "governance.window_changeset",
    category: "Governance",
    label: "When a change to the Game Mechanics can go to the vote",
    criticality: "structural",
    description:
      "always_open lets anyone take a change set to the vote on any day. last_days_of_cycle:7 opens it in the last seven days before the moon turns, so the village reads its changes together. last_days_of_season:14 opens it in the last two weeks of the season that is running. custom:1-7 names your own days of the cycle, counted from the moon. A window decides when a vote may OPEN: a vote already running is never closed by a window shutting, and a proposal coming back after a veto or an objection opens outside its window for the grace named below.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_mint_rule",
    category: "Governance",
    label: "When a change to what the village mints can go to the vote",
    criticality: "structural",
    description:
      "The window a minting change opens in, in the same words as the change set window above. This one is separate because a village that wants its minting read together can hold minting to a window while everything else stays open. A change set carrying a minting element is held to the stricter of the two.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_governance_mode",
    category: "Governance",
    label: "When a change to how votes are counted can go to the vote",
    criticality: "structural",
    description:
      "The window a vote-mode switch opens in, in the same words as the change set window above. A change set carrying a mode switch is held to this window as well as its own, so the biggest change in a bundle cannot ride into an open week under a small one.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_role_declare",
    category: "Governance",
    label: "When declaring a role can go to the vote",
    criticality: "structural",
    description:
      "The window a proposal that declares a new role opens in, in the same words as the change set window above.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_role_seat",
    category: "Governance",
    label: "When seating a role can go to the vote",
    criticality: "structural",
    description:
      "The window a proposal that asks somebody to sit in a role opens in, in the same words as the change set window above. Hold this one open while a village is young: a role nobody can be asked to fill is a role that stays empty until the calendar allows it.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_role_unseat",
    category: "Governance",
    label: "When taking a role back can go to the vote",
    criticality: "structural",
    description:
      "The window a proposal that takes a role back opens in, in the same words as the change set window above. A village that windows this one is choosing to wait before it can remove somebody, so leave it always open unless you have a reason you can say out loud.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_power_transfer",
    category: "Governance",
    label: "When moving a power to a role can go to the vote",
    criticality: "structural",
    description:
      "The window a proposal that moves a power from the admin panel to a role opens in, in the same words as the change set window above.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_power_grant",
    category: "Governance",
    label: "When granting a power can go to the vote",
    criticality: "structural",
    description:
      "The window a proposal that grants a power to a role opens in, in the same words as the change set window above.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_power_return",
    category: "Governance",
    label: "When handing a power back can go to the vote",
    criticality: "structural",
    description:
      "The window a proposal that hands a power back to the admin panel opens in, in the same words as the change set window above.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_gps_change",
    category: "Governance",
    label: "When changing the governing purpose can go to the vote",
    criticality: "structural",
    description:
      "The window a proposal that changes this village's governing purpose statement opens in, in the same words as the change set window above. This is the sentence every other change is judged against, so a village that wants it read together is the village most likely to window it.",
    type: "text",
    default: "always_open",
  },
  {
    key: "governance.window_grace_days",
    category: "Governance",
    label: "How long a proposal coming back may open outside its window",
    criticality: "structural",
    description:
      "A resubmission after objections, a veto override and a renewal of a trial are all proposals coming back, and the village has already been asked once. Each of them may open outside its kind's window for this many days after the decision it comes back from closed. Set this to 0 and a single steward's veto becomes unanswerable until the next window opens.",
    type: "integer",
    default: "7",
    min: 0,
    max: 90,
    unit: "days",
  },

  // ── Governance: the on-site decision engine (round 5, lane G1) ────────────
  //
  // Ring placement per GOV_DESIGN section 7. The weight dials are FOUNDER
  // ring: how voting power is assigned is constitutional in spirit, a founder
  // decision, never a dial a majority flips mid-game to entrench itself. The
  // conduct dials (unity, quorum, durations, default method) are Ring 2, and
  // every one of them is protected mid-vote by the ballot snapshot rule
  // instead of cycle timing.
  {
    key: "governance.weight_mode",
    category: "Governance",
    label: "How voting weight is assigned",
    ring: "founder",
    // What one vote MEANS. Changing it changes every decision the village
    // ever makes after it, in both directions (Q8), so it carries the
    // constitutional bar and travels only as a mode_switch item.
    criticality: "constitutional",
    description:
      "What one member's vote weighs on an on-site ballot. Equal gives every eligible member the same single vote. Token weighs votes by each member's balance of the weight token at the moment a ballot opens. Custom weighs votes by the allocation table you keep under Voting weights, where a member with no allocation weighs zero. Whatever you choose, each ballot freezes the weights when it opens, and every allocation change is on a permanent record any member can read.",
    type: "choice",
    default: "equal",
    choices: [
      { value: "equal", label: "One person, one vote", hint: "Every eligible member weighs the same." },
      { value: "token", label: "Token balance", hint: "Weight is each member's balance of the weight token when the ballot opens." },
      { value: "custom", label: "Custom allocation", hint: "Weight comes from the allocation table. No allocation means no weight." },
    ],
  },
  {
    key: "governance.weight_token",
    category: "Governance",
    label: "The weight token",
    ring: "founder",
    criticality: "constitutional",
    description:
      "Which token weighs votes when the weight mode is token. Only tokens this platform itself governs can be chosen: a token governed on Hypha is a display-only mirror here, and a ballot may never make this platform a second source of truth for it. The default is the recognition token, which nobody can buy, so weight in the default posture is earned appreciation.",
    type: "text",
    default: "gratitude",
  },
  // THE CAP ON ONE MEMBER'S SHARE OF THE VOTE (Rye, 2026-11-05: "built as an
  // option, OFF by default"). A switch and a number, and never a 0 that means
  // "no cap": caps fail closed here, so 0 would mean zero, and OFF is what the
  // switch is for. Same ring and bar as the mode, because both move what one
  // vote weighs. The water-fill, and why a small roll weighs everyone the
  // same: `capWeights`, shared/governanceShare.ts.
  {
    key: "governance.weight_cap_on",
    category: "Governance",
    label: "Cap one member's voting weight",
    ring: "founder",
    criticality: "constitutional",
    description:
      "Turns on a ceiling on how much of the vote any one member carries. It only matters when the weight mode is token, where a member weighs their balance, so one large holder could meet quorum alone or carry a vote. With this on, when a ballot opens no member carries more than the share below of that ballot's vote, and the rest of the vote is shared among everyone else in proportion to what they hold. What it costs: a large holder's balance past the cap stops counting, and on a small roll balances stop counting at all: with fewer than 5 members holding weight at the default 20 (100 divided by the cap), everyone weighs the same. It is off unless you turn it on.",
    type: "boolean",
    default: "false",
  },
  {
    key: "governance.weight_cap_pct",
    category: "Governance",
    label: "The most voting weight one member can carry",
    ring: "founder",
    criticality: "constitutional",
    description:
      "While the cap above is on, the largest share of a ballot's vote that one member can carry. It only matters in token mode, and only with the cap switched on. At 20, a member holding 90 beside four members holding 2.5 each carries a fifth of the vote, the same as each of them, and members under the cap keep their balance in full. With fewer than 5 members holding weight at 20, everyone weighs the same, because five shares of 20 is the least that makes a whole vote. Lower spreads power wider and needs more holders before balances count at all. To have no cap, turn the switch off. This number never does that.",
    type: "percentage",
    default: "20",
    min: 1,
    max: 100,
    unit: "%",
  },
  // THE CAPS ON WEIGHT BY SOURCE (shared/voiceSourceCaps.ts). Two optional,
  // independent ceilings in WHOLE tokens on how much of one member's balance a
  // ballot counts: the part that came from cash, and the part from everything
  // else. Each is a switch and a number, like the share cap above, because a 0
  // must mean zero. Counted when the ballot opens, never clipped at the mint, so
  // the ledger keeps every contribution in full. Same ring and bar as the mode.
  {
    key: "governance.weight_cap_cash_on",
    category: "Governance",
    // Members only on the public surfaces (`membersOnly`): accurate in the
    // village, and not yet worded for strangers. The same on all four.
    membersOnly: true,
    label: "Cap the weight one member counts from cash",
    ring: "founder",
    criticality: "constitutional",
    description:
      "Turns on a ceiling on how much of one member's weight token balance a ballot counts from cash they put in: Voice from donations, investment, dues, and hand-mints a steward marked as cash. It only matters when the weight mode is token. Nothing is taken from anybody: the balance stays exactly as minted, and only the ballot's count stops at the number below. Raising or lowering it applies from the next ballot that opens. Works with: 'The most weight one member counts from cash'. It is off unless you turn it on.",
    type: "boolean",
    default: "false",
  },
  {
    key: "governance.weight_cap_cash",
    category: "Governance",
    membersOnly: true,
    label: "The most weight one member counts from cash",
    ring: "founder",
    criticality: "constitutional",
    description:
      "While the cash cap above is on, the most of one member's balance, in whole tokens, that a ballot counts from cash. A member's balance is split into its cash part and its other part by the share of everything minted to them that came from each, so waning takes from both alike. At 1000, a member holding 3000 that came from cash counts 1000 of it on every ballot, and any part from work or other contributions counts under its own cap. At 0, with the switch on, nothing from cash counts at all, because a cap of zero means zero. To have no cash cap, turn the switch off.",
    type: "integer",
    default: "0",
    min: 0,
    max: 1000000000,
    unit: "tokens",
  },
  {
    key: "governance.weight_cap_other_on",
    category: "Governance",
    membersOnly: true,
    label: "Cap the weight one member counts from other contributions",
    ring: "founder",
    criticality: "constitutional",
    description:
      "Turns on a ceiling on how much of one member's weight token balance a ballot counts from everything that is not cash: quests, roles, accepted proposals, and hand-mints marked as something other than cash. A source nobody has classified counts here. It only matters when the weight mode is token. The balance stays exactly as minted, and only the ballot's count stops at the number below. Raising or lowering it applies from the next ballot that opens. Works with: 'The most weight one member counts from other contributions'. It is off unless you turn it on.",
    type: "boolean",
    default: "false",
  },
  {
    key: "governance.weight_cap_other",
    category: "Governance",
    membersOnly: true,
    label: "The most weight one member counts from other contributions",
    ring: "founder",
    criticality: "constitutional",
    description:
      "While the cap above is on, the most of one member's balance, in whole tokens, that a ballot counts from contributions other than cash. With both caps on, the most any one member counts is the two numbers added together. At 0, with the switch on, nothing from other contributions counts, because a cap of zero means zero. To have no cap on other contributions, turn the switch off.",
    type: "integer",
    default: "0",
    min: 0,
    max: 1000000000,
    unit: "tokens",
  },
  {
    key: "governance.unity_pct",
    category: "Governance",
    label: "Unity needed to pass",
    criticality: "structural",
    description:
      "Of the votes cast for or against, the share that must be in favor for a ballot run on the village's own dials to pass. Abstentions help a ballot reach quorum and take no side here. 100 asks for consensus in effect; the Hypha surface this inherits from runs at 80.",
    type: "percentage",
    default: "80",
    min: 50,
    max: 100,
    unit: "%",
  },
  {
    key: "governance.quorum_pct",
    category: "Governance",
    label: "Quorum needed to count",
    criticality: "structural",
    description:
      "The share of the electorate's total voting weight that must show up, counting abstentions, before a ballot's outcome counts at all. Below this the ballot closes as no quorum, whatever the votes said. Each ballot freezes this number when it opens.",
    type: "percentage",
    default: "20",
    min: 1,
    max: 100,
    unit: "%",
  },
  // THE QUORUM FALLBACK (Rye, 2026-11-06; shared/quorumFallback.ts). Ring 2,
  // one setting for every decision type. A steward or an admin may also switch
  // it ON as a failsafe (POST /api/governance/quorum-fallback/failsafe); OFF is
  // the village's ordinary vote on this dial and nothing else.
  {
    key: "governance.quorum_fallback",
    category: "Governance",
    label: "Ask again when too few vote",
    criticality: "structural",
    description:
      "Off by default, and off means a ballot that misses quorum ends there. Turn it on and a ballot that misses quorum opens once more on the same question, for as many days as the first, needing half the quorum. If that one misses too, a simple majority of the votes cast decides it: more yes than no carries it and a tie does not. Only ballots opened after it is switched on are asked again. A steward or an admin may switch it on at any time as a failsafe, and every switch is recorded and announced on the village feed. Switching it off is the village's to decide.",
    type: "choice",
    default: "off",
    choices: [
      { value: "off", label: "Off", hint: "A ballot that misses quorum ends as it closes." },
      { value: "on", label: "On", hint: "A ballot that misses quorum is asked again once, at half the quorum." },
    ],
  },
  {
    key: "governance.vote_days",
    // Rye, 2026-11-06: "great go with all suggestions" (change requests C17).
    // It steers when proposals reach the vote, so it is structural and meta.
    criticality: "structural",
    category: "Governance",
    label: "How long a ballot stays open",
    description:
      "Days between a ballot opening and its votes locking. Votes can be changed freely until then. The clock closes the ballot when the window ends and the village's own engine reads the result, so nobody chooses the moment. A change to the Game then waits again, for the window a steward can stop it in.",
    type: "integer",
    default: "7",
    min: 1,
    max: 30,
    unit: "days",
  },
  {
    key: "governance.consent_window_days",
    category: "Governance",
    label: "How long a consent window stays open",
    description:
      "Days an objection window runs on a consent ballot. A consent decision passes when the window has ended, participation met quorum, and no objection still stands open. Objections are ruled by a facilitator, and every ruling is attributed and explained on the record.",
    type: "integer",
    default: "7",
    min: 1,
    max: 30,
    unit: "days",
  },
  {
    key: "governance.default_method",
    category: "Governance",
    label: "How village-wide ballots decide",
    criticality: "structural",
    description:
      "The method a village-wide ballot uses when nothing more specific applies. Your own dials use the unity and quorum settings above. Majority means more than half of the votes cast carries it. Consensus means everyone who takes a side agrees. Consent means a decision passes when nobody sustains a reasoned objection. Hypha hands the vote on the Game's rules to your space there: its own members decide, by its own unity and quorum, and no steward here can stop what passes. Constitutional changes are still voted here. Moving to Hypha takes the constitutional bar.",
    type: "choice",
    default: "custom",
    choices: [
      { value: "custom", label: "This village's own dials", hint: "Uses the unity and quorum settings above." },
      { value: "majority", label: "Majority", hint: "More than half of the votes cast carries it." },
      { value: "consensus", label: "Consensus", hint: "Everyone who takes a side agrees." },
      { value: "consent", label: "Consent", hint: "Passes when no reasoned objection stands." },
      { value: "hypha", label: "Decide on Hypha", hint: "Your Hypha space votes on most changes to the rules. Constitutional ones stay here." },
    ],
  },
  // -- Governance: what each tier of change costs (Q11, 2026-09-02) ---------
  //
  // Every setting carries a criticality tier and the tier names the least
  // unity and quorum a change to it may be decided on. These eight dials are
  // where a village raises its own bars. They can only be raised: `min` on
  // each one is the platform floor from `TIER_FLOORS`, so nothing here can
  // walk a bar downwards, and `thresholdSettingsFrom` in
  // `shared/ballotSubjects.ts` applies the same floor again on read so a
  // value written by anything other than this validator cannot lower it
  // either. One source for the number, two layers that refuse to go under it.
  //
  // They are constitutional themselves, because a village that can lower the
  // bar for changing the bar has no bar.
  {
    key: "governance.tier_routine_quorum_pct",
    category: "Governance",
    label: "Routine changes: quorum floor",
    description:
      "The least share of the village's voting weight that must turn up before an ordinary change to the Game can be decided. Ordinary means a number the village tunes while it plays. 0 leaves it entirely to your own quorum setting above, which is the shipped posture. Raise it to ask for more attention on every change, however small.",
    type: "percentage",
    default: String(TIER_FLOORS.routine.quorumPct),
    min: TIER_FLOORS.routine.quorumPct,
    max: 100,
    unit: "%",
    criticality: "constitutional",
  },
  {
    key: "governance.tier_routine_unity_pct",
    category: "Governance",
    label: "Routine changes: unity floor",
    description:
      "The least share of the votes cast for or against that must be in favour before an ordinary change to the Game carries. 0 leaves it entirely to your own unity setting above, which is the shipped posture.",
    type: "percentage",
    default: String(TIER_FLOORS.routine.unityPct),
    min: TIER_FLOORS.routine.unityPct,
    max: 100,
    unit: "%",
    criticality: "constitutional",
  },
  {
    key: "governance.tier_structural_quorum_pct",
    category: "Governance",
    label: "Structural changes: quorum floor",
    description:
      "The least share of the village's voting weight that must turn up before a structural change can be decided. Structural means it changes how the village decides or who belongs to it: the unity and quorum settings themselves, how ballots decide, who may be admitted, what the village mints, and turning a part of the Game on or off. The shipped 50 is this platform's starting number and your village may raise it. It cannot go below the platform floor.",
    type: "percentage",
    default: String(TIER_FLOORS.structural.quorumPct),
    min: TIER_FLOORS.structural.quorumPct,
    max: 100,
    unit: "%",
    criticality: "constitutional",
  },
  {
    key: "governance.tier_structural_unity_pct",
    category: "Governance",
    label: "Structural changes: unity floor",
    description:
      "The least share of the votes cast for or against that must be in favour before a structural change carries. The shipped 80 is the number this platform inherited from Hypha, and it is a starting point your village may raise. It cannot go below the platform floor.",
    type: "percentage",
    default: String(TIER_FLOORS.structural.unityPct),
    min: TIER_FLOORS.structural.unityPct,
    max: 100,
    unit: "%",
    criticality: "constitutional",
  },
  {
    key: "governance.tier_constitutional_quorum_pct",
    category: "Governance",
    label: "Constitutional changes: quorum floor",
    description:
      "The least share of the village's voting weight that must turn up before a constitutional change can be decided. Constitutional means it changes the rules for changing the rules: how voting weight is assigned, which token carries weight, and these bars themselves. The shipped number is 97, which leaves room for 3 in 100 to be unreachable on the day. Going higher is allowed and the Game will warn you why it is risky.",
    type: "percentage",
    default: String(TIER_FLOORS.constitutional.quorumPct),
    min: TIER_FLOORS.constitutional.quorumPct,
    max: 100,
    unit: "%",
    criticality: "constitutional",
  },
  {
    key: "governance.tier_constitutional_unity_pct",
    category: "Governance",
    label: "Constitutional changes: unity floor",
    description:
      "The least share of the votes cast for or against that must be in favour before a constitutional change carries. The shipped number is 97. Going higher is allowed and the Game will warn you why it is risky.",
    type: "percentage",
    default: String(TIER_FLOORS.constitutional.unityPct),
    min: TIER_FLOORS.constitutional.unityPct,
    max: 100,
    unit: "%",
    criticality: "constitutional",
  },
  {
    /*
     * THE HIGHEST TIER THIS VILLAGE HAS SET, and the bar a veto override
     * clears (19E). The founder's words of 2026-09-03: "We can have a veto
     * override if it goes up to the highest tier they have set as a village
     * (this is also a setting that can change at the highest tier set)."
     *
     * The registry tier below is the FLOOR on what it costs to move this.
     * The live price is the tier this setting itself names, worked out by
     * `thresholdChangePrice` in `shared/ballotSubjects.ts`, which is the
     * "priced at itself" half of his sentence. Without that, a village could
     * name the routine tier here on a quiet week and hand every future veto
     * an override that costs nothing.
     */
    // The literal, because the generated governance document reads this
    // registry as source text. `HIGHEST_TIER_KEY` in `shared/ballotSubjects.ts`
    // holds the same string and `gameVariables.test.ts` pins the pair equal.
    key: "governance.highest_tier",
    category: "Governance",
    label: "The tier a veto override is passed at",
    description:
      "A steward can veto a change the village passed. The village can bring the same proposal back and pass it again at this tier, and then it lands whatever any steward says. This names which tier that is: the highest one your village works at. Moving this setting costs whatever the tier it currently names costs, so lowering it is as hard as the bar you are lowering.",
    type: "choice",
    default: "constitutional",
    choices: [
      { value: "routine", label: "Routine", hint: "Your own unity and quorum settings decide an override." },
      { value: "structural", label: "Structural", hint: "An override asks the structural bar: how the village decides." },
      { value: "constitutional", label: "Constitutional", hint: "An override asks the highest bar this platform ships." },
    ],
    criticality: "constitutional",
  },
  {
    /*
     * THE LAUNCH'S HEAD COUNT, as the village's own dial (Rye, 2026-11-06:
     * "EVERYTHING can change with the highest village vote"). The default is
     * the registry's floor, so a village that never touches it launches with
     * the three founders it always did, and `membership.vouches_required`
     * still reads that same registry number for its default. Constitutional,
     * so after launch only the highest tier moves it. Never below one: a
     * launch nobody votes on is not a launch.
     *
     * SINCE 2026-11-27 IT IS ALSO HOW MANY MUST SAY YES (Rye: the launch
     * carries with "Not everyone, but at least 3 members holding the founder
     * role"). One number, so a roll that may open can always carry: this many
     * on the roll, and this many yeses. `shared/ballotSubjects.ts` holds it at
     * three or above whatever is stored (`launchMinElectorate`).
     */
    key: "governance.launch_min_electorate",
    category: "Governance",
    label: "Yeses it takes to launch",
    description:
      "How many of the people the launch asks must say yes for the village to start its Game. The vote cannot open with fewer than this many on its roll, and it carries the moment this many have said yes, unless somebody on the roll has said no. The default is three, and it is never fewer. A founder sets it before the Game starts. After that it moves only by a vote at the highest tier your village works at.",
    type: "integer",
    unit: "members",
    default: String(SUBJECT_THRESHOLDS[VILLAGE_LAUNCH].minElectorate),
    // Three is the floor nothing lowers (Rye, 2026-11-28): server/lib/dialWrite.ts refuses below it in words.
    min: 3,
    max: 50,
    criticality: "constitutional",
  },
  {
    /*
     * WHO THE LAUNCH ASKS, as the village's own dial. Rye, 2026-11-27: the
     * launch carries on "at least 3 members holding the founder role", which
     * is what this ships as. Rye, 2026-11-06: "EVERYTHING can change with the
     * highest village vote", and no action may be left without a vote path. A
     * village with fewer than three founders that can make no more (the role
     * ends when issuance begins) would otherwise have no way to hold this
     * vote, so who counts is a setting the village can move.
     *
     * Constitutional, and closed to the panel once the Game has started with
     * the other vote rules (server/lib/launchDoors.ts). Read through
     * `launchRollKindFrom`, so an unrecognised value is the rule as shipped.
     */
    // The literal, because the generated governance document reads this
    // registry as source text. `LAUNCH_ROLL_KEY` in `shared/ballotSubjects.ts`
    // holds the same string and `ballotSubjects.test.ts` pins the pair equal.
    key: "governance.launch_roll",
    category: "Governance",
    label: "Who the launch vote asks",
    description:
      "Who is on the roll when the village votes to start its Game. Each person on it counts once, and a no from any one of them holds the vote until they change their answer. A founder sets this before the Game starts. After that it moves only by a vote at the highest tier your village works at, which every member answers.",
    type: "choice",
    default: "founders",
    choices: [
      { value: "founders", label: "Founding members", hint: "Only members who hold the founder role answer the launch vote." },
      { value: "members", label: "Every member", hint: "Every member who holds a voice answers the launch vote." },
    ],
    criticality: "constitutional",
  },
  {
    key: "governance.subject_mint_rule_quorum_pct",
    category: "Governance",
    label: "Minting rule changes: quorum floor",
    description:
      "The least share of the village's voting weight that must turn up before a change to what the village mints can be decided. This one sits on top of the structural tier, so raising it asks for more attention on minting alone without moving every other structural change with it. Cannot be set below the platform floor.",
    type: "percentage",
    default: String(SUBJECT_THRESHOLDS[MINT_RULE].minQuorumPct),
    min: SUBJECT_THRESHOLDS[MINT_RULE].minQuorumPct,
    max: 100,
    unit: "%",
    criticality: "constitutional",
  },
  {
    key: "governance.subject_mint_rule_unity_pct",
    category: "Governance",
    label: "Minting rule changes: unity floor",
    description:
      "The least share of the votes cast for or against that must be in favour before a change to what the village mints carries. 0 leaves it to the structural tier and your own unity setting.",
    type: "percentage",
    default: String(SUBJECT_THRESHOLDS[MINT_RULE].minUnityPct),
    min: SUBJECT_THRESHOLDS[MINT_RULE].minUnityPct,
    max: 100,
    unit: "%",
    criticality: "constitutional",
  },
  /*
   * ── WHOSE WEIGHT THE QUORUM COUNTS (19G, 2026-09-03) ──────────────────────
   *
   * The founder brought voice for other beings from the first day of a village,
   * and 19F made quorum pure token weight. Put together with no third rule, a
   * river holding a share of the Voice sits in every quorum denominator whether
   * or not anybody ever speaks for it, and a handful of quiet seats puts the
   * top tier permanently out of reach with no door.
   *
   * These two dials are the door, and they are arithmetic telling the truth
   * about a bar. No threshold moves, and a village that misses quorum still
   * misses it. Both carry the constitutional tier, because a dial that moves
   * the denominator has the same power over an outcome as one that moves the
   * bar, and `isMetaSetting` in shared/ballotSubjects.ts names both so neither
   * can be tried for a moon at a lower price.
   */
  {
    key: "governance.nonhuman_in_quorum",
    category: "Governance",
    label: "Roles speaking for other beings count toward quorum",
    criticality: "constitutional",
    description:
      "Your village can seat a voice for a being that is not a person: a mountain, a river, the trees, the wolves. A member or a bot holds that role and casts its vote. This says whether the weight on such a role is part of the count that decides whether enough of the village turned up. Off, which is how it ships, leaves that weight out of the count on both sides of the sum, and a vote cast from the role still counts toward agreement. On counts it like any member's, and weight that provably cannot answer drops out of the count instead.",
    type: "boolean",
    default: "false",
  },
  {
    key: "governance.absent_cycles",
    category: "Governance",
    label: "Cycles of silence before a role leaves the count",
    criticality: "constitutional",
    description:
      "When roles speaking for other beings do count toward quorum, this is how many cycles of casting nothing it takes before such a role's weight drops out of the count. A role nobody holds drops out straight away. The weight is always shown beside the people count, so the village can see how much of its Voice is silent. Nothing here changes a threshold: it changes what the threshold is measured against.",
    type: "integer",
    default: "3",
    min: 1,
    max: 24,
    unit: "cycles",
  },

  // ── Tokens: read from Base, governed on Hypha ──────────────────────────────
  {
    key: "tokens.equity_address",
    category: "Tokens",
    label: "Equity token contract address on Base",
    description:
      "The ERC-20 address for the project's equity token. The platform only ever READS this balance to display it: minting, pricing and governance all happen on Hypha. Leave blank until the token is deployed and nothing is shown.",
    type: "text",
    default: "",
  },
  {
    key: "tokens.voice_address",
    category: "Tokens",
    label: "Governance token contract address on Base",
    description:
      "The ERC-20 address for the governance-weight token. Read-only here, exactly like the equity token.",
    type: "text",
    default: "",
  },
  {
    key: "tokens.show_economics_section",
    category: "Tokens",
    label: "Show the economics section",
    description:
      "Displays token balances and Gratitude flows on member profiles. Turn off while the tokens are still being designed so members are not shown empty charts.",
    type: "boolean",
    default: "false",
  },
  {
    key: "tokens.base_rpc_url",
    category: "Tokens",
    label: "Base RPC endpoint",
    description:
      "Where balances are read from. A public endpoint is fine to start; a dedicated one is more reliable under load. If this fails, the platform shows nothing, never a wrong number. Saved under Admin, Integrations, where it is sealed, because a dedicated endpoint carries its key in the address. The host variable BASE_RPC_URL works too.",
    type: "text",
    default: "https://mainnet.base.org",
    withheld: true,
    movedToSecret: "base_rpc_url",
  },

  // ── Hypha (S13): the SINGLE home for the DHO URL. Everything share-like —
  //    governance, voting, equity — happens on Hypha; the platform deep-links
  //    and never rebuilds it. Blank = every Hypha surface hides. ─────────────
  {
    key: "hypha.org_url",
    category: "Hypha",
    label: "Your Hypha DHO address",
    description:
      "The one place this platform sends people for governance, proposals, treasury and membership on Hypha. Every module derives its deep links from this single value; leaving it blank hides every Hypha button, so nobody meets a dead link. Open your space on Hypha and copy the address up to its name: https://app.hypha.earth/en/dho/your-space.",
    type: "text",
    default: "",
  },
  {
    key: "hypha.space_id",
    criticality: "structural",
    category: "Hypha",
    label: "Hypha space id (on-chain)",
    description:
      "The numeric id of your DAO's space on Hypha's Base contracts. Every on-chain proposal your DAO creates is stamped with it. The space's web address carries its name and no number, so look it up on the Hypha Bridge module's page. Fill this in and the governance webhook checks it: a delivery that names a different space is refused, even when its signature is good, because one hub watches Base for many villages off one listener and a routing mistake there arrives correctly signed. A delivery that names no space at all is recorded and an operator is told, and a passed one waits for a person to apply it, so an idle check is never read as a passing one. Left blank, nothing can be checked, so every passed vote waits for a person to apply it (after launch, any member can ask the village to decide it).",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "hypha.treasury_address",
    category: "Hypha",
    label: "DAO treasury address on Base",
    description:
      "The 0x address holding your DAO's treasury on Base. The Hypha Bridge module reads what this address holds of each confirmed token and shows it as a fact about the village. Leave it blank and only total supply is shown. Reading it never moves anything: the platform displays what Base says and links you out to Hypha to act.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "hypha.founder_base_address",
    category: "Hypha",
    label: "Founder Base account address",
    description:
      "The 0x address that created your DAO and issued its first tokens on Base. The Hypha Bridge panel reads it to list every token this account holds, so you can confirm which contract is which: issue yourself even a tiny amount of each token on Hypha first, because an issuance is what puts the contract on chain.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "hypha.link_governance",
    category: "Hypha",
    label: "Override: governance link",
    description: "Only if your DHO's governance page is not at the org root. Blank derives from the DHO address.",
    type: "text",
    default: "",
  },
  {
    key: "hypha.link_proposals",
    category: "Hypha",
    label: "Override: proposals link",
    description: "Only if your DHO's proposals page is not at /agreements. Blank derives from the DHO address.",
    type: "text",
    default: "",
  },
  {
    key: "hypha.link_treasury",
    category: "Hypha",
    label: "Override: treasury link",
    description: "Only if your DHO's treasury page is not at /treasury. Blank derives from the DHO address.",
    type: "text",
    default: "",
  },
  {
    key: "hypha.link_members",
    category: "Hypha",
    label: "Override: members link",
    description: "Only if your DHO's members page is not at /members. Blank derives from the DHO address.",
    type: "text",
    default: "",
  },

  // ── The Hypha bridge (0479): village tokens that go to Hypha and come home.
  //    The mode and the pause close doors outward only. What has already
  //    crossed can always come home (server/lib/hypha/bridge.ts). ────────────
  {
    key: "hypha.bridge_mode",
    category: "Hypha",
    label: "Moving tokens to Hypha",
    description:
      "Whether members may move village tokens to their own wallets on Hypha. Off: nobody can. Shadow: stewards link tokens and wallets and read every figure, and no member can move anything. Live: members can move the tokens the stewards open. Each move waits for a steward's list and a vote on Hypha. Tokens already there can come home whatever this says.",
    type: "choice",
    default: "off",
    ring: "founder",
    choices: [
      { value: "off", label: "Off", hint: "Nobody can move tokens to Hypha." },
      { value: "shadow", label: "Shadow", hint: "Try the steps. Nothing moves." },
      { value: "live", label: "Live", hint: "Members can move the tokens the stewards open." },
    ],
  },
  {
    key: "hypha.bridge_paused",
    category: "Hypha",
    label: "Pause new moves to Hypha",
    description:
      "Stops new moves and new lists at once, for every token. A move that is waiting can still be cancelled, a list already on Hypha still finishes, and tokens can still come home.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },
  {
    key: "hypha.tokens_home",
    category: "Hypha",
    label: "Where a new token lives",
    description:
      "The choice a new credit token starts with while the Hypha module is on: made here and on Hypha, until you say otherwise. Whoever makes the token can choose another. Nothing crosses before the bridge is live. Village: it stays here. Both: it works here, and members may move some to Hypha. Hypha: what members are given is sent on to their own wallets there, and they use it there. A token that already exists keeps the home it has; each one's home is set on the Hypha Bridge module's page.",
    type: "choice",
    default: "both",
    ring: "founder",
    choices: [
      { value: "village", label: "The village", hint: "It stays here." },
      { value: "both", label: "Both", hint: "Here, and on Hypha for whoever moves some." },
      { value: "hypha", label: "Hypha only", hint: "Given here, held and used on Hypha." },
    ],
  },
  {
    key: "hypha.home_notice_days",
    category: "Hypha",
    label: "Notice before a token moves to Hypha",
    description:
      "When a token is set to live on Hypha only, everybody who holds it is told that day. This many days later their balances start going to their own wallets there, and until then it works here as before. 0 tells them and starts at once. A token already on its way keeps the day it was given.",
    type: "integer",
    default: "3",
    min: 0,
    max: 60,
    unit: "days",
    ring: "founder",
  },
  {
    key: "hypha.people",
    category: "Hypha",
    label: "Members link their Hypha accounts",
    description:
      "Whether members may link their own Hypha account on their profile, for a steward to confirm. It is on by itself while tokens or decisions live on Hypha, because both need to know whose account is whose. Turning it off unlinks nobody, and a member can always unlink their own.",
    type: "choice",
    default: "off",
    ring: "founder",
    choices: [
      { value: "off", label: "Off", hint: "Only a steward links accounts." },
      { value: "on", label: "On", hint: "Members ask, and a steward confirms." },
    ],
  },
  {
    key: "hypha.oauth_issuer",
    criticality: "structural",
    category: "Hypha",
    label: "Connect with Hypha: login server",
    description:
      "The address of Hypha's own login server, for the Connect with Hypha button on the profile. Hypha's is https://auth.hypha.earth. The button appears once this, the client id and the resource are all set, and this village has its own address (FRONTEND_URL). Blank means no button.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "hypha.oauth_client_id",
    criticality: "structural",
    category: "Hypha",
    label: "Connect with Hypha: client id",
    description:
      "The name Hypha knows this village by, which Hypha gives you when they register it. It is no secret. Ask for a public client, and give them the return address shown under People on this module's page.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "hypha.oauth_resource",
    criticality: "structural",
    category: "Hypha",
    label: "Connect with Hypha: resource",
    description:
      "What the village asks Hypha to read: the person's own record, once, to learn which wallet is theirs. Hypha's is https://app.hypha.earth/api/v2.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "hypha.decisions_home",
    category: "Hypha",
    label: "Record decisions on Hypha",
    criticality: "structural",
    description:
      "Where a change to the Game's rules is written down once it carries. Village: here, as always. Both: it is decided here, and the stewards also record it as an agreement in your space on Hypha. To hold the vote itself on Hypha, set How village-wide ballots decide to Hypha: that choice covers this one. Starting the Game, handing a power over or back, how votes are counted, agreements, and everything about a person are decided here whatever this says.",
    type: "choice",
    default: "village",
    choices: [
      { value: "village", label: "The village", hint: "Decided here, kept here." },
      { value: "both", label: "Both", hint: "Decided here, recorded on Hypha too." },
    ],
  },
  {
    key: "hypha.decisions_confirm",
    category: "Hypha",
    label: "Changes that wait for Hypha",
    criticality: "structural",
    description:
      "While decisions are recorded in both places, which carried changes wait to take effect until the agreement on Hypha has passed too. Structural means every change above the routine size. A change that waits takes effect at its own time or when Hypha passes it, whichever is later, and never if Hypha ends it without passing it. It is read when a vote here closes. A change that only moves where decisions live never waits, so the village can always come back.",
    type: "choice",
    default: "structural",
    choices: [
      { value: "none", label: "None", hint: "Every change takes effect here. Hypha keeps the record." },
      { value: "structural", label: "The big ones", hint: "Structural and constitutional changes wait." },
      { value: "all", label: "All of them", hint: "Every recorded change waits." },
    ],
  },
  {
    key: "hypha.delivery",
    category: "Hypha",
    label: "Who makes members' moves on Hypha",
    description:
      "People: a steward publishes each list on Hypha and the stewards vote. Automatic: a contract of the village's own makes each move by itself, up to a cap the stewards set on the chain. It cannot be turned to automatic until a token has passed every check under Automatic delivery in the Hypha module. That contract has had no outside review.",
    type: "choice",
    default: "people",
    ring: "founder",
    choices: [
      { value: "people", label: "People", hint: "Each list is voted on." },
      { value: "automatic", label: "Automatic", hint: "The village's own contract makes them, under a cap." },
    ],
  },
  {
    key: "hypha.proposals_address",
    criticality: "structural",
    category: "Hypha",
    label: "Hypha's proposals contract",
    description:
      "The contract the village reads Hypha's proposals from, to check that a proposal is exactly the list a steward made. The default is Hypha's own on Base. Change it only to test on another chain.",
    type: "text",
    default: "0x001bA7a00a259Fb12d7936455e292a60FC2bef14",
    ring: "founder",
  },
  {
    key: "hypha.space_factory_address",
    criticality: "structural",
    category: "Hypha",
    label: "Hypha's spaces contract",
    description:
      "The contract the village asks for a space's own treasury address, where tokens come home to. The default is Hypha's own on Base. Change it only to test on another chain.",
    type: "text",
    default: "0xc8B8454D2F9192FeCAbc2C6F5d88F6434A2a9cd9",
    ring: "founder",
  },
  {
    key: "hypha.token_factory_address",
    criticality: "structural",
    category: "Hypha",
    label: "Hypha's token contract",
    description:
      "The contract that makes Hypha's ordinary tokens. The village asks it whether it made a token before that token is linked, because Hypha's other kinds cannot come home. The default is Hypha's own on Base. Change it only to test on another chain.",
    type: "text",
    default: "0x95A33EC94de2189893884DaD63eAa19f7390144a",
    ring: "founder",
  },
  {
    key: "hypha.agreements_address",
    criticality: "structural",
    category: "Hypha",
    label: "Hypha's agreements contract",
    description:
      "The contract a plain agreement on Hypha calls. The village checks it, so that only an agreement can stand as the record of a decision. The default is Hypha's own on Base. Change it only to test on another chain.",
    type: "text",
    default: "0x83B5d4F555A68126bB302685e67767Bb7a2985F0",
    ring: "founder",
  },
  // The sealed books and the signals (0483): server/lib/hypha/seal.ts and server/lib/hypha/signals.ts.
  {
    key: "hypha.seal",
    category: "Hypha",
    label: "Seal the books at each moon close",
    description:
      "Whether each moon a person has closed is written down once more and closed with one short code, which a steward puts in an agreement on Hypha. Anybody with the file can then check that no row was changed, added or taken out since. Members are written as codes. It moves nothing and closes no moon. Moons closed before it was on are sealed too, oldest first.",
    type: "choice",
    default: "off",
    choices: [
      { value: "off", label: "Off", hint: "Nothing is sealed." },
      { value: "on", label: "On", hint: "Each closed moon is sealed within the hour." },
    ],
    ring: "founder",
  },
  {
    key: "hypha.signals",
    category: "Hypha",
    label: "Tell Hypha what happens here",
    description:
      "Whether the village posts short notes on its space's Signals board on Hypha, which anybody may be able to read. It needs the space's own key from Hypha, kept under Integrations. A note never holds a member's name or an amount. Nothing that happened before it was switched on is sent.",
    type: "choice",
    default: "off",
    choices: [
      { value: "off", label: "Off", hint: "Nothing is posted." },
      { value: "on", label: "On", hint: "What you pick below is posted." },
    ],
    ring: "founder",
  },
  {
    key: "hypha.signal_decisions",
    category: "Hypha",
    label: "Signal: a decision passed",
    description:
      "Posts when the village passes a decision about how it works, once nobody can veto it any more. Decisions about a person or a payment are never posted.",
    type: "boolean",
    default: "true",
    ring: "founder",
  },
  {
    key: "hypha.signal_seasons",
    category: "Hypha",
    label: "Signal: a season opened",
    description:
      "Posts when a new season begins.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },
  {
    key: "hypha.signal_moons",
    category: "Hypha",
    label: "Signal: a moon closed",
    description:
      "Posts when somebody closes a moon. It says that and no figure.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },
  {
    key: "hypha.signal_quests",
    category: "Hypha",
    label: "Signal: a quest opened",
    description:
      "Posts when a quest opens. Its title is left out if it holds a name or a figure.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },

  // ── Tools hub (S15; visible in Admin only while the module is non-off) ────
  {
    key: "tools.click_tracking",
    category: "Tools",
    label: "Count tool opens",
    description:
      "When on, opening a tool records an anonymous-friendly click row (member id attached only for signed-in members) so admins can see which tools the village actually uses. Turning it off records nothing, a village-level privacy choice.",
    type: "boolean",
    default: "true",
  },
  {
    key: "tools.link_check_days",
    category: "Tools",
    label: "Days between automatic link checks",
    description:
      "0 means manual-only: admins run 'Check links now' from the Tools tab. A cadence takes effect once the platform scheduler ships (v3 S16); setting it earlier is harmless and remembered.",
    type: "integer",
    default: "0",
    min: 0,
    max: 90,
    unit: "days",
  },

  // ── Data lifecycle (S18). Every fork inherits this posture — Gate F's
  //    legal scope includes data protection (Costa Rica Law 8968). ──────────
  // ── Sessions & email delivery ─────────────────────────────────────────────
  {
    key: "auth.session_days",
    category: "Accounts & sessions",
    label: "Signed-in session length",
    description:
      "How long a sign-in lasts before the member has to sign in again. Applies to sessions started AFTER a change: existing sessions keep the length they were minted with. Shorter is safer on shared devices; longer is kinder on personal phones.",
    type: "integer",
    default: "30",
    min: 1,
    max: 365,
    unit: "days",
  },
  {
    key: "notify.daily_email_cap",
    category: "Accounts & sessions",
    label: "Most emails one member receives per day",
    description:
      "Over this many notification emails in a rolling 24 hours, further ones stay in-app only (the notification itself is never lost; only the email is skipped). A ceiling on noisy days, not a quota: raise it for a large, busy village.",
    type: "integer",
    default: "20",
    min: 1,
    max: 200,
    unit: "per day",
  },

  // ── Village Comms (0244): the post office and its automations ─────────────
  // Owned by the `comms` module (shared/modules.ts). Four are founder held:
  // retention is a privacy window, the send rate is the provider's limit, and
  // both trackers watch people, which is not a game rule a vote should turn on.
  {
    key: "comms.quiet_start_hour",
    category: "Email and reminders",
    label: "Earliest hour a path email is sent",
    description:
      "Path, welcome and joining emails wait for this hour in the reader's own time zone, or the village's when theirs is unknown. Gathering reminders follow the gathering's own clock and are not held.",
    type: "integer",
    default: "8",
    min: 0,
    max: 23,
    unit: "o'clock",
  },
  {
    key: "comms.quiet_end_hour",
    category: "Email and reminders",
    label: "Latest hour a path email is sent",
    description:
      "From this hour in the reader's own time zone, a path, welcome or joining email waits for the next morning. Keep it later than the earliest hour.",
    type: "integer",
    default: "20",
    min: 1,
    max: 24,
    unit: "o'clock",
  },
  {
    key: "comms.daily_cap",
    category: "Email and reminders",
    label: "Most automated emails one person receives per day",
    description:
      "Counts path emails and letters to one person in a rolling 24 hours. Over it, the next one waits for the following window and is never dropped. Gathering reminders, notices and the emails a person asked for do not count.",
    type: "integer",
    default: "2",
    min: 1,
    max: 20,
    unit: "per day",
  },
  {
    key: "comms.event_reminder_minutes",
    category: "Email and reminders",
    label: "When gathering reminders go out",
    description:
      "Minutes before a gathering starts, separated by commas. The default sends one a day before and one two hours before. Leave it empty to send none, unless a gathering sets its own.",
    type: "text",
    default: "1440,120",
    unit: "minutes before",
  },
  {
    key: "comms.host_nudge_minutes",
    category: "Email and reminders",
    label: "When a host is asked for the recap",
    description:
      "Minutes after a gathering ends before its host is asked to write the recap. Nobody is asked when nobody said yes, or when the recap has already gone.",
    type: "integer",
    default: "60",
    min: 0,
    max: 1440,
    unit: "minutes",
  },
  {
    key: "comms.recap_window_days",
    category: "Email and reminders",
    label: "How long a recap can still be sent",
    description: "Days after a gathering in which its host can still send the recap to the people who said yes.",
    type: "integer",
    default: "3",
    min: 1,
    max: 30,
    unit: "days",
  },
  {
    key: "comms.guests_default",
    category: "Email and reminders",
    label: "Guests may say they are coming",
    description:
      "When on, somebody with no account can say yes to a free public gathering and confirm by email. Each gathering can turn this on or off for itself. Guests need the comms module open to everyone.",
    type: "boolean",
    default: "true",
  },
  {
    key: "comms.time_poll_freeze_hours",
    category: "Email and reminders",
    label: "When a voted time stops moving",
    description:
      "Hours before a gathering in which its time no longer follows the vote. A one-off vote closes this long before its earliest time, and a weekly series never moves an evening this close.",
    type: "integer",
    default: "48",
    min: 0,
    max: 336,
    unit: "hours",
  },
  {
    key: "comms.time_poll_settle_minutes",
    category: "Email and reminders",
    label: "How long a time must lead before the gathering moves",
    description:
      "Minutes a time must lead the vote before the gathering moves to it. Zero follows the vote live, so the time that is winning is the time on the calendar.",
    type: "integer",
    default: "0",
    min: 0,
    max: 1440,
    unit: "minutes",
  },
  {
    key: "comms.letters_per_day",
    category: "Email and reminders",
    label: "Most letters the village sends in a day",
    description: "How many letters can go out in one day. A letter also waits ten minutes after the one before it.",
    type: "integer",
    default: "3",
    min: 1,
    max: 20,
    unit: "per day",
  },
  {
    key: "comms.retention_months",
    category: "Email and reminders",
    label: "How long the record of each email is kept",
    description:
      "Months the record of a sent email, its words included, is kept before it is deleted. Whoever runs the village's email reads those words. The words of essential mail are never kept, and the provider's delivery reports are cleared after 30 days whatever this says.",
    type: "integer",
    default: "18",
    min: 1,
    max: 120,
    unit: "months",
    ring: "founder",
  },
  {
    key: "comms.send_rate_per_second",
    category: "Email and reminders",
    label: "Emails sent per second",
    description:
      "How fast queued emails go out. Keep it at or under what your email provider allows on your plan, or sends are refused and retried later.",
    type: "integer",
    default: "2",
    min: 1,
    max: 50,
    unit: "per second",
    ring: "founder",
  },
  {
    key: "comms.notice_expiry_minutes",
    category: "Email and reminders",
    label: "How long a notification email may wait",
    description:
      "A notification email still unsent this many minutes after it was written is dropped, because a late notice surprises more than a missed one. The notification itself stays in the app.",
    type: "integer",
    default: "120",
    min: 5,
    max: 2880,
    unit: "minutes",
  },
  {
    key: "comms.open_tracking",
    category: "Email and reminders",
    label: "Count when emails are opened",
    description:
      "Off by default. Some mail apps open every email by themselves, so an open count misleads, and counting needs a hidden image in every email.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },
  {
    key: "comms.click_tracking",
    category: "Email and reminders",
    label: "Count which links are clicked",
    description:
      "Off by default. When on, links in automated emails pass through the email provider first so a journey can see what people did next. Links in the emails a person asked for are never rewritten.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },

  // ── Abuse guards: throttles on the public writers ─────────────────────────
  // Per-IP unless stated. These are ceilings on ABUSE, not on members: keep
  // them generous — a whole village behind one NAT shares each IP bucket.
  {
    key: "abuse.register_per_ip_hourly",
    category: "Abuse guards",
    label: "Registrations per IP per hour",
    description:
      "How many account registrations one IP address may attempt per hour. Also bounds how fast an outsider can probe which email addresses belong to members. An onboarding gathering behind one shared connection counts as one IP, so keep this comfortably above the size of a signup circle.",
    type: "integer",
    default: "30",
    min: 1,
    max: 1000,
    unit: "per hour",
  },
  {
    key: "abuse.login_ip_per_quarter_hour",
    category: "Abuse guards",
    label: "Failed logins per IP per 15 minutes",
    description:
      "How many FAILED sign-in attempts one IP address may make per 15 minutes. Successful sign-ins never count. The per-account limit below is the real brute-force bound; this one only caps bulk abuse from a single address, so it can stay loose.",
    type: "integer",
    default: "30",
    min: 1,
    max: 1000,
    unit: "per 15 min",
  },
  {
    key: "abuse.login_account_per_quarter_hour",
    category: "Abuse guards",
    label: "Failed logins per account per 15 minutes",
    description:
      "How many FAILED sign-in attempts any one account may receive per 15 minutes, from all addresses combined: the bound an attacker with many IPs cannot dodge. Successful sign-ins never count. Anyone who knows an address can briefly lock that account out by failing on purpose, so do not set this too low.",
    type: "integer",
    default: "10",
    min: 1,
    max: 100,
    unit: "per 15 min",
  },
  {
    key: "abuse.password_reset_per_ip_hourly",
    category: "Abuse guards",
    label: "Password-reset requests per IP per hour",
    description:
      "How many 'forgot password' requests one IP address may make per hour. Each one can send an email, so this bounds using the village as a mail cannon. A separate per-address limit always applies as well, so one member cannot be mail-bombed from many addresses.",
    type: "integer",
    default: "10",
    min: 1,
    max: 200,
    unit: "per hour",
  },
  {
    key: "abuse.investor_docs_per_ip_hourly",
    category: "Abuse guards",
    label: "Investor-packet requests per IP per hour",
    description:
      "How many investor document requests one IP address may make per hour. Each request stores a lead and emails the packet to the address given, so unthrottled it doubles as a spam cannon. Several genuine investors behind one corporate network share a bucket, so keep this above 1.",
    type: "integer",
    default: "3",
    min: 1,
    max: 100,
    unit: "per hour",
  },
  // The guide's day on the village's key, shared fairly (security audit, 15 Nov
  // 2026; server/lib/assistant.ts and server/routes/villageDocuments.ts read
  // them). Caps fail closed: 0 means no calls, never unlimited.
  {
    key: "assistant.account_day_share_percent",
    category: "Abuse guards",
    label: "Most of the guide's day one account may use",
    description:
      "Each way of asking the guide has its own number of calls a day on the village's key, shared by everyone. This is the most of that one signed-in account may use in a day, so one person asking all day cannot use it up for everybody. Admin tools keep the whole day, and a member who brings their own key pays their own way. 0 means signed-in accounts get no calls on the village's key at all.",
    type: "integer",
    default: "25",
    min: 0,
    max: 100,
    unit: "% of the day",
    ring: "founder",
  },
  {
    key: "assistant.account_day_share_floor",
    category: "Abuse guards",
    label: "Fewest guide calls one account may use in a day",
    description:
      "A floor under the share above, for a way of asking whose whole day is small: one account may always use at least this many calls a day, while the share is above 0. It is never more than that way's whole day. 0 means no floor.",
    type: "integer",
    default: "5",
    min: 0,
    max: 1000,
    unit: "calls a day",
    ring: "founder",
  },
  {
    key: "assistant.anonymous_day_calls",
    category: "Abuse guards",
    label: "Guide calls a day for visitors with no account",
    description:
      "The visitor guide and the application's voice drafts answer people with no account. Together, those people may use this many of the public guide's calls a day, and the rest stay for people who are signed in, so a few visitors cannot use up the day. It is never more than the public guide's whole day. 0 means visitors with no account get no guide calls.",
    type: "integer",
    default: "150",
    min: 0,
    max: 10000,
    unit: "calls a day",
    ring: "founder",
  },
  {
    key: "assistant.anonymous_address_day_calls",
    category: "Abuse guards",
    label: "Guide calls a day for one address with no account",
    description:
      "How many of the visitors' calls above one internet address may use in a day. A household or an office behind one connection counts as one address, so keep it above one conversation's worth. 0 means visitors with no account get no guide calls.",
    type: "integer",
    default: "40",
    min: 0,
    max: 10000,
    unit: "calls a day",
    ring: "founder",
  },
  {
    key: "documents.model_drafts_per_hour",
    category: "Abuse guards",
    label: "Model drafts from a document per account per hour",
    description:
      "How many times one account may ask a model to draft from a document in an hour, on the village's key. A member who brings their own key is not counted. 0 means no model drafts on the village's key; the words-only draft always works.",
    type: "integer",
    default: "6",
    min: 0,
    max: 1000,
    unit: "per hour",
    ring: "founder",
  },
  {
    key: "documents.model_drafts_per_day",
    category: "Abuse guards",
    label: "Model drafts from a document per account per day",
    description:
      "How many times one account may ask a model to draft from a document in a day, on the village's key. A member who brings their own key is not counted. 0 means no model drafts on the village's key; the words-only draft always works.",
    type: "integer",
    default: "12",
    min: 0,
    max: 1000,
    unit: "per day",
    ring: "founder",
  },

  {
    key: "retention.submissions_days",
    category: "Data lifecycle",
    label: "Keep handled form submissions for",
    description:
      "Form submissions carry personal details (names, emails, phone numbers). Once a submission has been handled (any status other than new), it is deleted this many days after it arrived. Unhandled submissions are never swept: an unread message is a commitment, not clutter. 0 keeps everything forever.",
    type: "integer",
    default: "365",
    min: 0,
    max: 3650,
    unit: "days",
  },
  {
    key: "retention.notifications_days",
    category: "Data lifecycle",
    label: "Keep read notifications for",
    description:
      "Read notifications older than this are deleted by the daily sweep. Unread ones stay: they have not done their job yet. 0 keeps everything forever.",
    type: "integer",
    default: "90",
    min: 0,
    max: 3650,
    unit: "days",
  },
  {
    key: "uploads.orphan_grace_days",
    category: "Data lifecycle",
    label: "Leave an unreferenced upload alone for",
    description:
      "The uploads volume holds files from five doors: proposal attachments, brand images, village fonts, investor documents and members' photographs. Admin > Uploaded Files lists the ones no row in the database points at, and this is how long a file is left alone before it can appear on that list. The window protects a picture you have just replaced: swapping an image mints a new address by design, so the old file goes unreferenced the moment the new one lands while every browser and every email already sent still points at it. Nothing is ever removed without somebody pressing the button.",
    type: "integer",
    default: "30",
    min: 1,
    max: 3650,
    unit: "days",
    ring: "founder",
  },

  // ── Call automation ──────────────────────────────────────────────────────
  {
    key: "assistant.synthesis_batch",
    category: "Automation",
    label: "Draft call syntheses in the background at half price",
    description:
      "Recordings that have a transcript and no synthesis are sent to the model in one batch instead of one call at a time. Every token in a batch costs half. Results usually arrive within an hour and can take up to a day, so this suits the recordings nobody is waiting on. The Synthesize button in Admin is unaffected: it still answers straight away at full price, because a person is watching it. Off keeps every synthesis something a person asks for.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },

  // ── Village map (S19-S23; visible in Admin only while the module is non-off) ──
  {
    key: "map.public_structure",
    category: "Village map",
    label: "Show the map's structure to visitors",
    description:
      "When the map module is public, anonymous visitors see circles, role titles and holder counts, never names or faces. Off hides the map from visitors entirely, even at public lifecycle.",
    type: "boolean",
    default: "true",
  },
  {
    key: "map.concierge_enabled",
    category: "Village map",
    label: "Show the coordination concierge",
    description:
      "The 'what do you want to do?' bar that routes a member to the right circle, role or quest. Deterministic matching always runs first; the assistant is only consulted for ambiguous asks, and only when an API key is configured.",
    type: "boolean",
    default: "true",
  },
  {
    key: "map.contact_daily_cap",
    category: "Village map",
    label: "Contact requests a member may send per day",
    description: "The relay's outbound brake. 0 disables the contact relay entirely.",
    type: "integer",
    default: "5",
    min: 0,
    max: 50,
    unit: "messages",
  },
  {
    key: "map.contact_recipient_daily_cap",
    category: "Village map",
    label: "Contact requests one person receives per day",
    description:
      "Protects busy role holders. Once someone's day is full, would-be senders are pointed at the circle's open quests instead.",
    type: "integer",
    default: "3",
    min: 1,
    max: 20,
    unit: "messages",
  },
  {
    key: "map.show_quests",
    category: "Village map",
    label: "Show open quests on the map",
    description: "Open quests orbit their circle as small satellites, capped for legibility.",
    type: "boolean",
    default: "true",
  },
  {
    key: "map.vacant_highlight",
    category: "Village map",
    label: "Highlight openings",
    description: "Openings pulse gently as an open call. Off renders them as plain grey rings.",
    type: "boolean",
    default: "true",
  },
  {
    key: "map.contact_retention_days",
    category: "Village map",
    label: "Keep contact message bodies for",
    description:
      "Relay message bodies are personal correspondence: the daily sweep clears bodies older than this while keeping the contact event itself (who reached whom, when). 0 keeps bodies forever.",
    type: "integer",
    default: "180",
    min: 0,
    max: 3650,
    unit: "days",
  },

  // ── Photographs of a place (0093) ────────────────────────────────────────
  //
  // Five dials, all of them read. A village decides how many pictures its map
  // holds, how big each one may be, how fast one member may fill it, when the
  // village's own reports take a picture down on their own, and how long a
  // removed photograph's record is kept before it is forgotten.
  {
    key: "map.photo_max_mb",
    category: "Village map",
    label: "Largest photograph a member may upload",
    description:
      "Measured on the file that arrives. The browser shrinks a picture to WebP before it is sent, so a phone photo usually lands far under this; the ceiling is what stops an untouched original from spending the whole volume. At 1 the pipeline still accepts a prepared phone photo. At 25 one picture can cost 25 MB of the uploads volume, and /health reports what the photographs are using.",
    type: "integer",
    default: "8",
    min: 1,
    max: 25,
    unit: "MB",
    ring: "founder",
  },
  {
    key: "map.photos_per_place",
    category: "Village map",
    label: "Photographs one place may hold",
    description:
      "Counts the pictures currently on a place, so a takedown frees a slot. 0 means no place accepts a photograph and the upload control is gone from every gallery. At 500 one place can hold five hundred pictures and its gallery pages through them.",
    type: "integer",
    default: "60",
    min: 0,
    max: 500,
    unit: "photos",
  },
  {
    key: "map.photos_per_member_daily",
    category: "Village map",
    label: "Photographs one member may add per day",
    description:
      "Counted across every place over the last 24 hours. 0 closes contribution for everyone, whatever their stage or role. At 200 one member can add two hundred pictures in a day.",
    type: "integer",
    default: "12",
    min: 0,
    max: 200,
    unit: "photos",
  },
  {
    key: "map.photo_report_hide_threshold",
    category: "Village map",
    label: "Reports that hide a photograph on their own",
    description:
      "Distinct members flagging one picture. Once this many have, it leaves the gallery and waits for a curator, who can put it back. 0 means the village's reports never hide anything by themselves and a curator acts on every one. A person asking for a photograph OF THEMSELVES to come down is a different act and never waits for this number: one is always enough.",
    type: "integer",
    default: "3",
    min: 0,
    max: 50,
    unit: "reports",
  },
  {
    key: "map.photo_tombstone_days",
    category: "Village map",
    label: "Keep the record of a removed photograph for",
    description:
      "A photograph taken down loses its file immediately. What stays is the record of the takedown, so a curator can still see what they decided and which report it answered. The daily sweep forgets that record after this many days. 0 keeps it forever.",
    type: "integer",
    default: "180",
    min: 0,
    max: 3650,
    unit: "days",
    ring: "founder",
  },

  /*
   * ── The village's people (R57) ─────────────────────────────────────────
   *
   * Deliberately NOT in the map module's `variableKeys`. The pages this
   * governs are `/team`, `/roles` and `/circles`, which are plain routes with
   * no module gate, and `/api/org` answers with the map module OFF (there is
   * a test for exactly that). A dial hidden behind a module the village never
   * enabled would be a dial they could not find.
   *
   * FOUNDER-HELD, unlike its sibling `map.public_structure`, which is Ring 2.
   * That one publishes STRUCTURE and says in its own description that it
   * never publishes names or faces. This one publishes the names of real
   * people who did not vote on the question, which is the same reason EXIF
   * stripping and a subject's right to remove their photo sit outside the
   * village's dials. A founder can be asked; a proposal cannot be un-passed
   * for the person it named.
   */
  {
    key: "org.public_people",
    category: "The village's people",
    label: "Show who holds each role to visitors",
    description:
      "On, anyone can read the first names of the people holding each role on the Team, Roles and Circles pages, and a visitor reads members by first name elsewhere. Off, a visitor who is not signed in reads no member's name, handle, address or portrait on any page: the pulse, the decisions, profiles and role cards included. Signed-in members whose role or badge grants map.viewPeople still read who holds each role, and a visitor still sees every circle, every role, and how many of them are filled. This is the secret society setting. It moves names only: the shape of the village stays public at both settings.",
    type: "boolean",
    default: "true",
    ring: "founder",
  },
  {
    key: "entrance.required",
    category: "The village's people",
    label: "Ask visitors for their name and email before the portal",
    description:
      "On, a visitor who is not signed in meets one calm screen before the roles, the game, the quests, the circles and the map: their name and email, a WhatsApp number and a website or social link if they want, a box to tick for updates, and a check that they are a person. Their device is remembered for 90 days. The public pages stay open to everyone, and signed-in members never see the screen. Admin, Portal visitors lists everyone who entered, with a CSV. Off, everything that was public stays public.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },
  {
    // The investor gate (the lead, 27 Nov 2026): server/routes/investorAccess.ts.
    key: "investors.gate",
    category: "The village's people",
    label: "Keep the investor page for the investors you accept",
    description:
      "On, the investor page shows a reader only a short welcome and an interest form: a name and an email, and optional questions about how they invest. Its summary, terms, questions and packet stay hidden, and the server refuses them too. Each form arrives in Admin, Form Submissions, as Investor Interest. Accepting one opens the whole page for that person, by their account or by the address they confirmed at the entrance. Declining keeps it closed. Off, the investor page is open to everyone.",
    type: "boolean",
    default: "false",
    ring: "founder",
  },
  {
    key: "entrance.turnstile_site_key",
    category: "The village's people",
    label: "Portal entrance: Turnstile site key",
    description:
      "The public half of a Cloudflare Turnstile widget, which checks that a visitor at the portal entrance is a person. It works only together with its secret, typed under Admin, Integrations. Blank, or without the secret, the entrance uses its simpler check: a hidden field, a minimum time on the form and a limit per connection.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "entrance.brevo_list_id",
    category: "The village's people",
    label: "Portal entrance: Brevo list",
    description:
      "The number of the Brevo list that portal visitors join when they answer Yes to keeping in touch. It works only together with the Brevo key, typed under Admin, Integrations. 0 means nobody is sent to Brevo, and the visitors stay on the Portal visitors list in Admin. Joining the list sends no email by itself; a welcome goes out only if the list has one set up inside Brevo.",
    type: "integer",
    default: "0",
    min: 0,
    max: 100000000,
    ring: "founder",
  },
  {
    key: "entrance.privacy_contact",
    category: "The village's people",
    label: "Portal entrance: who to write to about what is kept",
    description:
      "The email address the entrance's privacy line names, for a visitor who wants to see what is kept about them or have it deleted. Leave it blank to name the village's contact address.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "entrance.background_video",
    category: "The village's people",
    label: "Portal entrance: background video",
    description:
      "A video that plays, muted and looping, behind the entrance card. An address that starts with https://, or a file of this site such as /uploads/gate.mp4; mp4 plays in every browser. Leave it blank for the plain background. Visitors who ask their device for less motion see the still image below instead.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "entrance.background_video_mobile",
    category: "The village's people",
    label: "Portal entrance: background video on phones",
    description:
      "A smaller copy of the background video for screens 768 pixels wide or less, so a phone downloads less. Leave it blank to use the main video on phones too.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "entrance.background_poster",
    category: "The village's people",
    label: "Portal entrance: background still image",
    description:
      "The still image shown while the background video loads, and in its place for visitors who ask for less motion. An address that starts with https://, or a file of this site. Leave it blank for none.",
    type: "text",
    default: "",
    ring: "founder",
  },
  {
    key: "entrance.look_minutes",
    category: "The village's people",
    label: "Portal entrance: minutes to look around before the code",
    description:
      "While the village can send email, entering the portal sends a 6-digit code to the visitor's address, and they go straight in. They can look around for this many minutes, or until they open the number of pages below, whichever comes first. The next page they open asks for the code. The step never covers a page they are reading.",
    type: "integer",
    default: "3",
    min: 1,
    max: 60,
    ring: "founder",
  },
  {
    key: "entrance.look_pages",
    category: "The village's people",
    label: "Portal entrance: pages to look at before the code",
    description:
      "How many pages a visitor can open after entering, before the next one asks for the 6-digit code we sent them. Works together with the minutes above: whichever runs out first.",
    type: "integer",
    default: "3",
    min: 1,
    max: 50,
    ring: "founder",
  },
  {
    key: "entrance.views_keep_days",
    category: "The village's people",
    label: "Portal entrance: keep the pages visitors opened for",
    description:
      "How many days the list of pages each portal visitor opened is kept, shown under Admin, Portal visitors. Older page views are deleted once a day. The visitor's name and email are kept until somebody asks for them to be forgotten; this setting covers only the pages.",
    type: "integer",
    default: "365",
    min: 1,
    max: 3650,
    ring: "founder",
  },
  {
    key: "org.consent_after_interviews",
    category: "The village's people",
    label: "Ask the circle to consent after the conversations",
    description:
      "Off, the circle is asked to consent the moment an applicant confirms their address. On, the circle is only told an application arrived, and the consent round opens once every conversation a role names has been scored, so the circle weighs the whole picture. Roles that name no interviewers are asked at once either way. Nobody's score is shown to the circle's ask or to the applicant.",
    type: "boolean",
    default: "false",
  },
  {
    // The lead, 8 Dec 2026: a neutral, factual note on each application for the people reviewing it, in place of any
    // AI vote (shared/applicantNote.ts). It ships off; a person turns it on after the privacy review.
    key: "gate.ai_note",
    category: "The village's people",
    label: "A factual AI note on each application, for the people reviewing",
    criticality: "structural",
    description:
      "On, the people reviewing an application see a short factual note beside it: what the applicant wrote against the role card's requirements, each marked stated, not stated or unclear, what is missing, questions to ask in the conversation, and the same facts for everyone proposing for that role, in the order they arrived. It never votes, scores, ranks or recommends, and it reads only the application's own words, never a photo, a link, a voice or anybody's vote. Applicants never see it. Off, no note is written and none is shown.",
    type: "boolean",
    default: "false",
  },
  {
    // The lead, 1 Dec 2026: the role proposal form's one tick for the village's letters (shared/proposalLettersYes.ts).
    key: "proposals.letters_tick",
    category: "The village's people",
    label: "The words of the letters tick on the role proposal form",
    description:
      "The role proposal form and Start a conversation carry one tick, unticked until the applicant ticks it, that says yes to the village's letters. These are its words. A tick records a yes to letters for that address once the address is confirmed, with these words and when; no tick records nothing and never stops a proposal going. Left as it is, the form shows the platform's words in the reader's language. Words you write here are shown as you wrote them, in every language.",
    type: "text",
    default: "Yes, send me news and invitations from the village, like open calls and gatherings. I can stop any time.",
  },
  {
    key: "org.onboarding_role",
    category: "The village's people",
    label: "The role that sends first replies to applicants",
    description:
      "The role whose holders are reminded to send each applicant a first reply within 3 business days, and are told when an application has not moved for ten days. Paste the role id from the org chart. Leave it empty and the admins are told instead. Reminders only: nothing here adopts or declines anybody.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    key: "org.community_role",
    category: "The village's people",
    label: "The role that decides applicants beside the welcoming role",
    description:
      "The role whose holders decide each applicant together with the people holding the role that sends first replies: they read the application in full, move it through its steps, and adopt or decline it, until the village is handed the power to place people in roles, when its vote decides. The desk's settings and links, letter drafts, role cards and the first reply stay with the role that sends first replies. Paste the role id from the org chart. Leave it empty and nobody decides through this setting.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    key: "org.reference_followup_role",
    category: "The village's people",
    label: "The role that follows up with an applicant's references",
    description:
      "When a shortlisted applicant sends their references, each one is given to this role first: its holders read how to reach the reference and write their follow-up notes. The team can then give any reference to another role or member, whoever is most aligned with that person. Usually the role that holds human relations and operations. Paste the role id from the org chart. Leave it empty and each reference waits for the team to pick who follows up.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    key: "org.final_call_role",
    category: "The village's people",
    label: "The role that makes the final call on an applicant",
    description:
      "The role whose holders read everything gathered for an applicant (the reference follow-ups and every conversation's scorecard), hold the final conversation and then make the call. The adoption or decline itself goes through the usual doors, so this role should also carry the power to place people in roles. Paste the role id from the org chart. Leave it empty and the holders of that power make the final call.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    key: "org.role_short_labels",
    category: "The village's people",
    label: "Short role names on an applicant's booking buttons",
    description:
      "What an applicant's booking button calls each role, one role per line as role-id = Label (for example ops-role = Ops). The button then reads Book with Ops, and never names a person. A role with no line here reads its full name. Paste each role id from the org chart.",
    type: "text",
    default: "",
  },
  {
    key: "org.reference_questions",
    category: "The village's people",
    label: "The standard questions for a reference's follow-up",
    description: "The questions that open in the notes box of whoever follows a reference up, the same for everyone, one per line. The notes stay with the team; the applicant only ever sees whether each reference was reached.",
    type: "text",
    default: "How do you know them, and for how long?\nWhat are they great at?\nWhere might they need support?\nWould you work with them again? Why?\nAnything else we should know?",
  },
  {
    key: "org.nudge_book_days",
    category: "The village's people",
    label: "Days before an applicant is reminded to book a conversation",
    description: "A conversation still open this many days after the applicant could first book it sends them one gentle reminder, with its link. Once per conversation. A reminder never moves the application.",
    type: "integer",
    default: "3",
    min: 1,
    max: 60,
    unit: "days",
  },
  {
    key: "org.nudge_step_days",
    category: "The village's people",
    label: "Days before the team is reminded of a step that waits",
    description: "A conversation not yet written up, or a reference not yet followed up, this many days on gives the role up next one heads-up on the bell. Once per step. It never moves the application.",
    type: "integer",
    default: "3",
    min: 1,
    max: 60,
    unit: "days",
  },
  {
    key: "org.agreement_step_days",
    category: "The village's people",
    label: "Days the step with the anchor circle usually takes",
    description: "How long the step with the anchor circle usually takes, from the day a proposal is sent to it, counter-offer included. The applicant's letter and their page say \"usually takes up to\" this many days. It only sets those words: it moves nothing and closes nothing.",
    type: "integer",
    default: "7",
    min: 1,
    max: 60,
    unit: "days",
  },
  {
    key: "org.close_warning_days",
    category: "The village's people",
    label: "Days after arrival when the team is warned a proposal will close",
    description: "An application nobody has decided this many days after it arrived warns the people who place roles, once, before it closes on its own at the days set below. With a role's application deadline, the days count from when its review window opens. It never moves the application.",
    type: "integer",
    default: "75",
    min: 1,
    max: 365,
    unit: "days",
  },
  {
    key: "org.all_hands_day",
    category: "The village's people",
    label: "The all-hands meeting's day",
    description:
      "The weekday of the village's all-hands meeting, in English (Monday, Tuesday and so on). A newly accepted applicant starts on this day: the first one after their proposal is accepted that falls on or after the next season begins, unless Ops directed a start now. The start letter invites them to the meeting that day.",
    type: "text",
    default: "Monday",
  },
  {
    key: "org.all_hands_time",
    category: "The village's people",
    label: "The all-hands meeting's time",
    description: "The meeting's start time, as 24-hour clock time in the zone below (for example 12:00). The start letter says it with the zone.",
    type: "text",
    default: "12:00",
  },
  {
    key: "org.all_hands_timezone",
    category: "The village's people",
    label: "The all-hands meeting's time zone",
    description: "The time zone the meeting's time is in, as its standard name (for example America/Costa_Rica). The letter says it as Costa Rica time.",
    type: "text",
    default: "America/Costa_Rica",
  },
  {
    key: "org.all_hands_link",
    category: "The village's people",
    label: "The all-hands meeting's video link",
    description: "The video call a new member joins for the all-hands. Leave it empty and the start letter names the meeting without a link.",
    type: "text",
    default: "",
  },
  {
    key: "org.application_close_days",
    category: "The village's people",
    label: "Days before an undecided proposal closes",
    description:
      "An application nobody has decided this many days after it arrived is closed, and the applicant gets one letter saying so (the lead, 27 Nov 2026: yes close in 90 days). When a role it applies for sets the day applications close, the days count from when its review window opens, a week after that day. It is the only step in an application that happens without a person. An application that was adopted, declined or withdrawn is never touched.",
    type: "integer",
    default: "90",
    min: 30,
    max: 365,
    unit: "days",
  },
  {
    key: "org.applicant_reply_days",
    category: "The village's people",
    label: "Longest reply in days a proposer was ever promised (a floor for the moon cycles)",
    description:
      "Nobody is told a number of days any more (the lead, 24 Nov 2026): every proposer, an applicant included, is told they will hear back within the moon cycles set below. This number is kept so a village that once promised a long wait is never made to promise a shorter one: the moon cycles said are never fewer than these days, rounded up to whole cycles (45 days reads as two). The default 7 sits inside one cycle and changes nothing. The reminder to the role that sends first replies runs on its own clock (3 business days) and is not changed by this.",
    type: "integer",
    default: "7",
    min: 1,
    max: 60,
    unit: "days",
  },

  {
    key: "org.reply_window_moons",
    category: "The village's people",
    label: "Moon cycles we tell a proposer they will hear back within",
    description:
      "What a person is told once they have sent an application, a venture, a partnership or a quest idea: on the thank-you page, in the confirmation and update letters, in the application's steps and on its status page, that they will hear back within this many moon cycles. Nothing before they send promises a reply. It is a promise to the person, so set what the people who reply can keep. It never reads fewer cycles than the days above, rounded up.",
    type: "integer",
    default: "1",
    min: 1,
    max: 6,
    unit: "moons",
  },
  {
    key: "org.partnerships_role",
    category: "The village's people",
    label: "The role that answers partner proposals",
    description:
      "The role whose holders receive each proposal sent through Become a partner, by email: someone who already runs a project or business and would like to work with the village. Usually the role that holds partnerships. Paste the role id from the org chart. Leave it empty and partner proposals go to the business inbox in the email settings.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    key: "org.voice_clips_max",
    category: "The village's people",
    label: "Voice clips an applicant may record beside their answers",
    description:
      "On the public role application, each written answer has a small record button so the applicant can say that answer out loud, and record again to add another clip. This is how many such clips one application may carry in all, beside the main voice note. Each runs up to 5 minutes. They are kept only when the applicant ticks that the people who decide may listen, and go 90 days after the decision. 0 turns the clip buttons off.",
    type: "integer",
    // Doubled by the lead, 19 Nov 2026: shared/applyLimits.ts CLIPS_DEFAULT and CLIPS_CEILING, held equal by applyLimits.test.ts.
    default: "24",
    min: 0,
    max: 48,
    unit: "clips",
  },
  {
    key: "org.voice_clip_seconds",
    category: "The village's people",
    label: "Longest voice clip outside the role proposal",
    description:
      "How long one voice clip may run on a page other than the public role application, where every clip runs up to 5 minutes because a person from the team listens to each one. No other page records voice clips yet, so today this changes nothing.",
    type: "integer",
    // 3 minutes (the lead, 28 Nov 2026): shared/applyLimits.ts CLIP_SECONDS_DEFAULT, held equal by applyLimits.test.ts.
    // The role application does not read it: its clips run APPLICATION_CLIP_SECONDS, the take's 5 minutes.
    default: "180",
    min: 10,
    max: 180,
    unit: "seconds",
  },
  // DICTATION IN ANY BOX (Rye, 30 Nov 2026: "do what you need to do to get this working in every place we show a
  // transcription ability"). The member's door, shared/voiceTranscribe.ts VOICE_DICTATE_PATH; defaults there, the same
  // size as an applicant's clips. 0 means zero (caps fail closed): the door then says it is off and the voice button
  // falls back to the browser's own speech service.
  {
    key: "org.voice_dictation_per_hour",
    category: "The village's people",
    label: "Spoken recordings one member may have written down in an hour",
    description:
      "Every text box has a voice button. Where the village writes recordings down (Integrations, voice transcription), a signed-in member's recording goes to the transcription service and the words come back to the box; nothing is kept. This is how many recordings one member may have written down in an hour. 0 turns the service off for members, and the voice button uses the browser's own speech service instead.",
    type: "integer",
    default: "20",
    min: 0,
    max: 200,
    unit: "recordings",
  },
  {
    key: "org.voice_dictation_per_person_day",
    category: "The village's people",
    label: "Spoken recordings one member may have written down in a day",
    description:
      "The same as the hourly count, over a day. Each recording is at most 5 minutes. 0 turns the service off for members.",
    type: "integer",
    default: "40",
    min: 0,
    max: 1000,
    unit: "recordings",
  },
  {
    key: "org.voice_dictation_per_day",
    category: "The village's people",
    label: "Spoken recordings written down for all members in a day",
    description:
      "A ceiling for the whole village in a day, counted apart from applicants' recordings, so members' dictation never uses up an application's. With the server's own transcription this costs nothing per use; with a paid service it caps the bill. 0 turns the service off for members.",
    type: "integer",
    default: "200",
    min: 0,
    max: 5000,
    unit: "recordings",
  },
  {
    key: "org.review_before_conversations",
    category: "The village's people",
    label: "Review each proposal before the conversations",
    description:
      "On, an application waits for our review once its address confirms: a holder of the power to place people in roles invites the applicant to the conversations, in the order the role names them, or sends the not-invited letter, which thanks them and points to open ways to stay close. The first conversation opens only with the invitation, and the circle is asked to consent once the conversations are written up. Off, the first conversation opens as the address confirms. An application keeps the setting it confirmed under.",
    type: "boolean",
    default: "false",
  },
  {
    key: "characters.forge_style",
    category: "Progression",
    label: "The style for portraits drawn for members",
    description:
      "How a portrait drawn for a member should look, in a few sentences: the medium, the light, the palette and anything to leave out. A portrait provider puts these words before its own. Only the first 1500 characters are used. Leave it empty and a provider draws in its own neutral style. Members who upload their own picture are not affected.",
    type: "longtext",
    default: "",
  },
  {
    key: "guide.voice",
    category: "Companions",
    label: "How your guide speaks",
    description:
      "A few sentences on how the village guide should sound: plain or formal, brief or warm, the words it uses and the ones it avoids. The guide reads them before it answers someone shaping a proposal or a role card. They change its tone and wording only; the platform's own rules always hold. Only the first 1000 characters are used. Leave it empty and the guide keeps its platform voice: warm, encouraging, concrete, unhurried.",
    type: "longtext",
    default: "",
  },
  {
    key: "org.letter_team",
    category: "The village's people",
    label: "The team that signs letters to applicants",
    description:
      "The sign-off on the letters an applicant or a person asking to join reads, such as \"The Human Operations team\". A team, never a person's name. Leave it empty and the letters are signed by the village's own team.",
    type: "text",
    default: "",
  },
  {
    key: "org.stay_close_name",
    category: "The village's people",
    label: "The way to stay close, named in the not-invited letter",
    description:
      "The name of the village's open way in for someone not invited to a role, such as its supporters' circle. The not-invited letter and the status page point to it first, then to quests and events. Leave it empty and they point to quests and events only.",
    type: "text",
    default: "",
  },
  {
    key: "org.stay_close_link",
    category: "The village's people",
    label: "Where the way to stay close is",
    description:
      "A page of this site, such as /resident, or an https address. Used only when the way to stay close has a name.",
    type: "text",
    default: "",
  },
  {
    key: "org.letter_gathering",
    category: "The village's people",
    label: "A gathering to invite people to",
    description:
      "The gathering the not-invited and declined letters invite people to, said after \"Join\", such as \"our weekly Wednesday potluck\". Leave it empty and the letters say \"Come to one of our events\".",
    type: "text",
    default: "",
  },
  {
    key: "org.letter_events_link",
    category: "The village's people",
    label: "Where the letters point for events",
    description:
      "An https address the not-invited and declined letters give for events, such as the village's own events page on another site. Leave it empty and they point to this site's events page while it is public.",
    type: "text",
    default: "",
  },
  {
    key: "org.sync_starts_unlisted",
    category: "The village's people",
    label: "Roles accepted from a sync start unlisted",
    description:
      "On, a role that arrives from a sync and is accepted starts unlisted: holders, stewards and admins see it, and no visitor or member browsing the village does. A steward lists it once its card is ready. Off, an accepted role is listed at once.",
    type: "boolean",
    default: "false",
  },
  {
    key: "org.default_track",
    category: "The village's people",
    label: "The track a role without one reads as",
    description:
      "What a role whose card names no track reads as: contractor, volunteer, employee or ai. A village whose roles are all moon-to-moon contracts, paid for the tasks delivered and invoiced at the End of Moon, writes contractor. Leave it empty and a role with no track shows none, as before. A role's own track always wins.",
    type: "text",
    default: "",
  },
  {
    key: "org.apply_needs_complete_card",
    category: "The village's people",
    label: "A role needs a complete card before anyone can apply",
    description:
      "On, a role whose card is not complete shows \"Being written\" in place of Apply, and the open form leaves it out. A card is complete when its aim, what it decides on, what it answers for, commitment, track, reward type, term, a village goal, selection criteria and interviewing roles are written, and, for a paid role, a pay range is on offer. Off, Apply shows on every open role as before.",
    type: "boolean",
    default: "false",
  },
  {
    key: "org.first_conversation_role",
    category: "The village's people",
    label: "The role that holds first conversations",
    description:
      "The role whose holders hold the first conversation with somebody who applies for a role. The card names it as the first step, and its booking link is where the first conversation is booked. Leave it empty and the card names no first step. Paste the role id from the org chart.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    key: "org.paid_consent_circle",
    category: "The village's people",
    label: "The circle that consents paid roles",
    description:
      "The circle whose consent a paid role needs before anybody is seated in it. The card names it when the role is paid. Leave it empty and the card names no consenting circle. Paste the circle id from the org chart.",
    type: "text",
    default: "",
  },
  // A circle consents between meetings (shared/circleConsent.ts, docs/CIRCLE_CONSENT_DESIGN.md).
  {
    key: "consent.trial",
    category: "Governance",
    label: "Consent between meetings runs as a trial",
    description:
      "On, proposals sent to the anchor circle for consent run in full (asks, notices, tasks, answers, results) and every page and record says nothing binds yet. Off, the results are the circle's decisions. Switch it off when the circle is ready.",
    type: "boolean",
    default: "true",
  },
  {
    key: "consent.window_hours",
    category: "Governance",
    label: "Hours the anchor circle has to answer a proposal",
    description:
      "How long a proposal sent for consent stays open. Asking for a call pauses it; an amendment starts it again. Silence counts as consent only for a person the message reached, and never on a proposal tagged as needing a clear yes.",
    type: "integer",
    default: "48",
    unit: "hours",
    min: 1,
    max: 336,
  },
  {
    key: ROLE_PROPOSAL_CONSENT_ROLES_KEY,
    category: "Governance",
    label: "The roles that consent to a member's role proposal",
    // Moving it changes who decides on a seating, which is not a routine tune.
    criticality: "structural",
    description:
      "The roles whose holders are asked to consent or object when a member submits a role proposal for next season. Paste role ids from the org chart, separated by commas, or write anchor for every role seated in the anchor circle. A person holding several of them is asked once, and the member who proposes is never asked about their own proposal. Leave it empty and the holders of the circles the proposed roles sit in are asked. A holder of the power to place people in roles still records the adoption.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    key: ROLE_PROPOSAL_MIN_CONSENTS_KEY,
    category: "Governance",
    label: "The fewest yeses that consent a member's role proposal",
    criticality: "structural",
    description:
      "Set above 0, a member's role proposal is consented the moment this many of the people asked have said yes and nobody has objected. Any objection blocks it, silence never counts, and answers stay open until it is decided. 0 keeps the platform's rule: everyone asked says yes, or the 2 business days pass with no objection and at least one yes.",
    type: "integer",
    default: "0",
    unit: "yeses",
    min: 0,
    max: 20,
  },
  {
    key: ROLE_PROPOSAL_ADVISE_ROLES_KEY,
    category: "Governance",
    label: "The roles that advise on a member's role proposal",
    criticality: "structural",
    description:
      "The roles whose holders are sent a submitted role proposal to read and advise on. Advice is a comment the circle and the member read; it never counts toward consent and never blocks. Paste role ids from the org chart, separated by commas. A holder of a consenting role consents instead. Leave it empty and nobody is sent a proposal to advise on.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    key: "consent.daily_digest",
    category: "Governance",
    label: "A daily notice of the proposals waiting on a member's answer",
    description:
      "On, a member with proposals still waiting on their answer gets one notice a day listing them. Off, they get the first notice only.",
    type: "boolean",
    default: "false",
  },
  {
    key: "org.ccos_terms",
    category: "The village's people",
    label: "Show the CCOS term on circle and role card headings",
    description:
      "Each heading on a circle card, and on each role in full on a player's card, is plain words, like \"What we look after\" or \"What I can decide on my own\". On, hovering or tapping a heading also shows the matching heading in the CCOS Circle Charter or Role Card, like \"CCOS: Domains\", for a village that writes its charters and roles with it. Off keeps the plain headings and shows no term.",
    type: "boolean",
    default: "true",
  },
  {
    key: CONFLICT_INTRO_KEY,
    category: "The village's people",
    label: "How we see conflict, before the conflict steps",
    description:
      "The paragraph above the conflict steps on /roles and /governance, under How we evolve through conflict: how this village sees conflict, in its own words. Empty, the steps show with no paragraph above them.",
    type: "longtext",
    default: CONFLICT_INTRO_DEFAULT,
  },
  {
    key: "org.founding_team",
    category: "The village's people",
    label: "Feature the founding team on the Roles page",
    description:
      "On, the top of the Roles and Circles page is a quiet \"Join the founding team\" section: the paid founding roles the village is hiring for, each with its full card and one Apply act. The roles are the ones written in \"The founding team's roles\". Off, the page opens on the roles and circles as before.",
    type: "boolean",
    default: "false",
  },
  {
    key: "org.founding_team_roles",
    category: "The village's people",
    label: "The founding team's roles",
    description:
      "The roles the founding team section features, in the order they show: paste each role id from the org chart, separated by commas or new lines. A role that is unlisted, ended or held as an example is left out of the section. Empty, the section shows nothing.",
    type: "text",
    valueKind: "roleIds",
    default: "",
  },
  {
    key: "org.show_pay_ranges",
    category: "The village's people",
    label: "Show pay ranges on role cards",
    description:
      "Off, no role card shows a pay range or an amount to visitors or members, whatever a role's terms hold: a card shows how pay works (its shares) instead. On, an open listed role whose terms name a pay range shows that range on its card to everyone. People who hold the power to read terms still read the full terms either way. A role card can choose for itself in the role editor, under Who sees the listed price: everyone, or only the people who edit the card. That choice holds on the card, the founding team and the application form.",
    type: "boolean",
    default: "false",
  },
  {
    key: "org.pay_split_amounts",
    category: "The village's people",
    label: "Show each reward share as its own amount",
    description:
      "Off, a role card with a listed price shows it as one figure for the full role. On, the card names each share of that figure as its own amount, worked out from the role's shares, such as up to $4,000 in cash and $6,000 in equity a month. A role card can choose for itself in the role editor, under How the listed price reads. Who sees the figure at all is still decided by Show pay ranges on role cards and the card's own choice.",
    type: "boolean",
    default: "false",
  },
  {
    // Rye, 14 Nov 2026: "paid on what we truly accomplished". The flag asks a
    // person to look; it never moves money (shared/accomplishedReview.ts).
    key: "moon_review.far_off_pct",
    category: "The founding team",
    label: "When a moon counts as far from what was agreed",
    description:
      "At the End of Moon review, each member's invoice shows what was agreed (their pay and their moon goals) beside what they delivered (goals done, and every task done, including tasks outside their roles). When the two are this far apart, the review flags it for the Treasurer: goal progress below 100 minus this percent, or this percent or more of the tasks done outside the member's roles. At the default of 25, that is goal progress under 75%, or a quarter of the work outside their roles, about one week in a four-week moon. The flag changes no pay. The Treasurer may propose a different amount with a reason, the member can reply, and nothing pays until the Treasurer confirms. Works with: the Treasurer's role, which holds the power to pay.",
    type: "integer",
    default: "25",
    min: 5,
    max: 100,
    unit: "%",
  },
  {
    key: "org.pay_shape",
    category: "The founding team",
    label: "How compensation works, on every role card",
    description:
      "The shape of the pay every role card shows under \"How compensation works\", as shares of the whole, never an amount: write each share's name and percent, separated by commas, like Cash 60, Equity 40, Credits 0. The shares add up to 100 or less, and a share at 0 still shows, as 0%. A role whose card writes its own shares shows those instead. Empty, cards show no pay shape.",
    type: "text",
    default: "",
  },
  {
    key: "org.pay_shape_at_risk",
    category: "The founding team",
    label: "The at-risk line under the pay shape",
    description:
      "One line under the shares on every role card, in the village's words, saying which part of the pay depends on what the village raises or earns. No amounts. Empty, no line.",
    type: "text",
    default: "",
  },
  {
    key: "org.pay_shape_note",
    category: "The founding team",
    label: "The note under the pay shape",
    description:
      "The last line under the pay shape on every role card. When a card lists a price, its footnote already says the first moon starts lower and that equity and credit terms are subject to legal review, and this note is added after it, so write only what the footnote does not say. No amounts. A role's card may write its own. A note that starts with * puts a matching * after the card's total compensation line, so it reads as that line's fine print. Empty, no note.",
    type: "text",
    default: "",
  },

  // ── The founding team (Phase A, 11 Nov 2026) ─────────────────────────────
  //
  // The application for a listed role (/propose-a-role) reads its own village
  // words from here (shared/foundingApplication.ts): the ways to get to know
  // us and the first cycle. The pay shape it shows is the role cards' own
  // setting (`org.pay_shape` and its two lines), so the two never disagree.
  {
    key: "org.founding_know_us",
    category: "The founding team",
    label: "Ways to get to know us before applying",
    description:
      "The first step of the application lists these, one per line, and the applicant ticks the ones they have done. The step never stops anyone applying. Up to 24 lines.",
    type: "longtext",
    default: "Join a community call\nVisit the land\nShare a meal with us",
  },
  {
    key: "org.founding_know_us_note",
    category: "The founding team",
    label: "The note while a way to get to know us is not ticked",
    description: "Shown on the first step of the application whenever a way is not ticked yet. It encourages, and the applicant can always continue.",
    type: "longtext",
    default:
      "We encourage you to do these, but if you haven't, you can still apply, especially if you've been invited to, or if you live far away and the next call is more than a week away, or if you feel you're an incredibly strong candidate.",
  },
  // Step 1's acts (Rye, 15 Nov 2026, shared/knowUsLinks.ts). Each is a page of this site or an https
  // address. A next public call, tour or potluck event is linked first; these stand in when
  // there is none. Empty: that act is not shown.
  {
    key: "org.founding_recording_link",
    category: "The founding team",
    label: "The last community call recording",
    description: "Step 1 of the application offers \"Watch the last recording\" with this link, as the easiest first step. A page of this site or an https address. Empty: not offered.",
    type: "text",
    default: "",
  },
  {
    key: "org.founding_call_link",
    category: "The founding team",
    label: "Where to join the next community call",
    description: "Step 1 offers \"Join the next call\". The next public event titled community call or webinar is linked first, with its date; this link stands in when there is none. Empty: not offered.",
    type: "text",
    default: "",
  },
  {
    key: "org.founding_tour_link",
    category: "The founding team",
    label: "Where to book a land tour",
    description: "Step 1 offers \"Book a land tour\". The next public event titled land tour is linked first; this booking link stands in when there is none. Empty: not offered.",
    type: "text",
    default: "",
  },
  {
    key: "org.founding_potluck_link",
    category: "The founding team",
    label: "Where to find the next potluck",
    description: "Step 1 offers \"Come to the next potluck\". The next public event titled potluck is linked first, with its date and place; this link stands in when there is none. Empty: not offered.",
    type: "text",
    default: "",
  },
  // Land tours and potlucks paused (the lead, 24 Nov 2026, shared/toursPaused.ts). Off by default, so a paused
  // gathering is never offered by mistake; a village turns it on when its tours and potlucks are running.
  {
    key: "org.tours_resumed",
    category: "The founding team",
    label: "Land tours and potlucks are running",
    description:
      "Off, the application's first step and the steward page's first steps show only the webinar or community call: every way, link or step that names a land tour, a visit to the land, a potluck or a shared meal is hidden. On, they all show again, as written. Nothing is deleted either way.",
    type: "boolean",
    default: "false",
  },
  {
    key: "org.founding_steward_path_link",
    category: "The founding team",
    label: "Where someone completely new explores first",
    description: "Where the Steward path lives, carried with the application's links. The application's first step no longer offers it (the lead, 24 Nov 2026: it sent an applicant back to the page they had just read). A page of this site or an https address; empty means /steward.",
    type: "text",
    default: "",
  },
  {
    key: "org.newsletter_link",
    category: "The founding team",
    label: "Where to sign up for the newsletter",
    description: "The roles opening after the founding team invite people to hear first about new ones: join a community call and sign up for the newsletter here. A page of this site or an https address. Empty: the newsletter is not mentioned.",
    type: "text",
    default: "",
  },
  {
    key: "org.founding_first_cycle",
    category: "The founding team",
    label: "What the first cycle looks like",
    description: "Shown on the Your first day step of the application: how long the first cycle is, when it runs, and that either side may end it there after the first full moon cycle.",
    type: "longtext",
    default: "Your first cycle is one month. At its end, either side may choose to stop there, with thanks.",
  },
  {
    key: "org.founding_first_conversations",
    category: "The founding team",
    label: "The first conversations after joining",
    description: "Shown on the Your first day step: the first conversations a new team member has once they are chosen, one per line. Leave it empty and none are listed.",
    type: "longtext",
    default: "",
  },
  {
    key: "org.founding_updated_note",
    category: "The founding team",
    label: "A note when the proposal changes",
    description:
      "Shown under the application's title while it is set, for example: We updated this application on 14 November. Your saved answers are still here. Empty, no note.",
    type: "text",
    default: "",
  },
  {
    // Beyond the role (shared/beyondTheRole.ts BEYOND_PROMPT_KEYS, the lead, 1 Dec 2026). Empty: the platform's prompt.
    key: "org.beyond_prompt_grow",
    // Not "Governance": that category is the governance document's dials table, and these are words, not rules.
    category: "The village's people",
    label: "Beyond the role: the prompt about growing through the work",
    description:
      "Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: What do you want to grow in yourself through this work?",
    type: "text",
    default: "",
  },
  {
    // Beyond the role (shared/beyondTheRole.ts BEYOND_PROMPT_KEYS, the lead, 1 Dec 2026). Empty: the platform's prompt.
    key: "org.beyond_prompt_team",
    // Not "Governance": that category is the governance document's dials table, and these are words, not rules.
    category: "The village's people",
    label: "Beyond the role: the prompt about showing up for the team",
    description:
      "Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: How would you like to show up for the people beside you, and for how we grow together?",
    type: "text",
    default: "",
  },
  {
    // Beyond the role (shared/beyondTheRole.ts BEYOND_PROMPT_KEYS, the lead, 1 Dec 2026). Empty: the platform's prompt.
    key: "org.beyond_prompt_land",
    // Not "Governance": that category is the governance document's dials table, and these are words, not rules.
    category: "The village's people",
    label: "Beyond the role: the prompt about the land and the community",
    description:
      "Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: What do you hope your work makes possible for the land and the community around us?",
    type: "text",
    default: "",
  },
  {
    // Beyond the role (shared/beyondTheRole.ts BEYOND_PROMPT_KEYS, the lead, 1 Dec 2026). Empty: the platform's prompt.
    key: "org.beyond_prompt_gift",
    // Not "Governance": that category is the governance document's dials table, and these are words, not rules.
    category: "The village's people",
    label: "Beyond the role: the prompt about a gift beyond the role",
    description:
      "Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: Is there a gift, craft or idea you'd love to bring beyond this role? A side project, a practice, something you'd start.",
    type: "text",
    default: "",
  },
  // Words every role card shares (the lead, Anchor session of 19 Nov 2026): said once here, drawn on each card,
  // so no card repeats them in its own words. Empty: nothing is drawn.
  {
    key: "org.role_card_shared",
    category: "The founding team",
    label: "Lines every role card shows under what the village needs",
    description: "One per line, drawn as bullets above each role's own lines: where the village is, the circle every role answers to. A line written Label: words shows its label in bold. Empty, no lines.",
    type: "longtext",
    default: "",
  },
  {
    key: "org.role_card_rhythm",
    category: "The founding team",
    label: "The sessions every role attends",
    description: "One per line, drawn first under Rhythm on every role card, before the role's own rhythm. Write each as Weekly: Monday team meeting, or Each moon: new moon recap and intentions, and the lines group by what comes before the colon. Empty, no lines.",
    type: "longtext",
    default: "",
  },
  {
    key: "org.role_card_first_review",
    category: "The founding team",
    label: "When a role's first review happens",
    description: "Read after First review on every role card, for example: at the first new moon celebration. Empty: each card says its own number of days.",
    type: "text",
    default: "",
  },
  // Who the village hopes will apply, said once and drawn on every open role (the lead, 24 Nov 2026).
  {
    key: "org.role_card_nationality",
    category: "The founding team",
    label: "Nationality line on every open role",
    description: "Shown under Nationality on every open role card, coming soon and venture cards too. Put a | between two lines, for example: Citizens of this country (preferred) | Other nationalities (possible). Empty, no Nationality row.",
    type: "text",
    default: "",
  },
  {
    key: "org.role_card_onboarding",
    category: "The founding team",
    label: "The first steps once someone is selected",
    description: "One per line, shown in the Once you're selected tab of every role card. A role that writes its own steps shows those in their place. Empty, no tab on a card without its own.",
    type: "longtext",
    default: "",
  },
  // The village's own words for the tooltips on a role card (the lead, 20 Nov 2026; shared/roleCardWordTips.ts).
  {
    key: "org.role_card_word_tips",
    category: "The founding team",
    label: "Tooltips for your own words on the role cards",
    description: "One per line, written as word: what it means, for example consent: a decision passes when nobody has a reasoned objection. The first time a role card says the word, it carries your words as a tooltip. Your line replaces the platform's tip for consent, steward, Founding Seeder, Digital Companion or your anchor circle's name, and a new word gets a tip too. Empty, the platform's tips, and the anchor circle's own purpose.",
    type: "longtext",
    default: "",
  },
  // "Other ways to join" on the Roles page: the resident path and the gifts tile. shared/otherWays.ts
  // holds the same keys and defaults, and shared/otherWays.test.ts holds the two equal.
  // The resident path tile goes to the way to stay close (org.stay_close_link), or /resident while that is empty.
  {
    key: "org.other_ways_seeder_title",
    category: "The founding team",
    label: "Other ways to join: the resident path tile",
    description: "The first tile under Other ways to join on the Roles page. It goes to the way to stay close, or to the resident page while that is empty.",
    type: "text",
    default: "Become a Founding Seeder",
  },
  {
    key: "org.other_ways_seeder_line",
    category: "The founding team",
    label: "Other ways to join: the line under the resident path tile",
    description: "One short line under the resident path tile.",
    type: "text",
    default: "Live here one day? Start on the resident path.",
  },
  {
    key: "org.other_ways_gifts_title",
    category: "The founding team",
    label: "Other ways to join: the gifts tile",
    description: "The tile under Other ways to join that goes to the work-with-us page, for volunteering and work-trade.",
    type: "text",
    default: "Offer your gifts",
  },
  {
    key: "org.other_ways_gifts_line",
    category: "The founding team",
    label: "Other ways to join: the line under the gifts tile",
    description: "One short line under the gifts tile.",
    type: "text",
    default: "Volunteer or work-trade: tell us what you would like to give.",
  },

  // A kind no's next steps: the block the decline letter adds. shared/declineNextSteps.ts holds the
  // same keys and defaults, and shared/declineNextSteps.test.ts holds the two equal. The Founding Seeder
  // line is the resident path tile's own title and line above, and its link is org.stay_close_link.
  {
    key: "org.decline_next_steps_on",
    category: "The founding team",
    label: "Decline letter: offer next steps",
    description: "When on, the letter that says no to an application also offers the waitlist for other roles, open quests and the resident path, as links.",
    type: "boolean",
    default: "true",
  },
  {
    key: "org.decline_next_steps_intro",
    category: "The founding team",
    label: "Decline letter: the line above the next steps",
    description: "One short line that introduces the three ways to stay close.",
    type: "text",
    default: "If you would like to stay close, here are three ways in.",
  },
  {
    key: "org.decline_next_steps_waitlist",
    category: "The founding team",
    label: "Decline letter: the waitlist line",
    description: "The line above the link to the Roles page, where a coming-soon role says Notify me.",
    type: "text",
    default: "Other roles are coming soon. Ask to hear when one opens:",
  },
  {
    key: "org.decline_next_steps_quests",
    category: "The founding team",
    label: "Decline letter: the quests line",
    description: "The line above the link to the Quests page.",
    type: "text",
    default: "Quests anyone can take today:",
  },

  // ── Events (0059; visible in Admin only while the module is non-off) ─────
  //
  // Three knobs, and all three are READ. A registered variable nothing reads
  // is a lie with a save button: an admin changes it, believes the village
  // behaves differently, and says so out loud. rsvp_enabled gates the RSVP
  // route, and the two windows bound the list query.
  {
    key: "events.rsvp_enabled",
    category: "Events",
    label: "Let members RSVP",
    description:
      "Members can say they are coming, and a gathering with a capacity counts them against it. Off leaves the calendar readable and takes no answers, which suits a village that handles attendance elsewhere.",
    type: "boolean",
    default: "true",
  },
  {
    key: "events.upcoming_days",
    category: "Events",
    label: "Show gatherings this far ahead",
    description:
      "How far into the future the calendar looks. Anything starting beyond this is stored and stays hidden until it comes into range.",
    type: "integer",
    default: "90",
    min: 1,
    max: 730,
    unit: "days",
  },
  {
    key: "events.past_visible_days",
    category: "Events",
    label: "Keep finished gatherings listed for",
    description:
      "A gathering that has ended stays on the calendar this long. Dropping one the moment it starts tells somebody standing at the door that nothing is happening.",
    type: "integer",
    default: "30",
    min: 0,
    max: 365,
    unit: "days",
  },

  // ── Forum (S24-S26; visible in Admin only while the module is non-off) ────
  {
    key: "forum.report_hide_threshold",
    category: "Forum",
    label: "Soft reports that auto-hide a post",
    description:
      "When this many DIFFERENT members soft-report the same thread or reply, it hides automatically pending moderation, so the community can act before a moderator wakes up. Hard reports always go straight to the queue without hiding.",
    type: "integer",
    default: "3",
    min: 2,
    max: 10,
    unit: "reports",
  },

  // ── Messaging (visible in Admin only while the module is non-off) ─────────
  {
    key: "companions.max_questions_per_day",
    category: "Companions",
    label: "Questions one companion may ask a day",
    description:
      "The most questions each companion brings a member in one village day. Drafts are never held back by this, because a draft that wants to move money should always be seen. A member may lower it for any of their companions. More than 3 is not offered: that ceiling waits on a founder's ruling. A question over the limit waits for the next morning.",
    type: "integer",
    default: "3",
    min: 0,
    max: 3,
    unit: "questions",
  },
  {
    key: "companions.role_ids",
    category: "Companions",
    label: "Roles that have a companion",
    description:
      "Which roles give their holders a companion that speaks for the role. Write all for every role, leave it empty for none, or paste role ids from the org chart separated by commas. The personal companion is always there for every member, whatever this says.",
    type: "text",
    valueKind: "roleIds",
    default: "all",
  },
  {
    key: "messaging.sends_per_minute",
    category: "Messages",
    label: "Messages one member may send per minute",
    description:
      "The send limit, counted per member across every conversation they are in. High enough that a fast typer in a live conversation never feels it, low enough that a stolen token cannot spray the village. Members who hit it are told to slow down and can send again the next minute.",
    type: "integer",
    default: "20",
    min: 1,
    max: 120,
    unit: "messages",
  },
  {
    key: "messaging.max_members",
    category: "Messages",
    label: "Largest group conversation",
    description:
      "How many people one group thread may hold, the creator included. Every message notifies everyone in the thread who has not muted it, so this number is also the size of the loudest single send anyone can make.",
    type: "integer",
    default: "50",
    min: 2,
    max: 500,
    unit: "people",
  },

  // ── Gratitude feed (S27-S29; visible while the feed module is non-off) ────
  {
    key: "feed.category_slug",
    category: "Feed",
    label: "Which forum category the feed shows",
    description:
      "The feed is a LENS over one forum category plus the village's system events. It is not a second content store. Point it at the category where everyday village life gets posted.",
    type: "text",
    default: "village-life",
  },
  {
    key: "feed.show_system_events",
    category: "Feed",
    label: "Weave the village's own milestones into the feed",
    description:
      "On, the feed mixes what the village DID (quests consented, seasons turning, people arriving) " +
      "in among what people wrote. Off, it is only posts. A young village usually wants this on, because " +
      "a feed with three posts and no events reads as abandoned.",
    type: "boolean",
    default: "true",
  },
  {
    key: "feed.max_post_length",
    category: "Feed",
    label: "How much of a long post the feed shows",
    description:
      "Posts longer than this are cut off in the feed with the rest behind the post itself. Nothing is " +
      "deleted; this only decides how much of a long piece takes over the page.",
    type: "integer",
    default: "600",
    min: 120,
    max: 4000,
    unit: "characters",
  },
  {
    // CATEGORY "Gratitude", DELIBERATELY, THOUGH THE KEY IS `feed.*`.
    //
    // Game Mechanics groups by this string and every group starts collapsed
    // with only its name and a count showing, so a label in an unopened group
    // is a label nobody can read and Ctrl+F cannot reach. These two dials and
    // the two gratitude ones answer ONE question ("how much recognition can
    // one member give another"), and a founder who has to guess two category
    // names to see the whole answer has not been given the dial.
    //
    // Nothing branches on the category string: `ringOf` tests only
    // FOUNDER_CATEGORIES, which holds neither name, and module visibility is
    // keyed on `variableKeys` in shared/modules.ts, never on this. So a
    // village running without the feed still never sees these two, and a
    // founder switching the Feed module on still finds them named on its card.
    key: "feed.heart_amount",
    category: "Gratitude",
    label: "Gratitude each heart sends",
    description:
      "What one tap of appreciation on the feed is worth. A heart is a real send: it comes out of the tapper's own cycle allowance the same way a written acknowledgment does, so a larger heart empties an allowance faster and reaches the per-person share sooner. It will not go above 5, which keeps a tap a small and frequent gesture. Raising it makes every heart heavier and changes nothing about how many a member can leave. Works with: 'Base sending allowance per cycle', 'Share of an allowance any one person can receive', 'Hearts one member can tap for another per cycle', and 'Sending-budget multiplier' under Progression.",
    type: "integer",
    default: "1",
    min: 1,
    max: 5,
    unit: "Gratitude",
  },
  {
    // Category "Gratitude" for the reason spelled out on `feed.heart_amount`.
    key: "feed.max_hearts_per_recipient_per_cycle",
    category: "Gratitude",
    label: "Hearts one member can tap for another per cycle",
    description:
      "How many separate taps of appreciation one member can leave for another in a cycle. THE ONLY LIMIT IN THE VILLAGE THAT COUNTS TAPS: every other limit on giving counts Gratitude. Each tap spends the tapper's own cycle allowance, so the real ceiling is whichever runs out first, this count or the share of the allowance any one person can receive. At the stock dials a member can leave 5 hearts worth 1 each, well inside a share of 25. Set it to 1 to make a heart a once-per-cycle gesture; set it high and the share becomes the only thing holding the channel. Works with: 'Base sending allowance per cycle', 'Share of an allowance any one person can receive', 'Gratitude each heart sends', and 'Sending-budget multiplier' under Progression.",
    type: "integer",
    default: "5",
    min: 1,
    max: 20,
    unit: "hearts",
  },

  // ── Stays: accommodation on stay credits (funds-bearing module) ───────────
  {
    key: "stay.guest_booking_enabled",
    category: "Stays",
    label: "Guests can request stays",
    description:
      "When off, only members can request a stay; visitors see the catalog but must join (or write in) first.",
    type: "boolean",
    default: "true",
  },
  {
    key: "stay.autopay_default",
    category: "Stays",
    label: "New stays autopay by default",
    description:
      "Whether a newly activated stay burns one credit per night automatically. A guest can have autopay turned off per-stay by an admin (e.g. billing disputes).",
    type: "boolean",
    default: "true",
  },
  {
    key: "stay.autopay_post_hour",
    category: "Stays",
    label: "Hour nightly credits post (UTC)",
    description:
      "The scheduler posts each active stay's nightly credit once per day at (or after) this hour, UTC. Catch-up is automatic and idempotent if the server slept through a night.",
    type: "integer",
    default: "10",
    min: 0,
    max: 23,
    unit: "h UTC",
  },
  {
    key: "stay.low_balance_warn_nights",
    category: "Stays",
    label: "Low-balance warning threshold",
    description:
      "Notify a guest when their remaining credits cover this many nights or fewer at their current rate.",
    type: "integer",
    default: "2",
    min: 0,
    max: 30,
    unit: "nights",
  },
  {
    key: "stay.grace_nights",
    category: "Stays",
    label: "Grace nights below zero",
    description:
      "How many nights a stay may keep posting after the balance hits zero before autopay refuses and admins are alerted. The debt is real and visible: a negative balance, not a hidden tab.",
    type: "integer",
    default: "2",
    min: 0,
    max: 14,
    unit: "nights",
  },
  {
    key: "stay.max_purchase_nights",
    category: "Stays",
    label: "Most nights purchasable at once",
    description: "Ceiling on a single credit purchase, counted in nights at the room's posted rate.",
    type: "integer",
    default: "60",
    min: 1,
    max: 365,
    unit: "nights",
  },
  {
    key: "stay.credit_expiry_days",
    category: "Stays",
    label: "Credit expiry (0 = never)",
    description:
      "Days until unspent stay credits expire. 0 means they never expire. Expiry is a policy contract shipped ahead of enforcement: v1 does not yet sweep expired credits.",
    type: "integer",
    default: "0",
    min: 0,
    max: 3650,
    unit: "days",
  },
  {
    key: "stay.credits_transferable",
    category: "Stays",
    label: "Members can gift credits to each other",
    description:
      "Off by default: credits are personal. Turning this on lets a member transfer credits to another member (a future surface; the token stays non-transferable until then).",
    type: "boolean",
    default: "false",
  },
  {
    key: "stay.work_exchange_tag",
    category: "Stays",
    label: "Work-exchange quest tag",
    description:
      "Quests carrying this tag appear on the Stay page as ways to EARN credits. The reward itself lives on each quest (stay-credit reward field).",
    type: "text",
    default: "work-exchange",
  },

  // ── Exchange: the buy-only token market ──────────────────────────────────
  {
    key: "exchange.price_change_max_pct",
    category: "Exchange",
    label: "Largest single price change",
    description:
      "How far one posted price may move from the previous one, in percent. Big moves happen in bounded steps, each with its own note, so the price history stays a story, not a cliff. 0 removes the bound.",
    type: "integer",
    default: "20",
    min: 0,
    max: 1000,
    unit: "%",
  },

  // ── Library: the material library's credit economy ───────────────────────
  {
    key: "library.intake_award_pct",
    category: "Library",
    label: "Intake award, % of appraisal",
    description:
      "What a donor earns, as a share of the item's appraised replacement value. Never above 100: the mint's front door pays at most what the shelf gained.",
    type: "integer",
    default: "75",
    min: 0,
    max: 100,
    unit: "%",
  },
  {
    key: "library.intake_member_cycle_cap",
    category: "Library",
    label: "Intake credits per member per cycle",
    description:
      "The most one member can earn from donations in one lunation. Intake is a mint; this is its per-person throttle. 0 disables the cap.",
    type: "integer",
    default: "500",
    min: 0,
    max: 100000,
    unit: "credits",
  },
  {
    key: "library.intake_dual_signoff_over",
    category: "Library",
    label: "Dual sign-off above (appraisal)",
    description:
      "An item appraised above this needs a SECOND steward's approval before any credits mint. 0 turns the second signature off.",
    type: "integer",
    default: "200",
    min: 0,
    max: 100000,
    unit: "credits",
  },
  {
    key: "library.escrow_pct",
    category: "Library",
    label: "Borrowing escrow, % of value",
    description:
      "The deposit locked while an item is out, as a share of its appraised value. Returned at settle, minus wear and damage.",
    type: "integer",
    default: "25",
    min: 0,
    max: 200,
    unit: "%",
  },
  {
    key: "library.usage_fee_pct",
    category: "Library",
    label: "Usage fee per loan, % of value",
    description:
      "The default wear fee a normal return pays into the library pool, and what a dispute resolves to after its deadline (computed wear, zero damage).",
    type: "integer",
    default: "5",
    min: 0,
    max: 100,
    unit: "%",
  },
  {
    key: "library.loan_days_default",
    category: "Library",
    label: "Loan length",
    description: "Days from pickup to due date.",
    type: "integer",
    default: "14",
    min: 1,
    max: 365,
    unit: "days",
  },
  {
    key: "library.dispute_deadline_days",
    category: "Library",
    label: "Dispute deadline",
    description:
      "How long a disputed return may sit before stewards settle it with the default outcome (computed wear, zero damage). A policy contract surfaced in the admin panel; v1 does not auto-settle.",
    type: "integer",
    default: "14",
    min: 1,
    max: 90,
    unit: "days",
  },

  {
    key: "exchange.swap_spread_bps",
    category: "Exchange",
    label: "The village's share of each swap",
    description:
      "In basis points, so half a percent is expressible (50 = 0.50%). This is a POLICY dial, not the safety mechanism: a swap can never profit the member even at 0, because the amount they hand over always rounds up. At 0 the confirm card reads 'the village keeps nothing on this swap'.",
    type: "integer",
    default: "0",
    min: 0,
    max: 2000,
    unit: "bps",
  },
  {
    key: "exchange.order_expiry_hours",
    category: "Exchange",
    label: "Abandoned card checkouts are released after",
    description:
      "A card purchase reserves an order the moment checkout opens, before the member has paid. If they close the tab, that order stays pending forever, and a pending order blocks BOTH turning the exchange off and letting that member leave the village. This is how long to wait before releasing one. Keep it comfortably above 24 hours: a Stripe checkout session stays payable that long, and releasing an order someone is still paying for would strand their money. 0 disables the release.",
    type: "integer",
    default: "48",
    min: 0,
    max: 720,
    unit: "hours",
  },
  {
    key: "exchange.swap_fiat_hold_days",
    category: "Exchange",
    label: "Card-bought tokens settle before they can be swapped",
    description:
      "Tokens bought with a card are frozen from swapping for this many days, long enough that a chargeback still finds them in the wallet instead of already converted. 0 disables the hold.",
    type: "integer",
    default: "45",
    min: 0,
    max: 180,
    unit: "days",
  },
  {
    key: "exchange.swap_max_receive_per_order",
    category: "Exchange",
    label: "Most a member can receive in one swap",
    description: "A ceiling on any single swap, whatever the caps allow across the cycle.",
    type: "integer",
    default: "500",
    min: 1,
    max: 1000000,
    unit: "tokens",
  },

  // ── Payments: platform-wide fiat guardrails (all fiat modules share) ──────
  {
    key: "payments.purchase_limit_per_order_usd",
    category: "Payments",
    label: "Largest single purchase (USD)",
    description:
      "Per-order ceiling across ALL fiat modules: stays, exchange, and anything after them. 0 disables the check.",
    type: "integer",
    default: "1000",
    min: 0,
    max: 100000,
    unit: "USD",
  },
  {
    key: "payments.purchase_limit_30d_usd",
    category: "Payments",
    label: "30-day purchase limit per member (USD)",
    description:
      "Rolling 30-day ceiling on one member's total fiat purchases, summed across every module. 0 disables the check.",
    type: "integer",
    default: "3000",
    min: 0,
    max: 1000000,
    unit: "USD",
  },
  {
    key: "payments.purchase_limit_annual_usd",
    category: "Payments",
    label: "Annual purchase limit per member (USD)",
    description:
      "Rolling 365-day ceiling on one member's total fiat purchases, summed across every module. 0 disables the check.",
    type: "integer",
    default: "10000",
    min: 0,
    max: 10000000,
    unit: "USD",
  },

  // THE LIGHT MODE'S PAPER (the lead, 26 Nov 2026: "Let's go with B as a village setting").
  // client/src/seaChart.css is the whole look; client/src/lib/paperLook.ts puts it on the page.
  {
    key: "look.light_paper",
    category: "Village",
    label: "Light mode's paper",
    description:
      "How light mode draws the member pages. Plain is the clean Golden Hour page. Weathered map turns it into an old map: aged, crumpled and foxed paper with a burnt edge, cards on weathered pages each torn its own way, and Garamond headings. Dark mode and Admin stay as they are.",
    type: "choice",
    default: "plain",
    choices: [
      { value: "plain", label: "Plain", hint: "The clean Golden Hour page." },
      { value: "sea-chart", label: "Weathered map", hint: "Weathered paper, pages torn each their own way, and Garamond headings." },
    ],
  },

  // THE VILLAGE'S DEFAULT MODE (the lead, 26 Nov 2026: a village dial, so a village chooses light or
  // dark for a first visit). The server writes it onto <html> (server/routes/brandTheme.ts) and the
  // first-paint script in client/index.html reads it, so there is no flash. A visitor's own choice wins.
  {
    key: "look.default_mode",
    category: "Village",
    label: "Light or dark on a first visit",
    description:
      "Which mode a person sees the first time they arrive, before they have chosen one. Anyone can switch in the header, and their own choice is kept from then on. Weathered map shows only in light mode.",
    type: "choice",
    default: "light",
    choices: [
      { value: "light", label: "Light", hint: "The day page, and Weathered map where the village chose it." },
      { value: "dark", label: "Dark", hint: "The night page." },
    ],
  },

  // ── Village rhythm ────────────────────────────────────────────────────────
  // THE RESPONSIVE BOTTOM BAR (24 Nov 2026; shared/navPopularity.ts, server/routes/navBar.ts).
  {
    key: "nav.responsive_bar",
    category: "Village",
    label: "Fill the phone's bottom bar from where members go",
    description:
      "On, a signed-in member's bottom bar on a phone keeps its fixed places (Home first, the member's path, More last) and fills the two places between with the pages members visit most across the village, plus one place for the page that member visits most on their own phone. Visits are counted per page per day with no person in the count, and the personal place is worked out on the member's own phone and never sent. Off, every member sees the village's fixed bar, as before.",
    type: "boolean",
    default: "false",
  },
  {
    key: "nav.popular_slots",
    category: "Village",
    label: "Places on the bottom bar for the village's most visited pages",
    description:
      "How many of the bar's two changing places go to the pages members visit most across the village, pinned pages included. Home, the member's path and More never move. With the personal place on, it takes the second of the two.",
    type: "integer",
    default: "2",
    min: 1,
    max: 2,
  },
  {
    key: "nav.personal_slot",
    category: "Village",
    label: "Keep one bottom bar place for each member's own most visited page",
    description:
      "On, one place on the bar shows the page that member visits most, when it is not already on the bar. It is worked out on their own phone from their own visits and changes at most once a day. Off, both changing places go to the village's most visited pages.",
    type: "boolean",
    default: "true",
  },
  {
    key: "nav.refresh_days",
    category: "Village",
    label: "How often the bottom bar's village pages are looked at again",
    description:
      "The village's most visited pages are worked out again at most this often, from the visits of the four periods before. Between times the bar stays exactly as it is, so a member's thumb learns where things are.",
    type: "integer",
    default: "7",
    min: 1,
    max: 90,
    unit: "days",
  },
  {
    key: "nav.swap_margin_pct",
    category: "Village",
    label: "How clearly a page must lead before it takes a place on the bottom bar",
    description:
      "A page not on the bar replaces one that is only when it was visited this many percent more. Higher keeps the bar steadier; 0 lets the bar follow every small change.",
    type: "integer",
    default: "20",
    min: 0,
    max: 200,
    unit: "%",
  },
  {
    key: "nav.pinned",
    category: "Village",
    label: "Pages the bottom bar always keeps",
    description:
      "Addresses that always take the bar's first places after Home, in this order, whatever the visits say: for example /quests. Separate them with commas or new lines. They count toward the places above.",
    type: "text",
    default: "",
  },
  {
    key: "nav.excluded",
    category: "Village",
    label: "Pages the bottom bar never shows",
    description:
      "Addresses that never take a place on the bar, for the village or for a member's own place, however often they are visited. Separate them with commas or new lines.",
    type: "text",
    default: "",
  },
  {
    key: "village.pulse_max_entries",
    category: "Village",
    label: "Village Pulse length",
    description:
      "How many recent happenings the public activity feed shows. Nothing is deleted; this is " +
      "how far back the page reaches, not how much the village keeps.",
    type: "integer",
    // Was 500, described as a retention limit, and read by nothing: the route
    // served a hard-coded 30 however the knob was set. Now the route reads it,
    // so the default is the number that was actually being served — turning a
    // dead setting on must not silently change what every village sees.
    default: "30",
    min: 10,
    max: 200,
    unit: "entries",
  },
  /*
   * WHERE THE LAND'S SATELLITE PICTURE COMES FROM (readiness R171). This was
   * the host variable SATELLITE_PROVIDER alone, so a founder on a hosted
   * village could not choose one. Blank defers to that variable, so a village
   * that set it there keeps it. Each keyed provider's key has its own slot in
   * Admin, Integrations (server/lib/satellite.ts, `keySlot`), and the licence
   * reading for each lives beside it there. The choices are the providers that
   * file knows, in its order; satellite.test.ts holds the two lists together.
   */
  {
    key: "village.satellite_provider",
    category: "Village",
    label: "Where the land's satellite picture comes from",
    description:
      "Which imagery provider Where the Land Is fetches the village's picture from. A provider that needs a key reads it from Admin, Integrations, where its card appears once it is chosen here. Blank leaves the choice to the host, which may have set one for this deployment. Some providers forbid keeping their pictures, and Where the Land Is says which before anything is fetched.",
    type: "choice",
    default: "",
    choices: [
      { value: "", label: "Left to the host", hint: "Reads SATELLITE_PROVIDER on the host. With nothing there either, no picture is fetched and the map draws its own ground." },
      { value: "village-upload", label: "The village's own aerial photograph", hint: "No provider and no key: an admin uploads the picture." },
      { value: "esri-open", label: "Esri World Imagery, no key", hint: "Kept on the village's own volume." },
      { value: "sentinel2", label: "Copernicus Sentinel-2", hint: "Needs the address of a Sentinel-2 WMS service." },
      { value: "mapbox", label: "Mapbox Static Images", hint: "Needs a Mapbox token." },
      { value: "google", label: "Google Maps Static", hint: "Needs a Google Maps Static API key." },
      { value: "esri", label: "Esri World Imagery", hint: "Needs an ArcGIS API key." },
    ],
  },
  {
    // WHERE THIS VILLAGE STARTS COUNTING ITS OWN MOONS.
    //
    // Founder ring, and it belongs here rather than beside `calendar.*` for
    // two reasons. The Village Calendar's `calendar.year_anchor` already owns
    // the words "Moon 1", meaning the first moon of a lunar YEAR, which
    // resets every year and is a different number from this one. And the
    // calendar keys are hidden with the Village Calendar module, while every
    // village counts moons whether or not it runs a calendar.
    //
    // Blank is the ordinary state and it is not the absence of an answer:
    // blank means the village counts from the moon it launched under, which
    // is the right default and needs no founder to type anything.
    key: "village.first_moon_at",
    category: "Village",
    ring: "founder",
    label: "The date this village counts Moon 1 from",
    description:
      "Leave blank and Moon 1 is the moon your village launched under, which is what almost every village wants. Set a date here to count from a different moon: the moon containing the date you give becomes Moon 1, and every moon after it counts on from there. A date in the future is allowed, and until it arrives your moons are shown with their dates and no number. Moon numbers are a label the platform works out each time it draws a screen, so moving this date renames what people see and changes nothing that has been recorded, settled or paid.",
    type: "text",
    default: "",
  },

  // ── Health (H7) ───────────────────────────────────────────────────────────
  {
    key: "health.alert_change_pct",
    category: "Health",
    label: "Alert when a metric moves this much",
    description:
      "After a lunation closes, any tracked metric that moved more than this against the previous lunation is flagged to the stewards, in either direction, without judging which is good. 0 turns alerts off.",
    type: "integer",
    default: "40",
    min: 0,
    max: 500,
    unit: "%",
  },

  // ── Library (L19) ─────────────────────────────────────────────────────────
  {
    key: "library.intake_stall_days",
    category: "Library",
    label: "Intake stall alarm",
    description:
      "An item awaiting its second sign-off longer than this many days appears in the stewards' daily digest: the donor already handed it over and is owed credits.",
    type: "integer",
    default: "7",
    min: 1,
    max: 60,
    unit: "days",
  },

  // ── Badges (B10) ──────────────────────────────────────────────────────────
  {
    key: "badges.max_featured",
    category: "Badges",
    label: "Featured badges per member",
    description:
      "How many badges a member may pin to their byline (forum posts, map chips). 0 turns featured chips off everywhere.",
    type: "integer",
    default: "3",
    min: 0,
    max: 10,
    unit: "badges",
  },

  // ── Platform feedback (S66) ───────────────────────────────────────────────
  /*
   * R79: A DIAL SAYS WHAT IT DOES, AND NEVER WHAT ITS NUMBER MEANS.
   *
   * This one was `integer`, range 0 to 1, unit "on/off". Admin drew it as a
   * number box, a founder read a bare "0", and the description then spent its
   * first two sentences translating that number back into English. Both
   * readers already treated it as a switch, so the type was the only part of
   * it that was lying about what this dial is.
   *
   * NO MIGRATION IS NEEDED FOR CORRECTNESS, AND BOTH DEPLOY ORDERS ARE SAFE.
   * The boolean parser reads the strings the integer form wrote ("1" is true,
   * "0" is false) and `validateVariable` accepts all four spellings, so the
   * live village that stores "0" here stays off through the flip. The other
   * order is safe too: an integer parse of "false" is `Number("false") || 0`,
   * which is 0, which is also off. `gameVariables.test.ts` pins the first
   * half. `drizzle/0113` then rewrites the stored spelling, so the Admin
   * switch has an option to land on and the amendment ledger reads in words.
   */
  {
    key: "platform.feedback_relay",
    category: "Platform",
    label: "Share bug reports and ideas with the platform team",
    description:
      "A copy of each bug report and idea submitted here reaches the platform team who maintain this software, so fixes and features can ship to every village. Content only, never who said it. Turn it off to keep feedback entirely local. Your admins see all of it in Admin → Feedback either way, and the submission form discloses which is happening. Sharing also needs a hub address in the FEEDBACK_HUB_URL setting on the server. Without one this dial changes nothing, feedback stays local, and the form says so.",
    type: "boolean",
    default: "true",
  },
  /*
   * THE FIX DESK (docs/FIX_DESK_SPEC.md section 5.3; server/lib/fixDesk.ts). Every village ships with the desk off:
   * reports keep arriving, the reporter keeps hearing back, and nothing is judged or built. Turning it on for a live
   * village is the founder's own press. The day's cap fails closed: 0 means no report becomes a work order.
   */
  {
    key: "feedback.fix_desk",
    category: "Platform",
    label: "Turn accepted reports into work orders",
    description:
      "On, a report the desk accepts becomes a work order for the builders, and the judge reads new reports and suggests a lane for each. Off, reports still arrive, the desk still accepts, asks and declines, and reporters still hear back in their notifications. Nothing is judged and nothing is built.",
    type: "boolean",
    default: "false",
  },
  {
    key: "feedback.green_lane",
    category: "Platform",
    label: "Who accepts a small, clear fix",
    description:
      "A green report is a small fix the words and the page pin down: a typo, a broken link, spacing on one page. Hold keeps every report from someone who is not a founder waiting for a person to accept it. Auto lets a green report accept itself. A founder's own report never waits for this dial.",
    type: "choice",
    default: "hold",
    choices: [
      { value: "hold", label: "A person accepts each one", hint: "Every report from someone who is not a founder waits at the desk." },
      { value: "auto", label: "Green reports accept themselves", hint: "A report the judge calls green becomes a work order with no wait." },
    ],
  },
  {
    key: "feedback.fix_desk_day_orders",
    category: "Platform",
    label: "Work orders a day",
    description:
      "The most reports that may become work orders in any 24 hours, however they were accepted. Past it, a report waits at the desk until fewer than this many became work orders in the last 24 hours. 0 means none at all.",
    type: "integer",
    default: "5",
    min: 0,
    max: 100,
    unit: "per day",
  },
  /*
   * Rye, 4 Dec 2026: "yes to showing the images if possible or whatever the builder needs". A report's picture is
   * shown to a builder only when the reporter was told so at Send: the form reads this (with feedback.fix_desk) from
   * GET /api/feedback/config, and the row records the answer at capture (picture_to_builders).
   */
  {
    key: "feedback.builders_see_pictures",
    category: "Platform",
    label: "Builders may see a report's picture",
    description:
      "On, while work orders are on too, a builder holding the desk's key may open the picture sent with a report, and the form tells each person so before they send. It applies only to reports sent while it is on: a picture sent under the old promise is never shown to a builder. The picture never goes into an issue, a commit or a pull request.",
    type: "boolean",
    default: "false",
  },
  /*
   * THANKS FOR FIXES (docs/FIX_DESK_SPEC.md section 7a; server/lib/fixThanks.ts). Rye, 4 Dec 2026: "2. Let's start
   * simple with 1 token for small fixes 5 for medium and 10 for large with a setting in the store for me to edit these
   * numbers", and "2. Let's pay in gratitude for now but have a selector in the store to decide what to pay in". Money
   * dials, so they sit with the mint's own in Ledger, the open ring, changed by whoever holds `dial.set` (and, after the
   * launch, by the village). Each amount fails closed: 0 sends nothing for that size. Shown and edited in the Store.
   */
  {
    key: "feedback.thanks_small",
    category: "Ledger",
    label: "Thanks for a small fix",
    description:
      "How much a person is thanked for a small fix they reported, once it is live and someone confirmed it works. Everyone who reported the same thing is thanked this much too. Small is a fix of at most 8 files and 150 changed lines, in the app's pages only, with no change to the database. 0 sends nothing.",
    type: "integer",
    default: "1",
    min: 0,
    max: 1000,
    unit: "tokens",
  },
  {
    key: "feedback.thanks_medium",
    category: "Ledger",
    label: "Thanks for a medium fix",
    description:
      "How much the person who first reported it is thanked for a medium fix, once it is live and someone confirmed it works. Medium is anything between small and large. 0 sends nothing.",
    type: "integer",
    default: "5",
    min: 0,
    max: 1000,
    unit: "tokens",
  },
  {
    key: "feedback.thanks_large",
    category: "Ledger",
    label: "Thanks for a large fix",
    description:
      "How much the person who first reported it is thanked for a large fix, once it is live and someone confirmed it works. Large is more than 20 files or 600 changed lines, or a change to the database. 0 sends nothing.",
    type: "integer",
    default: "10",
    min: 0,
    max: 1000,
    unit: "tokens",
  },
  {
    key: "feedback.thanks_token",
    category: "Ledger",
    label: "What thanks for fixes are paid in",
    description:
      "The recognition token, given by Game Builder: the village gives it, up to its limit each moon, and it counts toward each person's share of the moon's pool. Or any token the Treasury's mint could mint, minted to them under the same limits as a hand-mint. Choose it in the Store.",
    type: "text",
    default: "gratitude",
  },
  {
    key: "feedback.thanks_gratitude_moon_cap",
    category: "Ledger",
    label: "Most recognition Game Builder gives in a moon",
    description:
      "The most of the recognition token Game Builder gives in one moon, across the whole village, as thanks for fixes. The recognition each person received decides their share of the moon's pool, so what Game Builder gives counts in that share. Past it, thanks wait for the next moon. 0 means none at all.",
    type: "integer",
    default: "200",
    min: 0,
    max: 100000,
    unit: "Gratitude",
  },
  /*
   * THE SETUP GAME'S CO-SIGN (migration 0306, server/lib/plantingRequests.ts).
   * After launch a keystone key waits for a second admin, or, in a village with
   * nobody else to co-sign, lands after a cooling-off the steward and founder
   * role holders can object inside. Founder-held: they bound the safety of the
   * village's own keys.
   */
  {
    key: "platform.cosign_cooling_hours",
    category: "Platform",
    label: "Cooling-off before a key lands with nobody to co-sign",
    description:
      "After launch, saving a key that touches money, email or the hosting waits for a second admin. A village with only one admin waits this many hours instead, and the steward and founder role holders are told and can decline it in that time.",
    type: "integer",
    default: "48",
    min: 1,
    max: 336,
    unit: "hours",
  },
  {
    key: "platform.cosign_expiry_hours",
    category: "Platform",
    label: "How long a key waits for its co-sign",
    description:
      "After launch, a key that needs a second admin's co-sign waits this many hours. Unsigned by then, it is dropped and its value wiped, and the admin who asked can save it again.",
    type: "integer",
    default: "72",
    min: 1,
    max: 720,
    unit: "hours",
  },
  /*
   * THE ADMIN HELPER'S SWITCH (server/routes/adminHelper.ts, 2026-11-09).
   * Ships ON (Rye, 2026-11-09: "this should always ship on so that they don't
   * have to turn it on once they put in their API key"): the moment a village
   * connects an AI key, Anthropic or Sera, the helper starts helping. A village
   * that does not want it turns this off. The helper may never propose this
   * dial itself (shared/adminHelper.ts), and it stays read-only and out of
   * selection whatever this says.
   */
  {
    key: "platform.admin_helper",
    category: "Platform",
    label: "The guide's helper in Admin",
    description:
      "Lets admins ask the village guide for help inside Admin: finding a page or setting, explaining a control, and proposing a settings change that an admin applies with a click. It reads settings, help text, the shape of the org chart, and the proposals the admin asking may open, with the team's comments on them while the guide's dock is on. It never reads a voice recording, a score, a person's contact details, terms or pay, and it never ranks or chooses people for roles. It turns on by itself once the village connects an AI key: its own Anthropic key, or Sera when the org memory connection is set up. Turn this off to keep it off.",
    type: "boolean",
    default: "true",
  },
  /*
   * THE GUIDE'S DOCK (the founder, 27 Nov 2026: setting up and running a
   * village is led by the guide, who sits beside every admin screen). Rye, 28
   * Nov 2026: "On by default IF they start their village by offering their
   * agent key, if they don't then they're switching it off until they add it."
   * So it has no fixed default: "auto" (what a village that never chose
   * carries) is ON once the village has its OWN AI key and OFF while it has
   * none, and a saved "On" or "Off" always wins (guideDockOn in
   * shared/adminHelper.ts is the one rule, read by the server where the dial
   * is read). No village is defaulted onto the platform's lent key: that road
   * opens only for a village that chose On itself. It stays its own dial, and
   * who may change it is untouched. Off, Admin keeps the helper panel and the
   * road to launch keeps its launch guide, exactly as they were. On, one dock
   * replaces both (client/src/components/admin/dock/), and the guide in Admin
   * also answers on the platform's lent key, under the engine's cap on
   * borrowed calls (server/routes/adminHelper.ts). The guide may never
   * propose this dial itself (shared/adminHelper.ts).
   */
  {
    key: "platform.admin_guide_dock",
    category: "Platform",
    label: "The guide's dock in Admin",
    description:
      "Shows the village guide as one dock beside every Admin screen and on the road to launch, in place of the helper panel and the launch guide. The dock opens wide to talk a change through and closes back to the side, takes speech, offers next steps, and can send a change it drafted to the review page for a person to accept. Left on automatic, it is on once the village has added its own AI key and off until then: add the key under Integrations (in The Spring) and she appears. Choose On or Off to decide it yourself. While it is on, the guide in Admin also answers on a key the platform lends when the village has no key of its own, inside the platform's daily limit. Off keeps the helper panel and the launch guide as they are.",
    type: "choice",
    default: "auto",
    choices: [
      { value: "auto", label: "Automatic: on once the village has its own AI key" },
      { value: "true", label: "On" },
      { value: "false", label: "Off" },
    ],
  },
  /*
   * THE GARDEN ON /admin (the Admin Garden rework, the mount). Admin can be
   * drawn two ways over the same pages: the shell it has today, or the garden,
   * where the grounds are home and every admin page opens inside its place.
   * This says which. OFF BY DEFAULT: with it off, Admin is exactly as it is
   * today. It decides how Admin is DRAWN and nothing about who may do what:
   * every page inside keeps its own route and its own gate.
   */
  {
    key: "platform.admin_garden",
    category: "Platform",
    label: "The garden in Admin",
    description:
      "Draws Admin as the garden: the grounds are home, and every admin page opens inside its place. Off, Admin looks and works exactly as it does today. It changes how Admin is drawn for admins and nothing about who may do what.",
    type: "boolean",
    default: ADMIN_GARDEN_DEFAULT,
  },
  /*
   * WHAT THE GUIDE MAY PREPARE ABOUT MONEY (the founder, 27 Nov 2026: she may
   * place her suggested value for a village-wide money dial on the save bar
   * for a person to press; and everything is changeable by the village, so
   * the rule is a dial). It SHIPS ON, and a village may turn it off: Rye, 30 Nov 2026, answering the coordinator's question 18 ("Scarlet's money setting ... Suggestion: land it switched off"): "switched on".
   * The dock itself is on by default once a village has its own AI key
   * (`guideDockOn`, shared/adminHelper.ts), so in every such village the guide
   * may place a money value on the save bar until the village turns this off;
   * a person still saves it. READ by
   * server/routes/adminHelper.ts, and only while the dock above is on: on,
   * `proposalRefusal` (shared/adminHelper.ts) lets a money dial with bounds
   * through to the save bar; off, she advises on money in words and prepares
   * nothing about it. Free text that names where value goes, pay, payments
   * and anything about one person stay a person's either way. The guide may
   * never propose this dial itself.
   */
  {
    key: "platform.admin_guide_money",
    category: "Platform",
    label: "The guide prepares money settings",
    description:
      "On unless your village turns it off. On, and with the guide's dock on, the guide can prepare a change to a village-wide money setting, and nothing changes until a person saves it. A setting that names where value goes or who holds it is set by a person alone, and so are pay, payments and anything about one person. Off, the guide still says what it would do about money, and prepares no money setting. This does nothing while the guide's dock is off.",
    type: "boolean",
    default: "true",
  },
  /*
   * WHO HEARS ABOUT A CRASH (shared/crashAlerts.ts, 2026-11-24). A crash
   * alert went to every admin and founder, and an admin whose seat is not
   * operational got crash emails that were never hers to act on. This names
   * who hears instead: an admin or founder's address gets the notice in the
   * app and the email, and an address with no account, such as a shared
   * operations inbox, gets the email alone (the lead, 24 Nov 2026). A
   * member's address that is neither is ignored. Blank keeps everyone.
   *
   * OPEN on purpose, though it sits under Platform: the value is set by a
   * village proposal (`propose_setting`, approved through PUT
   * /api/admin/variables), and a founder-held dial is refused there once the
   * village holds `dial.set`. What opening it moves: an approved list can now
   * send the crash line (where it broke and the error's first words, never a
   * stack or a body) to an outside inbox, so every change still passes an
   * admin's approval. A list that names no usable address falls back to every
   * admin and founder, so a typo can never mute the alarm.
   *
   * WITHHELD and MEMBERS ONLY because the value is a list of email addresses:
   * no public mechanics door shows it, and Admin still reads it.
   */
  {
    // Literal, so the generated docs can read it; shared/crashAlerts.test.ts holds it equal to CRASH_ALERT_RECIPIENTS_KEY.
    key: "ops.crash_alert_recipients",
    category: "Platform",
    label: "Addresses that hear about crashes",
    description:
      "Email addresses that hear about crashes. An admin or founder's address also gets the notice in the app; an address with no account gets the email only. Blank tells every admin and founder. Separate addresses with commas, at most 10. A member's address is skipped, and a list with no address left to reach tells every admin and founder.",
    type: "text",
    default: "",
    ring: "open",
    withheld: true,
    membersOnly: true,
  },

  /*
   * WHICH BROWSER CRASH EMAILS (the lead, 25 Nov 2026), server/lib/crashTriage.ts. A crash a visitor's browser
   * reports emails the list above only when a frame is from our own code, or when this many different visitors hit
   * the same one within this many minutes; and one email per crash per this many hours at most, with a running
   * count. Everything else is recorded on Village Health and counted in a daily digest. Literal keys, so the
   * generated docs read them; server/lib/crashTriage.test.ts holds them equal to CRASH_TRIAGE_DIALS.
   */
  {
    key: "ops.crash_spread_visitors",
    category: "Platform",
    label: "Visitors who must hit a crash before it emails",
    description:
      "A browser crash with no frame from this village's own code emails the crash alert list once this many different visitors hit it within the window below. A crash in our own code emails the first time. Every crash is still recorded on Village Health and counted in the daily crash digest.",
    type: "integer",
    default: "3",
    min: 1,
    max: 50,
    unit: "visitors",
  },
  {
    key: "ops.crash_spread_minutes",
    category: "Platform",
    label: "Window for counting visitors who hit a crash",
    description: "How far back the visitors above are counted, in minutes.",
    type: "integer",
    default: "60",
    min: 5,
    max: 1440,
    unit: "minutes",
  },
  {
    key: "ops.crash_email_every_hours",
    category: "Platform",
    label: "Hours between emails about the same crash",
    description:
      "One email per crash in this many hours at most, saying how many times it has happened so far. The crashes in between are counted on Village Health.",
    type: "integer",
    default: "24",
    min: 1,
    max: 168,
    unit: "hours",
  },
  {
    key: "ops.crash_keep_days",
    category: "Platform",
    label: "Days browser crash reports are kept",
    description:
      "Browser crash reports older than this are deleted each day, and a crash nobody has reported since is forgotten with them. They hold no names and no addresses; this keeps the record short.",
    type: "integer",
    default: "30",
    min: 1,
    max: 365,
    unit: "days",
  },

  /*
   * THE VILLAGE'S OWN SOURCE-CODE LINK (AGPL-3.0-or-later, section 13,
   * shared/sourceUrl.ts). The footer always links the upstream Village OS
   * repository, a platform constant. A village that runs changed code must also
   * offer its people that code, so this is where it says where. Blank, or
   * anything that is not an https address, shows no second link.
   */
  {
    key: "village.source_url",
    category: "Village",
    label: "Where this village shares its own source code",
    description:
      "The footer shows a second source link, named for your village, when this is set. Leave it empty if you run the software as published, because the footer already links the public Village OS code. If this village runs a changed version, set it to the https address of your own copy of the code, because the licence says the people who use your village must be able to get it.",
    type: "text",
    default: "",
  },

  // `gratitude.proposal_accept_award` STOOD HERE UNTIL 2026-10-23: the Gratitude
  // an accepted Work With Us proposal minted, 100 by default. Rye: "GRATITUDE is
  // only sent from player to player using the send gratitude function, gratitude
  // is not distributed in any other way!" An accepted proposal pays the Mint
  // panel's `proposal.accepted` rules now (server/lib/proposalAward.ts). A stored
  // override row for the key is never read.

  // ── Per-member daily activity caps that were hardcoded ────────────────────
  {
    key: "stay.request_daily_cap",
    category: "Stays",
    label: "Stay requests per member per day",
    description:
      "How many stay requests one member may open in 24 hours. A cap on requests, not on stays: stewards still decide every activation.",
    type: "integer",
    default: "5",
    min: 1,
    max: 100,
    unit: "per day",
  },
  {
    key: "library.reserve_daily_cap",
    category: "Library",
    label: "Library reservations per member per day",
    description:
      "How many items one member may reserve in 24 hours. Bounds how fast one person can lock shelf items and escrow credits.",
    type: "integer",
    default: "10",
    min: 1,
    max: 100,
    unit: "per day",
  },
  {
    key: "payments.donation_max_usd",
    category: "Payments",
    label: "Largest checkout donation",
    description:
      "The ceiling on a single choose-your-amount donation checkout. Anything above it gets a personal conversation instead of a card form.",
    type: "integer",
    default: "50000",
    min: 1,
    max: 1000000,
    unit: "USD",
  },

  // ── Calendar (0085; the village's one calendar, twelve months and thirteen moons) ──
  //
  // Four knobs, all four READ: the sky rows and the Moons view take the
  // year anchor and the hemisphere, the sky job writes cross-quarters only
  // when asked, and a live session's stamp reads the village's own seasons.
  // A white-label platform cannot hard-code the north, or the temperate year.
  {
    key: "calendar.year_anchor",
    category: "Calendar",
    label: "The solar event that opens the village year",
    description:
      // This said "Moon 1 begins ...". Those are now the village count's
      // words: Moon 1 is the village's first moon ever, set by
      // `village.first_moon_at`, and it never comes round again. The year's
      // first moon is a different thing and this dial is the one that moves it.
      "The year's first moon begins at the first new moon after this event. Twelve or thirteen moons follow, as the sky gives them, until the first new moon after the next one. Villages in the south often choose the June solstice.",
    type: "choice",
    default: "december_solstice",
    choices: [
      { value: "december_solstice", label: "December solstice" },
      { value: "march_equinox", label: "March equinox" },
      { value: "june_solstice", label: "June solstice" },
      { value: "september_equinox", label: "September equinox" },
    ],
  },
  {
    key: "calendar.hemisphere",
    category: "Calendar",
    label: "Hemisphere",
    description:
      "Which way the seasons turn. Sets which solstice is the longest day and which the shortest, and rotates the example moon names by six months for a village south of the equator.",
    type: "choice",
    default: "north",
    // The dial `placeDependent` was written for: "north" is where the platform
    // starts, and only a village can say whether it is true of them. Keeping
    // the row (server/lib/variables.ts) is what lets the calendar tell an
    // answer from a silence, and the events module's readiness reads exactly
    // that (server/lib/modules.ts).
    placeDependent: true,
    choices: [
      { value: "north", label: "Northern" },
      { value: "south", label: "Southern" },
    ],
  },
  {
    key: "calendar.cross_quarters",
    category: "Calendar",
    label: "Mark the cross-quarter days",
    description:
      "Also put the four midpoints between the solstices and equinoxes on the calendar. Off by default; the quarter days themselves are always shown.",
    type: "boolean",
    default: "false",
  },
  // READ by server/lib/liveSessions.ts (`stampSeason`): the season a live
  // session's stamp names when it opens. The grammar and its parser are
  // shared/villageSeasons.ts, and `validateVariable` below refuses a list it
  // cannot read whole, so the room never guesses at half a list. It sits with
  // the calendar dials (the `calendar.` namespace puts it on the Village
  // Calendar card) because the seasons are a fact about the village's year,
  // the same as the hemisphere the room already reads from there.
  {
    key: "calendar.seasons",
    category: "Calendar",
    label: "Your village's own seasons",
    description:
      "The seasons your village names, each with the day it starts, as Name: MM-DD separated by commas. For example: Planting: 03-01, Harvest: 09-01. A season runs until the next one starts and wraps round the new year, and a name can come back later in the year. Live sessions stamp the season they open in. Leave it blank and the room uses spring, summer, autumn and winter by your hemisphere, or names no season when your land sits in the tropics.",
    type: "text",
    default: "",
    unit: "list",
  },

  // ── Introductions (0086; visible in Admin only while the module is non-off) ──
  //
  // Four knobs, all four READ: the recipient cap and the floor gate every
  // surfacing decision, the window bounds how long a proposal waits, and the
  // retention day drives the sweep's blanking.
  {
    key: "introductions.recipient_daily_cap",
    category: "Introductions",
    label: "Introductions one person receives per day",
    description:
      "Protects busy people, the map relay's per-recipient brake extended to introductions: the relay's received count and the day's surfaced introductions share one day. A match over the cap is held for the sweep, never dropped.",
    type: "integer",
    default: "3",
    min: 1,
    max: 20,
    unit: "introductions",
  },
  {
    key: "introductions.match_floor",
    category: "Introductions",
    label: "Match score floor",
    description:
      "Nothing scoring under this is ever shown. Few good introductions beat many okay ones; raise it when matches feel thin, lower it for a small village where any bridge helps.",
    type: "integer",
    default: "3",
    min: 1,
    max: 20,
    unit: "points",
  },
  {
    key: "introductions.opportunity_days",
    category: "Introductions",
    label: "Days an introduction stays open",
    description:
      "How long both people have to say yes. One gentle reminder after three days; past the window the proposal expires and both intents return to the pool.",
    type: "integer",
    default: "10",
    min: 3,
    max: 60,
    unit: "days",
  },
  {
    key: "introductions.retention_days",
    category: "Introductions",
    label: "Keep match reasoning for",
    description:
      "The sweep blanks an introduction's reasoning sentences, and the words of expired intents, once they are older than this. The record that an introduction happened stays. 0 keeps everything forever.",
    type: "integer",
    default: "90",
    min: 0,
    max: 3650,
    unit: "days",
  },

  // ── Exit: what a departing member keeps, and where the rest goes (R4) ─────
  //
  // A new category, because departure is none of the headings already in this
  // file and the editor groups by `category`. Ring is DERIVED and derives to
  // `open`: "Exit" is outside FOUNDER_CATEGORIES and none of these ten keys is
  // in FOUNDER_KEYS. That is the answer to "Ring 1 or Ring 2" for this block,
  // and it is the community's question to hold: what a leaver keeps is the
  // most community-shaped number in this file.
  //
  // THE DEFAULTS FOLLOW THE FOUNDER'S RULING OF 2026-10-23. "As a general rule
  // members keep their tokens", and asked whether a leaver stays on as a
  // former member or is erased after carrying their voice and equity to
  // Hypha, Rye answered "a if b hasn't already happened". So on the defaults
  // below a leaver keeps every credit, Voice and equity balance, and resolve
  // (`resolveExit`, server/lib/exitResolve.ts) keeps their account as a
  // former member while any of it is held. Recognition is the one kind still
  // settled at 0, because it is a record of thanks and it is what shares the
  // cycle pool. Until that ruling every share defaulted to 0 and every positive
  // balance moved in full to sys:exit-settlement; a village that stored its
  // own values keeps them, and one that never touched a dial inherits these.
  // `shared/gameVariables.test.ts` asserts each of the ten defaults by name,
  // and `server/lib/exitDefaults.test.ts` runs a whole departure on them.
  //
  // TWO THINGS ACT ON THESE. The save-time guard, `exitLeverProblem`
  // (server/lib/exitPolicy.ts), refuses five incoherent combinations with one
  // sentence each, and it now runs inside `setVariable` so a passed proposal
  // meets it as well as an admin. The SETTLEMENT reads the five dials that
  // decide what moves: the four keep shares, the remainder account, the
  // cooling period, and the Voice pair. `exit.vote_over` and
  // `exit.sellback_enabled` are still records of intent and nothing reads
  // them, and their descriptions say so on themselves.
  //
  // applyTiming is left to derive to `instant` for all ten. None of them is a
  // settlement basis and a departure is not a cycle close, so none belongs in
  // CYCLE_APPLY_KEYS. Stated here so a later lane does not add them by reflex.
  {
    key: "exit.keep_pct.credit",
    category: "Exit",
    label: "Share of credits a leaver keeps",
    description:
      "The share of each credit token a departing member keeps when their balance is settled. At 100, where this starts, they keep all of it, by the founder's ruling that members keep their tokens, and a member still holding any stays on as a former member when their exit resolves. At 0 the whole balance moves to the account named in 'Where the rest of a settled balance goes'. At 40 they keep forty percent of every credit token they hold and the village receives the other sixty. This counts by KIND and never by token name, so a village that mints its own credits gets the same answer as one running the platform's. The share is worked out in the token's smallest unit and rounded DOWN, so what a leaver keeps plus what the village receives is exactly what they held, to the last unit. Works with: 'Where the rest of a settled balance goes' and 'Days of cooling before a balance settles'. The settle act records the shares it actually applied onto the exit, so a dial moved afterwards never rewrites what happened.",
    type: "percentage",
    default: "100",
    min: 0,
    max: 100,
    unit: "% kept",
  },
  {
    key: "exit.keep_pct.voice",
    category: "Exit",
    label: "Share of Voice a leaver keeps",
    description:
      "The share of a departing member's Voice that 'What happens to Voice at a departure' is applied to. At 100, where this starts, that is the whole holding, and with keep chosen there, which is where that dial starts, the member keeps all of it. At 0 the whole holding settles to the account named in 'Where the rest of a settled balance goes'. Above 0, the shape of what happens to that share is the other dial's answer: forfeit sends it with everything else, keep leaves it where it is, convert turns it into credits at the rate below. Voice that was earned and Voice that was bought are treated alike, because the ledger holds one balance for both. At forfeit the whole holding moves whatever share you set here.",
    type: "percentage",
    default: "100",
    min: 0,
    max: 100,
    unit: "% kept",
  },
  {
    key: "exit.keep_pct.recognition",
    category: "Exit",
    label: "Share of recognition a leaver keeps",
    description:
      "Here so all four kinds of token are visible in one place. Any value above 0 is refused when you save it, and the refusal says why: recognition is a record of what happened between two people, it stays on the village's books whoever leaves, and a share of it is nothing a leaver can hold. Leave it at 0.",
    type: "percentage",
    default: "0",
    min: 0,
    max: 100,
    unit: "% kept",
  },
  {
    key: "exit.keep_pct.equity",
    category: "Exit",
    label: "Share of equity a leaver keeps",
    description:
      "The share of each equity token this ledger holds, Earned Equity among them, that a departing member keeps when their balance is settled. At 100, where this starts, they keep all of it, by the founder's ruling that members keep their tokens, and a member still holding any stays on as a former member when their exit resolves. At 0 the whole balance moves to the account named in 'Where the rest of a settled balance goes'. The village's equity on Base under Hypha is outside this dial: this ledger holds no rows of it, so there is nothing of it here to settle.",
    type: "percentage",
    default: "100",
    min: 0,
    max: 100,
    unit: "% kept",
  },
  {
    key: "exit.remainder_account",
    category: "Exit",
    label: "Where the rest of a settled balance goes",
    description:
      "The account that receives whatever a departing member does not keep. Exit settlement is where it goes today: a holding account nothing spends, so the village can decide later without deciding now. The treasury is an ordinary vault the village spends from. The last two choices change what a number several pages already print MEANS, and each of them says so on itself. The settle act sends every remainder to the account chosen here, one posting per token, and records on the exit which account received it.",
    type: "choice",
    default: "settlement",
    choices: [
      {
        value: "settlement",
        label: "Held in exit settlement, where it goes today",
        hint: "Nothing spends it. It is a holding account, and the village decides what becomes of it later.",
      },
      {
        value: "treasury",
        label: "Into the village treasury, which the village can spend",
        hint: "An ordinary vault. The treasury has to be funded before it can spend anything, by design, and this funds it.",
      },
      {
        value: "cycle-pool",
        label: "Back into the pool that pays at each cycle close",
        hint: "Choosing this makes the supply figures on the Mint panel and in the token document read as 'outstanding' instead of 'released to date'. That is a real change to what those numbers mean. Choose it only if you mean it.",
      },
      {
        value: "burn",
        label: "Back to the faucet that issued it, so the supply shrinks",
        hint: "Choosing this makes the supply figures on the Mint panel and in the token document read as 'outstanding' instead of 'released to date'. That is a real change to what those numbers mean. Choose it only if you mean it. A token with no faucet has nowhere to go back to, and saving this refuses and names that token.",
      },
    ],
  },
  {
    key: "exit.cooling_days",
    category: "Exit",
    label: "Days of cooling before a balance settles",
    description:
      "How long after a member opens their exit before an admin may settle their balance. At 0, which is today, the sweep is available the moment the exit is open. Above 0 the settle act refuses until that many days have passed and the refusal names the date. This may never exceed the notice period your published exit policy prints, and saving a longer one is refused with both numbers in the sentence, because that page is the highest-stakes copy on the site. The exits table has carried the notice date since the module shipped and no guard ever read it; this is the dial that gives it meaning. The settle act counts from the day the exit opened, and it never holds a balance past the notice date that member's own exit already carries, so a policy edited afterwards cannot extend a hold somebody was told would end.",
    type: "integer",
    default: "0",
    min: 0,
    max: 365,
    unit: "days",
  },
  {
    key: "exit.voice_on_exit",
    category: "Exit",
    label: "What happens to Voice at a departure",
    description:
      "Voice is the one holding that is also standing in the village, so it gets its own answer. Keep is where this starts, by the founder's ruling of 2026-10-23: the member keeps the share set under 'Share of Voice a leaver keeps', and while they hold any of it their exit resolves with the account kept, as a former member. Forfeit sends the share with everything else, which is what a departure did before that ruling. Convert needs a rate under it and a share of Voice the leaver keeps, because only that share converts, so convert with a rate of 0 or a share of 0 is refused. Works with: 'Share of Voice a leaver keeps' and 'Credits per Voice when converting'.",
    type: "choice",
    default: "keep",
    choices: [
      {
        value: "forfeit",
        label: "It goes with everything else",
        hint: "The share settles to the account above, which is what a departure did before the ruling of 2026-10-23.",
      },
      {
        value: "keep",
        label: "The member keeps it",
        hint: "Where this starts. The Voice stays in their account, and the account stays on as a former member while it holds anything of value.",
      },
      {
        value: "convert",
        label: "It becomes credits",
        hint: "Posted as one pair, so a half-finished conversion cannot leave somebody holding neither. The credits come out of the treasury, which has to hold enough of them or the conversion is refused whole. Set the rate below it.",
      },
    ],
  },
  {
    key: "exit.voice_convert_rate",
    category: "Exit",
    label: "Credits per Voice when converting",
    description:
      "How many credits one Voice becomes when 'What happens to Voice at a departure' is set to convert. A rate of 0 with convert chosen is refused when you save it, because a conversion that pays nothing is a forfeit wearing another word. This is read in the convert case alone, so it sits at 0 while the other dial says forfeit. The credits are worked out in the smallest unit of both tokens and rounded DOWN, and a rate too small to pay a single unit converts nothing and says so.",
    type: "decimal",
    default: "0",
    min: 0,
    max: 1000,
    unit: "credits per Voice",
  },
  {
    key: "exit.vote_over",
    category: "Exit",
    label: "Value above which a departure needs the village to agree",
    description:
      "Measured in the token the village already prices things in, the one chosen under 'Which token the pool pays'. 0 means never, which is today: no departure asks anybody. Above 0, a settlement worth more than this would go to the village before it moved. The ballot subject that would carry such a vote belongs to governance and is not built, so this reads 0 in every village until it is, and the test run says as much in plain words.",
    type: "integer",
    default: "0",
    min: 0,
    max: 100000000,
    unit: "in the pool token",
  },
  {
    key: "exit.sellback_enabled",
    category: "Exit",
    label: "A leaver may sell kept credits back to the village",
    description:
      "Whether a departing member can sell the credits they keep back at the price the exchange posts. Off is today, and off is the whole of what the code can do: the exchange buys in one direction only, the send path allows credit-kind tokens between members alone, and no path anywhere pays fiat or treasury value out to a member. Turning this on records what the village intends and opens nothing on its own.",
    type: "boolean",
    default: "false",
  },

  // ── Needs: what this village says it is for, as numbers (R1) ──────────────
  //
  // A new category. A target that is ONE number for the whole village is a
  // dial; a target that is per need is a row in `village_needs`, because there
  // are ten to thirty of those and this surface is a flat searchable list.
  // Ring derives to `open` for the reason the Exit block gives above.
  //
  // TWO OF THE FIVE DEFAULTS WERE LIFTED FROM THE STORE, not from the design.
  // `upsertScopeNeed` (server/lib/needs.ts) used to hardcode `depthTarget ??
  // "satisfied"` and `breadthTargetPct === undefined ? 100`, so those two
  // literals became the defaults here, and a village that never votes still
  // adopts needs at them. Breadth is an INTEGER and not a
  // `percentage`, because `scopeProblem` refuses a fractional percent by name
  // and a dial accepting 50.5 would hand the store a number it will not take.
  //
  // THREE OF THE FIVE ARE READ, all by server/lib/needs.ts at the point of
  // use: `needs.aggregate_floor` through `aggregateFloor` (the aggregate's
  // suppression and the floor the member card prints), and
  // `needs.default_depth_target` and `needs.default_breadth_pct` through
  // `defaultDepthTarget` and `defaultBreadthPct` (the rung and share a need
  // is adopted at when the scope editor names none). The other two,
  // `needs.totality_target_pct` and `needs.launch_requirement`, are named by
  // no server, client or shared file outside this registry and its tests,
  // measured by grepping both keys at this ref. Every description below says
  // what is true today.
  {
    key: "needs.totality_target_pct",
    category: "Needs",
    label: "Share of its members' needs this village aims to meet",
    description:
      "What the village is reaching for, taken over every need it has adopted and every member it is designing for. This figure is DESCRIPTIVE. It sizes nothing, budgets nothing and gates nothing: no pool, no allowance, no payout and no launch check reads it, and none is meant to. It is here so a village can say the number out loud, see it on the test run, and be told when what it has built falls short of it. Ten percent is a good neighbour. A hundred percent is a whole world and needs a whole economy behind it. 0 means nobody has said yet, and the test run says exactly that. This is one of four figures a village is meant to settle before it launches and then leave alone; no code freezes it today, so that is a discipline the village keeps and not a lock the platform applies.",
    type: "percentage",
    default: "0",
    min: 0,
    max: 100,
    unit: "% of needs",
  },
  {
    key: "needs.default_depth_target",
    category: "Needs",
    label: "Rung a need aims for when nobody said otherwise",
    description:
      "The depth a need starts at when the village adopts it without choosing one. The ladder runs Deprived, Unmet, Alive, Satisfied, Thriving, lowest first, and most villages aim at Satisfied across the board and reach for Thriving on two or three. Every need can be moved on its own afterwards; this is only where it starts. The scope editor reads this: a need adopted without a rung is written at whatever this says, and a need adopted WITH one keeps the rung that was named.",
    type: "choice",
    default: "satisfied",
    choices: NEED_DEPTHS.map((d) => ({ value: d, label: NEED_DEPTH_LABELS[d] })),
  },
  {
    key: "needs.default_breadth_pct",
    category: "Needs",
    label: "Share of members a need aims to reach when nobody said otherwise",
    description:
      "How much of the village a need is meant to cover when it is adopted without a figure. 100 means everybody, which is where the platform starts and what the scope editor writes until this moves. Lower it where the village is being honest that a need is met for some and unmet for others. Whole percents only, because the scope table refuses a fraction by name. Every need can be moved on its own afterwards.",
    type: "integer",
    default: "100",
    min: 0,
    max: 100,
    unit: "% of members",
  },
  {
    key: "needs.aggregate_floor",
    category: "Needs",
    label: "Smallest count of members that may be shown",
    description:
      "The smallest number of answers on one need that may appear as a count anywhere in the village. Below it the counts are withheld, and a need the village never adopted is left off the list entirely, so one member's answer cannot put a need only they named in front of everybody. 3 is where the platform starts, and the member's own needs card prints this number into the sentence that says when a count appears. What the floor does is keep a small count out of casual reading. It cannot stop inference: anyone who already knows how the other members answered on a need can subtract those answers from the total and learn the rest, so at a floor of 3, knowing two answers is enough to learn the third. Raise it where members know enough of each other's answers for that to matter.",
    type: "integer",
    default: "3",
    min: 1,
    max: 1000,
    unit: "members",
  },
  {
    key: "needs.launch_requirement",
    category: "Needs",
    label: "Whether naming the village's needs target is asked before launch",
    description:
      "Whether the launch checklist asks a village to name its needs and its target before the launch vote opens. Recommended puts it on the list beside the items a member will feel the absence of, and the vote still opens. There is deliberately no blocking choice: a village that has not named a needs target may still start its Game, and a platform that held the launch over an unanswered target would be the platform deciding what the village needs. What the village is for is a separate question, and it does block: the governing purpose statement is its own row on the launch checklist, and the vote waits for it. Nothing reads this dial until the launch check names it.",
    type: "choice",
    default: "recommended",
    choices: [
      { value: "recommended", label: "Ask for it, and let the vote open anyway" },
      { value: "none", label: "Do not ask" },
    ],
  },

  // ── Journal: the one number a village may read back from it ───────────────
  //
  // READ by server/lib/journal.ts at the point of use, through `pulseFloor`,
  // for the pulse aggregate's suppression and the floor the page prints. The
  // default is PULSE_FLOOR_DEFAULT in shared/journal.ts, which is 1 by ruling
  // (2026-10-02), and the two are pinned together by server/lib/journal.test.ts.
  {
    key: "journal.pulse_floor",
    category: "Journal",
    label: "Members who must answer before a pulse average shows",
    description:
      "How many different members must answer a pulse question in a week before anybody sees that week's average for it. The default is 1, by ruling: a small team still sees its own pulse, and the privacy the village keeps lives in how feedback is written and delivered. Raise it when members know enough of each other's answers that a small average would point at a person. A floor keeps a small count out of casual reading and cannot stop subtraction: somebody who knows how all but one person answered can still read the last answer off the average. Only numbers are ever shown. The words a member writes in the pulse stay in their own journal.",
    type: "integer",
    default: "1",
    min: 1,
    max: 1000,
    unit: "members",
  },

  // ── The hidden map (module hidden-map, shared/hiddenMap.ts) ───────────────
  //
  // READ by server/lib/hiddenMap.ts at the point of use. Every one is a dial
  // like any other, so the village can propose and vote a change.
  {
    key: "hiddenmap.unlock_pins",
    category: "Hidden map",
    label: "Vouched pins that open the whole map",
    description:
      "How many of a member's own planting pins must be vouched for by somebody else before they see every pin on the hidden map. Until then they see only their own. Once a member's map has opened it stays open, so raising this later only asks more of members who have not opened yet. Zero opens the map to every member who can see the module.",
    type: "integer",
    default: "7",
    min: 0,
    max: 100,
    unit: "pins",
  },
  {
    key: "hiddenmap.vouches_per_pin",
    category: "Hidden map",
    label: "Vouches one pin needs before it counts",
    description:
      "How many different members must vouch that a pin is real before it counts toward its owner opening the map. A vouch comes from a member whose own map has opened, or from a keeper of the hidden map while nobody has opened yet.",
    type: "integer",
    default: "1",
    min: 1,
    max: 10,
    unit: "vouches",
  },
  {
    key: "hiddenmap.default_precision",
    category: "Hidden map",
    label: "How exactly a new pin is shown beyond the open members",
    description:
      "The starting choice when a member logs a pin. It decides the finest place anybody outside the open members is ever shown: a downloaded copy at a coarser setting, and the dots a member sees before their map opens when that is switched on. Members whose map has opened always see the exact place. The member can change it on each pin.",
    type: "choice",
    default: "region",
    choices: [
      { value: "region", label: "Region, about 50 km", hint: "The safest. A dot says which part of the country, and nothing nearer." },
      { value: "km", label: "About 1 km", hint: "Close enough to find the area, too coarse to find the spot." },
      { value: "exact", label: "Exact", hint: "Only for places that are safe to be found." },
    ],
  },
  {
    key: "hiddenmap.teaser",
    category: "Hidden map",
    label: "Show dots to members whose map has not opened",
    description:
      "When on, a member who has not opened the map yet sees every other pin as a plain dot, no finer than about 1 km and never finer than the pin's own setting, with no words, photos or stage. When off, they see their own pins and nothing else about anybody's.",
    type: "boolean",
    default: "false",
  },
  {
    key: "hiddenmap.basemap",
    category: "Hidden map",
    label: "What the hidden map is drawn on",
    description:
      "The picture under the pins. Tiles load on each member's own phone from the provider named here, with its credit always on screen, and nothing is stored on the village's server. The provider can see which squares of the world a phone asked for, which is why the zoom below is capped. A grid draws no picture at all and sends nothing anywhere.",
    type: "choice",
    default: "none",
    choices: [
      { value: "none", label: "A grid of latitude and longitude", hint: "Nothing leaves the phone. No coastline, roads or names." },
      { value: "osm", label: "OpenStreetMap", hint: "Roads, places and names, drawn by volunteers. Free for light use with the credit shown." },
      { value: "esri-imagery", label: "Satellite imagery from Esri", hint: "Photographs from above. Free to view with the credit shown." },
    ],
  },
  {
    key: "hiddenmap.basemap_max_zoom",
    category: "Hidden map",
    label: "Closest the picture under the pins will zoom",
    description:
      "The deepest zoom at which tiles are asked for. At 13 one tile covers about 5 km, so the provider learns only which 5 km square a member looked at. Pins are still drawn exactly where they are for members who may see them.",
    type: "integer",
    default: "13",
    min: 2,
    max: 18,
    unit: "zoom",
  },
  {
    key: "hiddenmap.access_log_days",
    category: "Hidden map",
    label: "Days the record of who looked is kept",
    description:
      "Every read of the shared map, every vouch and every copy taken is recorded with who and when, and never where. Rows older than this are deleted.",
    type: "integer",
    default: "90",
    min: 7,
    max: 3650,
    unit: "days",
  },
  {
    key: "hiddenmap.export_hours",
    category: "Hidden map",
    label: "Hours a second member has to approve a copy of the map",
    description:
      "A copy of the hidden map takes two members: one asks, a different one who may approve says yes. After this many hours an unanswered ask expires, and an approved copy the asker has not downloaded expires too.",
    type: "integer",
    default: "24",
    min: 1,
    max: 168,
    unit: "hours",
  },
  {
    key: "hiddenmap.visit_pay_days",
    category: "Hidden map",
    label: "Days between paid return visits to the same pin",
    description:
      "When the village names a quest for return visits, a member's visit to the same pin opens a new claim at most this often, so one tree is visited for its story and never farmed.",
    type: "integer",
    default: "30",
    min: 0,
    max: 365,
    unit: "days",
  },
  {
    key: "hiddenmap.paid_plantings_per_week",
    category: "Hidden map",
    label: "Vouched plantings paid per member each week",
    description:
      "When the village names a planting quest, how many of one member's vouched plantings open a claim in any seven days. A paid planting also needs a photo and two members vouching for it, whatever the vouches setting above says. More plantings wait and open in a later week. 0 pays none.",
    type: "integer",
    default: "5",
    min: 0,
    max: 100,
    unit: "plantings",
  },
  {
    key: "hiddenmap.photo_max_mb",
    category: "Hidden map",
    label: "Largest photo a member may add to a pin",
    description: "The largest single photo, before it is shrunk and every hidden detail in it is removed.",
    type: "integer",
    default: "12",
    min: 1,
    max: 40,
    unit: "MB",
  },

  // ── Task boards (spec section 17, A6) ─────────────────────────────────────
  //
  // READ by server/repos/memberTasks.ts `listIsOn` and every count of who has
  // a board (memberTaskFeedback `syncableLinks` and `redirectPeople`,
  // saberraBridge `bridgeLists`): a member's access row decides, and with no
  // row this does. ON by default because a board that starts off is a board
  // nobody uses, and the end-of-moon recap starts from the board's own marks.
  // Off restores the earlier behaviour exactly. No access rows are written.
  {
    key: "memberTasks.listDefault",
    category: "Journal",
    label: "Every member has a task board unless a steward turns one off",
    description:
      "When on, every member has a task board on their profile unless a steward turns theirs off, and a member linked to Organisational Memory has their tasks brought in. When off, a board stays off until a steward turns it on for that member, which is how boards worked before.",
    type: "boolean",
    default: "true",
  },
  // READ by server/lib/memberTaskBridge.ts `syncMember` and the steward import
  // (server/routes/memberTasks.ts): every NEW task from Organisational Memory
  // lands as an offer the member accepts. OFF by default, which keeps the
  // earlier behaviour exactly; a task the library itself marks proposed is an
  // offer either way (shared/memberTaskImport.ts).
  {
    key: "memberTasks.libraryOffers",
    category: "Journal",
    label: "Tasks from Organisational Memory arrive as offers",
    description:
      "When on, a new task from Organisational Memory waits under Offered to you until the member accepts it, hands it on, or says later. Only accepting puts it on their list. When off, new tasks go straight onto the list, which is how boards worked before. Tasks already on a board are never changed.",
    type: "boolean",
    default: "false",
  },
  // READ by server/lib/memberTaskOffers.ts, the return sweep: an offer nobody
  // has taken up after this many days goes back to its role and onto that
  // circle's agenda items. Never onto another person.
  {
    key: "memberTasks.offerReturnDays",
    category: "Journal",
    label: "Days an offered task waits",
    description:
      "How many days a task offered to a member waits for their answer. After that it leaves their board, goes back to its role, and is added to that circle's agenda items so a person can take it up there. It is never moved onto another person.",
    type: "integer",
    default: "14",
    unit: "days",
    min: 1,
    max: 90,
  },

  // ── The connector: writes the lead approves in the chat ───────────────────
  //
  // READ by server/routes/agentMcp.ts on every `admin_request` call, and by
  // the agent paths list when a person saves it (server/routes/agentAccounts.ts).
  // The ruling and the exact list are in shared/agentAdmin.ts, beside
  // LEAD_APPROVED_WRITES. ON by default since 2026-11-11 (the lead's ruling): the
  // agent's allow-list (agent-admin-paths) is still saved only by a person, and
  // every write still carries a person's approval note, so on opens nothing by
  // itself. With it set off, the connector does only what it did before. No
  // variable under `agents.` is one an agent may set itself.
  {
    key: "agents.lead_approved_writes",
    category: "Connector",
    label: "Our agent may make the changes we approve in the chat",
    description:
      "When on, the village connector, acting for the person who connected it, may write a role's words, draft the wording of its terms, seat and unseat a person, and change the village's own wording, each time a person has approved it in the chat. Every seating names who approved it and quotes the approval, and every admin and founder is told. Pay, money, erasure, secrets, agent accounts and powers stay a person's act. It is on by default because it opens nothing by itself: the list of paths the agent may use is still edited only by a person, and every write still needs the approval note from the person in the chat. Off, the connector does only what it did before.",
    type: "boolean",
    default: "true",
  },

  // READ by server/routes/agentApplicantLetters.ts on every read and every send. ON by default, as the two quoted
  // acts before it are (moving an application on, a conversation's notes): the Anchor's recorded approval of AI
  // agents and the person's own grant both stand in front of it, so on opens nothing by itself.
  {
    key: "agents.send_applicant_letters",
    category: "Connector",
    label: "A person's agent may send the letters they approve to applicants and to people who sent a form",
    description:
      "When on, a person's own agent may send letters to the applicants that person names, close an application with the person's own letter, or answer somebody who sent a form. It shows every letter whole first and acts only on the person's yes, quoted from the chat, and only where the person could do it themselves. It works only once the Anchor has recorded its approval of AI agents and the person has given their agent this permission. Off, no agent sends a letter to an applicant or to somebody who sent a form.",
    type: "boolean",
    default: "true",
  },

  // ── Live Sessions: the room's own words and its usual length ──────────────
  //
  // READ by server/lib/liveSessions.ts: `placeLine` reads the first into the
  // stamp a session takes when it opens, and `defaultDuration` reads the
  // second when the opener names no length. The duration's bounds and default
  // are SESSION_LIMITS in shared/sessions.ts, pinned together by
  // server/lib/liveSessions.test.ts.
  {
    key: "sessions.place_line",
    category: "Live Sessions",
    label: "The place line read at drop in",
    description:
      "One line the facilitator reads out as a live session begins, to honour the land and the place the village meets on. Write it in your village's own words, the way you would say it aloud: whose land this is, what grows here, what the place asks of the people on it. Each session keeps the line it opened with. Leave it blank and the room offers a short neutral sentence instead.",
    type: "text",
    default: "",
    unit: "line",
  },
  {
    key: "sessions.default_minutes",
    category: "Live Sessions",
    label: "How long a live session runs unless its opener says otherwise",
    description:
      "The length a new live session starts with when whoever opens it names none. The room compares its agenda against this, and warns when the items ask for more time than the session has left. The opener can always choose another length between 10 and 480 minutes for one session.",
    type: "integer",
    default: "60",
    min: 10,
    max: 480,
    unit: "minutes",
  },
];

// ── Progression: the ladder's economics and thresholds, GENERATED per stage ──
//
// These defs are derived from GAME_CONFIG.stages at module load, so a fork
// that edits its ladder (the identity plane) automatically gets matching,
// correctly-defaulted variables — the registry stays the single source of
// truth for BEHAVIOUR while the ladder's SHAPE stays identity. Defaults come
// from the config values that were previously hardcoded, so registering these
// changes nothing until a village edits them (the wire-a-knob-at-birth rule).

const STAGE_CHOICES = GAME_CONFIG.stages.map((s) => ({ value: s.id, label: s.name }));

const STAGE_MULTIPLIER_DEFS: VariableDef[] = GAME_CONFIG.stages.map((s) => ({
  key: `progression.multiplier.${s.id}`,
  category: "Progression",
  label: `Sending-budget multiplier: ${s.name}`,
  description: `Multiplies the base Gratitude sending allowance for members at the ${s.name} stage, so a member here gives this many times 'Base sending allowance per cycle' each cycle. Set it to 0 and members at this stage cannot send yet. It moves the per-person ceiling too, because that is a share of the allowance this produces. Works with: 'Base sending allowance per cycle' and 'Share of an allowance any one person can receive', both under Gratitude.`,
  type: "decimal",
  default: String(s.gratitudeMultiplier),
  min: 0,
  max: 100,
  unit: "x base budget",
  applyTiming: "cycle-close",
}));

const STAGE_QUEST_DEFS: VariableDef[] = GAME_CONFIG.stages
  .filter((s) => s.rule.type === "quests")
  .map((s) => ({
    key: `progression.quests_for.${s.id}`,
    category: "Progression",
    label: `Consented quests to reach ${s.name}`,
    description: `How many consented quests advance a member to the ${s.name} stage. Raising it never demotes anyone retroactively on its own: stages are recomputed from live counts.`,
    type: "integer",
    default: String((s.rule as { type: "quests"; min: number }).min),
    min: 1,
    max: 1000,
    unit: "consented quests",
  }));

const UNLOCK_DEFS: VariableDef[] = (Object.entries(STAGE_UNLOCKS) as Array<[string, string]>).map(
  ([cap, stage]) => ({
    key: `progression.unlock.${cap}`,
    category: "Progression",
    label: `Stage that unlocks: ${cap}`,
    description: `Which rung of the ladder grants "${cap}" by progression alone. Roles and badges can still grant it at any stage; "never by stage" makes it role/badge-only. This is the constitution's parameter table, so move rungs deliberately.`,
    type: "choice",
    default: stage,
    choices: [
      ...STAGE_CHOICES,
      { value: "none", label: "Never by stage (role or badge only)" },
    ],
  }),
);

VARIABLES.push(...STAGE_MULTIPLIER_DEFS, ...STAGE_QUEST_DEFS, ...UNLOCK_DEFS);

/**
 * The village's default language (internal spec i18n, US3; C8). Used only when
 * a visitor's browser names no language Village OS offers: a member's own
 * choice and the browser's languages both come first. Open ring, so every
 * member sees it and may propose a change, and a vote can move it (I.3, 0.1).
 * Each choice is labelled in its own language.
 */
VARIABLES.push({
  key: "village.default_locale",
  category: "Language",
  label: "Default language",
  description:
    "The language a visitor sees when their browser asks for none this village offers. A member who picks a language keeps it, and a browser set to a language on offer gets that one first.",
  type: "choice",
  default: "en",
  // From the one registry (shared/i18nLocales.ts), each named in its own
  // language. The docs generator imports this module, so it reads them too;
  // shared/i18nDefaultLocale.test.ts holds them equal to the offered languages.
  choices: LOCALES.map((l) => ({ value: l.tag, label: autonym(l.tag) })),
});

/**
 * Each village chooses which of the platform's languages it offers (the lead,
 * 24 Nov 2026: "the foundations for any other chosen languages"). One switch per
 * language in the registry, on by default, so a language added to
 * shared/i18nLocales.ts arrives with its switch and nothing else to write. The
 * source language has none: it is what every untranslated word falls back to.
 */
VARIABLES.push(
  ...LOCALES.filter((l) => l.tier !== "source").map(
    (l): VariableDef => ({
      key: offerLocaleKey(l.tag),
      category: "Language",
      label: `Offer ${autonym(l.tag)}`,
      description: `Whether visitors and members can read this village in ${autonym(l.tag)}. Off removes it from the language picker; anyone who had chosen it reads the village's default language instead.`,
      type: "boolean",
      default: "true",
    }),
  ),
);

/**
 * CHANGING THE APP'S OWN WORDS IN PLACE (docs/EDIT_WORDS_SPEC.md section 5.3; server/lib/uiWords.ts). Rye, 5 Dec 2026:
 * admins edit text on the app, changes go into a queue, and every 24 hours everything in the queue is applied. Off hides
 * the switch and refuses every write; words already live keep showing. The hour is read in the village's own time zone.
 */
VARIABLES.push(
  {
    key: "words.edit_in_place",
    category: "Platform",
    label: "Let admins change the app's words in place",
    description:
      "On, an admin who may write the village's page words can switch on Edit words, tap any words in the app and change them. A change shows at once for the person who made it and goes live for everyone at the daily publish. Words on sign-in, payment, agreement, leaving and voting screens can never be changed this way. Off hides the switch and refuses every change; words already live keep showing.",
    type: "boolean",
    default: "true",
  },
  {
    key: "words.publish_hour",
    category: "Platform",
    label: "Hour the changed words go live",
    description:
      "The hour of the day, in the village's own time zone, when every waiting change to the app's words goes live for everyone. 0 is midnight and 23 is eleven at night. A founder can also publish at once.",
    type: "integer",
    default: "4",
    min: 0,
    max: 23,
  },
);

/** Lookup by key, for validation and defaults. */
export const VARIABLES_BY_KEY: Record<string, VariableDef> = Object.fromEntries(
  VARIABLES.map((v) => [v.key, v]),
);

// A duplicated key would make VARIABLES_BY_KEY silently keep the last def and
// the admin list show two rows editing one value. With generated defs in the
// registry this is now reachable by a careless fork edit, so it fails LOUD at
// import — on the server at boot, in the client at bundle evaluation.
if (Object.keys(VARIABLES_BY_KEY).length !== VARIABLES.length) {
  const seen = new Set<string>();
  const dupes = VARIABLES.filter((v) => (seen.has(v.key) ? true : (seen.add(v.key), false)));
  throw new Error(`Duplicate game variable key(s): ${dupes.map((d) => d.key).join(", ")}`);
}

// ── Ring + apply-timing resolution ───────────────────────────────────────────

/** Categories whose variables default to founder-held (Ring 1). */
const FOUNDER_CATEGORIES = new Set(["Abuse guards", "Accounts & sessions", "Data lifecycle", "Platform"]);

/** Individual founder-held keys outside those categories: infrastructure,
 *  contract wiring, and privacy windows — not game rules. */
const FOUNDER_KEYS = new Set([
  "tokens.base_rpc_url",
  "tokens.equity_address",
  "tokens.voice_address",
  "governance.hub_url",
  "hypha.org_url",
  "hypha.link_governance",
  "hypha.link_proposals",
  "hypha.link_treasury",
  "hypha.link_members",
  "map.contact_retention_days",
]);

/** The platform ceiling for who may govern this dial. */
export function ringOf(def: VariableDef): VariableRing {
  if (def.ring) return def.ring;
  if (FOUNDER_KEYS.has(def.key)) return "founder";
  if (FOUNDER_CATEGORIES.has(def.category)) return "founder";
  return "open";
}

/** Keys whose mid-cycle change would corrupt a settlement basis. */
const CYCLE_APPLY_KEYS = new Set([
  // The rhythm itself, and it is the strictest case in this set: a mid-cycle
  // change of clock resets every per-cycle budget and cap and can leave the
  // running lunation with no clock able to settle it. Cycle timing is the
  // floor here; `cycleModeSwitchProblem` in shared/cycleClock.ts is the real
  // guard, and it refuses any landing instant that is not a boundary of the
  // outgoing clock with every finished cycle already settled.
  "cycle.mode",
  // The claim dials shape what a member is told they can do THIS season, so a
  // mid-season change would move the goalposts under somebody already counting.
  "economy.voice_claim_threshold",
  "economy.equity_claim_threshold",
  "economy.claims_week_days",
  "economy.claims_week_starts",
  "gratitude.base_budget",
  "gratitude.pool_per_cycle",
  "gratitude.pool_token",
  // The count decides a ceiling measured against an allowance a member is
  // already spending against, so moving it mid-cycle would move that ceiling
  // under somebody who has already given up to the old one.
  "gratitude.full_sends_per_cycle",
  "feed.heart_amount",
  "feed.max_hearts_per_recipient_per_cycle",
  "ledger.admin_mint_cycle_cap",
]);

export function applyTimingOf(def: VariableDef): VariableApplyTiming {
  if (def.applyTiming) return def.applyTiming;
  return CYCLE_APPLY_KEYS.has(def.key) ? "cycle-close" : "instant";
}

/**
 * How critical this dial is. Absent means routine, which is the whole reason
 * the field is optional: 149 dials are ordinary numbers a village tunes while
 * it plays, and marking each of them "routine" by hand would be 149 chances
 * to mark one of them wrong.
 */
export function criticalityOf(def: VariableDef): Criticality {
  return def.criticality ?? "routine";
}

/** Parse a stored string into the type the caller expects. */
export function parseVariable(def: VariableDef, raw: string | undefined | null): number | boolean | string {
  const value = raw ?? def.default;
  switch (def.type) {
    case "boolean":
      return value === "true" || value === "1";
    case "integer":
      return Math.trunc(Number(value) || 0);
    case "decimal":
    case "percentage":
      return Number(value) || 0;
    case "choice":
      return legacyChoice(def.choices, value);
    default:
      return String(value);
  }
}

/**
 * THE GRAMMAR OF A GOVERNANCE WINDOW, and the one place it is written down.
 *
 * `server/lib/governanceWindows.ts` parses the same four shapes into the type
 * the arithmetic uses and re-exports this refusal, so a village can never
 * store a shape the engine cannot read. The ordering check is here as well as
 * the syntax, because `custom:20-5` parses cleanly and names no days at all.
 */
export const GOVERNANCE_WINDOW_SHAPES =
  "always_open, last_days_of_cycle:N, last_days_of_season:N, or custom:FROM-TO counting days from the start of the cycle";

export function governanceWindowSyntaxProblem(raw: string): string | null {
  const text = String(raw ?? "").trim();
  const bad = `A governance window is one of ${GOVERNANCE_WINDOW_SHAPES}.`;
  if (text === "always_open") return null;
  const last = /^last_days_of_(cycle|season):(\d{1,3})$/.exec(text);
  if (last) return Number(last[2]) >= 1 ? null : bad;
  const custom = /^custom:(\d{1,3})-(\d{1,3})$/.exec(text);
  if (custom) return Number(custom[1]) >= 1 && Number(custom[2]) >= Number(custom[1]) ? null : bad;
  return bad;
}

/**
 * Validate a proposed value. Returns an error message, or null when acceptable.
 * Runs on the server before any write, and is exported so Admin can show the
 * same message without a round trip.
 */
export function validateVariable(def: VariableDef, raw: string): string | null {
  // First, before any type rule: a dial whose value moved into the sealed
  // store takes its default (which is how its old row is cleared) and nothing else.
  if (def.movedToSecret && raw !== def.default) return MOVED_TO_SECRET_SENTENCE;
  if (def.type === "boolean") {
    return ["true", "false", "1", "0"].includes(raw) ? null : "Must be true or false.";
  }
  if (def.type === "choice") {
    const allowed = (def.choices ?? []).map((c) => c.value);
    return allowed.includes(raw) ? null : `Must be one of: ${allowed.join(", ")}.`;
  }
  /*
   * A paragraph, judged on what will actually be STORED.
   *
   * The length is measured after normalising rather than before, because the
   * write path normalises too: judging the raw string would refuse a value
   * that is under the cap the moment its carriage returns come off, and a
   * refusal a person cannot see the cause of is the worst kind.
   *
   * No per-key grammar below it, on purpose. The rules under `text` exist for
   * values that are addresses, URLs and windows; a paragraph is prose, and the
   * only thing the platform has to promise about prose is that it is stored as
   * typed and rendered as text rather than as markup. That promise is kept at
   * the render sites (client/src/components/LongText.tsx).
   */
  if (def.type === "longtext") {
    const stored = normaliseLongText(raw);
    if (stored.length > LONGTEXT_MAX) {
      return `Too long (${LONGTEXT_MAX} characters maximum, this is ${stored.length}).`;
    }
    // The one longtext that is a grammar rather than prose: a role's
    // prerequisites (shared/rolePrerequisites.ts). A typo would quietly open a
    // role that should ask for something, so it is refused at the door.
    if (def.key === PREREQUISITES_KEY) return prerequisitesProblem(stored);
    // The village's words an applicant reads on the application: held here, never cut on the form (shared/applyLimits.ts).
    const forApplicants = villageWordsProblem(def.key, stored);
    if (forApplicants) return forApplicants;
    return null;
  }
  if (def.type === "text") {
    // A list of role ids is held to its own rule and its own cap (shared/proposalAskedRoles.ts), never a line's 255.
    if (ROLE_ID_LIST_KEYS.includes(def.key)) return askedRolesProblem(raw);
    if (raw.length > 255) return "Too long (255 characters maximum).";
    /*
     * A village's link dials (`org.*_link`) are read through `safeHref`
     * (shared/otherWays.ts), which shows nothing for a value that is not a page
     * of this site or an https address. Saving "village.example/webinar" used to
     * succeed and then render no link anywhere, with nothing saying why. The
     * same rule is held here, at the door, so the person sees the reason.
     */
    if (((def.key.startsWith("org.") && def.key.endsWith("_link")) || def.key.startsWith("entrance.background_")) && raw.trim() !== "") {
      const v = raw.trim();
      const sitePage = v.startsWith("/") && !v.startsWith("//");
      if (!sitePage && !/^https:\/\/[^\s]+$/i.test(v)) return "Must be a page of this site, such as /steward, or an address that starts with https://. Leave it blank for none.";
    }
    /*
     * A governance window is a grammar, and a typo in it would close a whole
     * kind of proposal with nothing saying why. The SYNTAX is checked here so
     * every write path gets it; the cross-key rule (a window has to be longer
     * than `governance.vote_days`, or no vote could ever fit inside it) needs
     * a second value and lives in `windowShapeProblem`,
     * server/lib/governanceWindows.ts, called from `validateChangeSet`.
     */
    if (def.key.startsWith("governance.window_") && governanceWindowSyntaxProblem(raw)) {
      return governanceWindowSyntaxProblem(raw);
    }

    // The first moon must be a date the platform can read, or blank. A value
    // it cannot read stops the whole village counting rather than guessing an
    // anchor (server/lib/villageMoon.ts says why), so the typo is refused
    // here, at the only door that writes it.
    if (def.key === "village.first_moon_at" && !isAnchorDateAcceptable(raw)) {
      return "Must be a date such as 2026-03-19, or blank to count from the moon this village launched under.";
    }
    // A village's seasons are a list or they are nothing. A part the room
    // could not read would stretch the season before it over months, with
    // nothing saying why, so the whole list is refused here instead
    // (shared/villageSeasons.ts holds the grammar). Blank passes.
    // Who hears about a crash is a list of addresses or it is blank (shared/crashAlerts.ts).
    if (def.key === CRASH_ALERT_RECIPIENTS_KEY) {
      const problem = crashAlertRecipientsProblem(raw);
      if (problem) return problem;
    }
    if (def.key === "calendar.seasons") {
      const problem = villageSeasonsProblem(raw);
      if (problem) return problem;
    }
    /*
     * A CURRENCY LIST IS CODES OR IT IS NOTHING (ruling 23).
     *
     * This dial decides what a redemption is counted in, and every rate, fee
     * and cap is read through it. A typo here would not fail loudly: an
     * unknown code formats as a plain number with the code beside it
     * (`shared/money.ts`), so "CFC" would quietly become a currency this
     * village appears to pay in and no rate could ever be found for it. Blank
     * is the real default and means the project's own currency.
     */
    if (def.key === "ledger.org_redemption_currencies") {
      const codes = raw.split(",").map((c) => c.trim());
      if (!raw.trim() || codes.some((c) => !/^[A-Za-z]{3}$/.test(c))) {
        return "Must be three-letter currency codes separated by commas, such as USD or USD, EUR. The first is the one the rate is written in.";
      }
      if (new Set(codes.map((c) => c.toUpperCase())).size !== codes.length) return "Each currency can only be listed once.";
    }
    if (def.key === "redemption.currencies" && raw.trim() !== "") {
      const codes = raw.split(",").map((c) => c.trim());
      if (codes.some((c) => !/^[A-Za-z]{3}$/.test(c))) {
        return "Must be three-letter currency codes separated by commas, such as CRC or USD, CHF. Leave it blank to use this project's own currency.";
      }
      const seen = new Set(codes.map((c) => c.toUpperCase()));
      if (seen.size !== codes.length) return "Each currency can only be listed once.";
    }
    /*
     * A REMINDER LIST IS MINUTES OR IT IS NOTHING. A typo here would not fail
     * loudly: every gathering reminder in the village reads this list, so
     * "1440;120" or "a day before" would quietly send no reminders at all.
     * Blank is a real answer and means none. Ten minutes is the floor, since a
     * reminder that lands as the gathering starts reminds nobody, and two weeks
     * is the ceiling.
     */
    if (def.key === "comms.event_reminder_minutes" && raw.trim() !== "") {
      const parts = raw.split(",").map((p) => p.trim());
      const minutes = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : NaN));
      if (minutes.some((m) => !Number.isInteger(m) || m < 10 || m > 20160)) {
        return "Must be whole minutes before the start, separated by commas, such as 1440,120. Each one from 10 to 20160, or leave it blank for none.";
      }
      if (minutes.length > 4) return "At most four reminders for one gathering.";
      if (new Set(minutes).size !== minutes.length) return "Each reminder time can only be listed once.";
    }
    // Contract addresses must look like addresses, or a typo silently reads a
    // balance from nowhere and the member sees zero holdings.
    if (def.key.endsWith("_address") && raw !== "" && !/^0x[a-fA-F0-9]{40}$/.test(raw)) {
      return "Must be a valid contract address (0x followed by 40 hex characters), or blank.";
    }
    // governance.hub_url carries the shared governance secret on every
    // request that uses it (server/index.ts's link-hypha route sets the
    // header `x-governance-hub-secret` to `secretValue("governance_hub_secret")`
    // on every POST to this URL). The generic `_url` loopback exemption two
    // lines below exists for a local RPC node (anvil, hardhat), which is
    // http by nature and never carries a credential - that reasoning does
    // not hold here, and letting it apply here would let a founder-ring
    // value point a real secret at 127.0.0.1/localhost in the clear. This
    // key gets NO loopback exemption: https, unconditionally, or blank.
    if (def.key === "governance.hub_url" && raw !== "" && !/^https:\/\/\S+$/.test(raw)) {
      return "Must be an https URL, or blank. This value is sent alongside the shared governance secret on every request, so plain http (including a loopback address) is never allowed here.";
    }
    if (def.key.endsWith("_url") && raw !== "" && !/^https:\/\/\S+$/.test(raw)) {
      // Loopback is exempt: a local RPC node (anvil, hardhat, a test stub)
      // is http by nature and never crosses a network boundary.
      if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/\S*)?$/.test(raw)) {
        return "Must be an https URL (plain http is allowed only for 127.0.0.1/localhost).";
      }
    }
    return null;
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) return "Must be a number.";
  if (def.type === "integer" && !Number.isInteger(n)) return "Must be a whole number.";
  if (def.min !== undefined && n < def.min) return `Must be at least ${def.min}.`;
  if (def.max !== undefined && n > def.max) return `Must be at most ${def.max}.`;
  return null;
}
