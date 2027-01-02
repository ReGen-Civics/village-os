/**
 * THE ADMIN HELPER, the pure half (2026-11-09).
 *
 * The village's guide (under the name the village gave it, or Sera) in a
 * panel beside Admin. It answers "how do I", finds the right page or setting,
 * explains what a control does, and proposes ONE change at a time for the
 * admin to apply. The server half is server/routes/adminHelper.ts; the panel
 * is client/src/components/admin/AdminHelperPanel.tsx.
 *
 * Shared because both sides read it: the client sends the Admin map it is
 * showing (the tabs this admin can actually open), and the server ranks that
 * map and the game dials against the question. Pure: no I/O, no clock.
 *
 * WHAT IT MAY READ (the coordinator's guardrail, 2026-11-09, from Rye's
 * role-journey rule "no AI in selection"). Settings, help text and the SHAPE
 * of the org chart; and, since Rye's answer of 30 Nov 2026 ("the can have the
 * number and information so they can tell me if I ask for it and help me
 * process the MANY applications"), the applications the person asking may open,
 * exactly as the Gate shows them to that person, without any voice, score or
 * vote (server/lib/guideApplications.ts). Since Rye's word of 11 Dec 2026
 * ("Also be able to scan mine and other members' comments with Scarlet and help
 * do the follow-ups that we mention in there"), the members' comments on those
 * same applications too, as the Gate shows them to that person
 * (server/lib/guideComments.ts). She tells and helps; she never ranks, scores,
 * selects or recommends anyone. She writes nothing herself: she PREPARES an act
 * on an application and the person presses Approve, which runs it as them
 * through the page's own route (shared/guideActs.ts). Never interview
 * scores, role terms or pay, or any other person's details: the server's tool
 * layer refuses those reads by name (`DENIED_READS`, server/routes/adminHelper.ts),
 * and the dial search below leaves out every money and selection dial.
 *
 * WHAT IT MAY PROPOSE. A game dial (shared/gameVariables.ts), and only one
 * that is not about money. Money actions stay manual (the brief, 2026-11-09:
 * role.pay, cash.pay, budgets, exchange, redemption), so a dial in a money
 * category, or whose key names pay, price, cash, budget, mint, exchange,
 * redemption or a fee, is refused here before a card is ever drawn. So is a
 * dial whose value moved into the sealed secrets. The Apply button then goes
 * through `PUT /api/admin/variables/:key`, the dial's own route, with every
 * guard it already has (who may act, the founder override, the ledger). The
 * model never writes.
 *
 * THE RULES ARE A VALUE (`GuideRules`; the founder, 27 Nov 2026). Everything
 * above is `TODAYS_RULES`, and every rule function answers under it unless it
 * is handed another. With the village's dock on the rules are WIDE: the guide
 * sees every dial that is not sealed, money and selection dials among them,
 * and may advise on any of them (`buildAdvice`: a card with no apply). With
 * the village's money dial on as well (`MONEY_SWITCH`, which ships on and a
 * village may turn off) she may place a value for a village-wide money dial on
 * the save bar, for a person to save. Never, under any rules: a money dial in
 * free text (it names where value goes or who holds it), a dial about choosing
 * people, a sealed or withheld dial, a dial under `agents.`, or one of her own
 * three switches. Pay, payments and anything about one person are not dials,
 * and nothing here reaches them.
 *
 * AN ADVICE CARD NEVER CARRIES A VALUE SHE SUGGESTED for three kinds of dial
 * (`adviceYours`): her own three switches and any dial under `agents.`, and a
 * money dial in free text. Hostile text that fools the model cannot put "turn
 * the agents' writes on", or an address, onto a card a person reads: the card
 * says what the setting is and what it holds now, and for free text it says
 * the value is the person's to type.
 */
import { VARIABLES_BY_KEY, validateVariable, withheldFromPublic, type VariableDef } from "./gameVariables";
import { legacyChoice } from "./choiceValue";
import type { HelperActCard } from "./guideActs";

/** One page of Admin as the panel saw it in the nav. */
export interface HelperTab {
  key: string;
  label: string;
  /** The nav group it sits under ("Who runs this village"). */
  group: string;
  /** Its one-line purpose, the same words as "What is this?". */
  help: string;
}

/** A dial as the helper reads it: what it is, and what it is set to now. */
export interface HelperDial {
  key: string;
  label: string;
  category: string;
  description: string;
  type: string;
  value: string;
  isDefault: boolean;
  min?: number;
  max?: number;
  choices?: Array<{ value: string; label: string }>;
  unit?: string;
}

/** The card the panel draws for a proposed change. */
export interface HelperProposal {
  key: string;
  label: string;
  category: string;
  from: string;
  to: string;
  why: string;
  /** The admin route the Apply button calls, so the card says where it goes. */
  applyPath: string;
}

/**
 * ADVICE ON ONE SETTING (the founder, 27 Nov 2026: she may advise and suggest;
 * the act stays a person's). What it is set to now, the value she suggests
 * when she has one the dial would take, and why. It carries no route, path,
 * address or tab: the page reaches the control from `key`, the way a proposal
 * card's "Take me there" does. It is never applied and never put on the save
 * bar.
 */
export interface HelperAdvice {
  key: string;
  label: string;
  category: string;
  now: string;
  /** The value she suggests, when the dial would take it and it changes something; else null. Always null where `yours` is set. */
  suggested: string | null;
  /**
   * Set where a rule keeps every suggested value off this card, whatever the model sent (`adviceYours`): the value is
   * the person's alone to give. "address": free text that holds an address. "text": any other free text the money rule
   * holds (an account, a token name, a currency list). "own": one of her own switches, or the agents' settings.
   */
  yours: AdviceYours | null;
  why: string;
}

/** Why an advice card carries no value she suggested. */
export type AdviceYours = "address" | "text" | "own";

/**
 * A PRESS THAT IS A PERSON'S ALONE, said before the press (the overseer, 28 Nov
 * 2026; server/lib/guidePress.ts). She named an act the registry says a person
 * presses, and nothing else of hers is on this card. `consequence` is what the
 * press moves, each line read by the server from the village's own records in
 * the Ledger's voice: the fact, the amount, where it goes. Empty where it
 * moves nothing. `about` is the thing a line is about (a draft's title), kept
 * beside the sentence and never inside it. There is no apply: the one control
 * takes the person to the act's own place.
 */
export interface HelperPress {
  /** The act's address in the registry (shared/adminActs.ts). */
  act: string;
  /** The act's own title there. */
  title: string;
  consequence: Array<{ about: string | null; line: string }>;
  /** Who is told when it goes out, in the act's own line. */
  tells: string;
  /** Where the person presses it: the registry's own address for the act. */
  href: string;
}

/**
 * A change the guide drafted for the review page (the dock, 27 Nov 2026;
 * server/lib/guideFiling.ts). It is not a dial, so it cannot go on the save
 * bar: "Send to review" files it into the queue at /admin/proposals, where a
 * person accepts it. The guide applies nothing.
 */
export interface HelperFiling {
  /** What it changes, in one sentence. */
  summary: string;
  /** Where it lands, as the review page names it ("Library", "Resident page"). */
  where: string;
  /** What it would set, field by field, for the card. */
  fields: Array<{ label: string; value: string }>;
  /** The change exactly as the server read it, signed for the person who asked. Send to review hands this back. */
  ticket: string;
}

/** What "Send to review" answers (POST /api/admin/helper/file). */
export interface HelperFiled {
  /** filed: waits on the review page. waiting: the same change already waits there. held: held before review, with the reason. */
  state: "filed" | "waiting" | "held";
  /** The short code the review page shows, such as B-27.1, when it has one. */
  code: string | null;
  /** A sentence for the card, when the queue had something to say. */
  words: string;
  reviewAt: string;
}

/** The ask route's answer. */
export interface HelperAnswer {
  reply: string;
  /** A page to open, from the tabs the panel sent. */
  open: { key: string; label: string } | null;
  proposal: HelperProposal | null;
  /** Why a proposed change was not drawn as a card, in plain words. */
  refused: string | null;
  /** Which readers the guide opened, for the transparency line. */
  consulted: string[];
  /** A change drafted for the review page. Only ever sent while the village's dock is on. */
  filing?: HelperFiling | null;
  /** Advice on a setting, with no apply. Only ever sent while the village's dock is on. */
  advice?: HelperAdvice | null;
  /** What a press that is a person's alone would do, said before it. Only ever sent while the village's dock is on. */
  press?: HelperPress | null;
  /**
   * Acts on applications she prepared, each for the person to Approve, Edit or Skip (Rye, 11 Dec 2026;
   * shared/guideActs.ts). Only ever sent while the village's dock is on, and never to an agent account or the connector.
   */
  acts?: HelperActCard[];
  /** Why an act she prepared was not drawn as a card, in plain words, one per act. */
  actsRefused?: string[];
  /**
   * The long notes and comments she had only part of for this answer (server/lib/guideComments.ts, `fitComments`). The
   * server counts them, so the dock says it whatever she wrote. Absent when she had every word.
   */
  inPart?: ReadInPart[];
}

/** One long note or comment read in part: whose application, who wrote it, and about how many minutes of how many. */
export interface ReadInPart {
  name: string;
  by: string;
  read: number;
  of: number;
}

/**
 * Who answers. `anthropic` is the village's own Anthropic key, and wins when
 * it is set. `sera` is the org memory service's agent, reached through the
 * village's Saberra connection, used when there is no Anthropic key.
 */
export type HelperProvider = "anthropic" | "sera";

/**
 * The status route's answer. `on` needs the village's switch (the dial
 * `platform.admin_helper`, ON by default) and an AI to answer: the village's
 * own Anthropic key, or a working Sera connection. `off` says which is
 * missing, switch first, so the panel names the right step; the Admin
 * banner asks for the key.
 */
export interface HelperStatus {
  on: boolean;
  guide: string;
  off: "switch" | "key" | null;
  provider: HelperProvider | null;
  /**
   * Every provider that could answer right now, default first. Two entries
   * means the admin may choose (Rye, 2026-11-09: "When both the anthropic key
   * and sera are set we should be able to choose between them").
   */
  available: HelperProvider[];
  /** The name each provider answers under. */
  names: Partial<Record<HelperProvider, string>>;
  /**
   * The village turned the guide's dock on (`DOCK_SWITCH`): Admin and the road
   * to launch draw the dock in place of the helper panel and the launch guide.
   * Absent while it is off, so an off village's answer is what it always was.
   */
  dock?: boolean;
  /**
   * Only with the dock on: the village has no Anthropic key of its own, and
   * its own model answers on a key the platform lends for now. The page says
   * so, and never says "your village's own key" of a key that is not.
   */
  lent?: boolean;
  /** Only with the dock on: the rules the guide answers under, so the page can say what is true of her. */
  rules?: GuideRules;
}

/** The provider a request asked for, when it is one that could answer; else the default. */
export function chooseProvider(asked: unknown, available: readonly HelperProvider[]): HelperProvider | null {
  return available.find((p) => p === asked) ?? available[0] ?? null;
}

/** The village's own switch for the helper. Ships on; a village may turn it off. */
export const HELPER_SWITCH = "platform.admin_helper";

/** The village's switch for the guide's dock (shared/gameVariables.ts). Automatic until a village chooses. */
export const DOCK_SWITCH = "platform.admin_guide_dock";

/**
 * WHETHER THE DOCK IS ON, the one rule (Rye, 28 Nov 2026: "On by default IF they start their village by offering
 * their agent key, if they don't then they're switching it off until they add it").
 *
 * `saved` is what the dial holds: "true" or "false" when the village chose (the old "1" and "0" read as On and Off), anything else (the stored "auto")
 * when it never did. A choice always wins. With no choice the dock follows the village's OWN AI key: on with it,
 * off without it. The platform's lent key never turns the dock on by itself; it answers only for a village that
 * chose On. Adding a key later turns an undecided village's dock on, and never overrides a saved Off.
 */
export function guideDockOn(saved: unknown, hasOwnKey: boolean): boolean {
  // A village that saved On or Off before the dial became a choice holds "1", "0", a boolean or "TRUE": still a choice.
  const choice = legacyChoice([{ value: "true" }, { value: "false" }], saved);
  if (choice === "true") return true;
  if (choice === "false") return false;
  return hasOwnKey;
}

/**
 * The village's switch for money settings (shared/gameVariables.ts): with the
 * dock on, whether the guide may place a village-wide money setting on the
 * save bar. Ships ON, and a village may turn it off (Rye, 30 Nov 2026, answering the coordinator's question 18 ("Scarlet's money setting ... Suggestion: land it switched off"): "switched on"). The dock
 * itself is on by default once a village has its own AI key (guideDockOn
 * above). It does nothing while the dock is off.
 */
export const MONEY_SWITCH = "platform.admin_guide_money";

// ── The rules, as a value ───────────────────────────────────────────────────

/** The rules the guide answers under. The server makes this from the village's two dials; nothing a model says changes it. */
export interface GuideRules {
  /** The dock's rules: she sees every dial that is not sealed, and may advise on any of them. */
  wide: boolean;
  /** She may place a village-wide money dial on the save bar. Only ever true with `wide`. */
  moneyDials: boolean;
}

/** The rules as they always were, and as they stay with the dock off. */
export const TODAYS_RULES: GuideRules = { wide: false, moneyDials: false };

// ── The map the panel sends ─────────────────────────────────────────────────

export const MAX_TABS = 200;
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/**
 * The tabs the client sent, bounded and stripped to plain strings. A key is
 * the shape every Admin tab key has (lowercase words and dashes), so nothing
 * odd can ride a key into an "open this page" link.
 */
export function cleanTabs(incoming: unknown): HelperTab[] {
  if (!Array.isArray(incoming)) return [];
  const out: HelperTab[] = [];
  const seen = new Set<string>();
  for (const t of incoming.slice(0, MAX_TABS)) {
    const key = clip((t as any)?.key, 60);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(key) || seen.has(key)) continue;
    const label = clip((t as any)?.label, 60);
    if (!label) continue;
    seen.add(key);
    out.push({ key, label, group: clip((t as any)?.group, 60), help: clip((t as any)?.help, 200) });
  }
  return out;
}

// ── Money stays manual ──────────────────────────────────────────────────────

/** Dial categories that are about money, value or pay. */
export const HANDS_OFF_CATEGORIES: readonly string[] = [
  "Ledger",
  "The Mint",
  "Tokens",
  "Payments",
  "Exchange",
  "Gratitude",
  "Exit",
  "Stays",
];

/** A dial key naming money, whatever category it sits in. */
const MONEY_KEY = /(pay|price|cash|budget|mint|exchange|redeem|redemption|fee|wage|reward|treasur|fund|loan|dues|token|credit|ledger)/i;

/** A dial about choosing people for roles: applications, interviews, terms. No AI in selection. */
const SELECTION = /(applica|applicant|candidate|interview|selection|shortlist|role_term|seat_term|term_length|term_months|term_days)/i;

/** A dial by its key, or undefined. Only a key the registry itself holds: a word every object answers to is not a dial. */
function dialOf(key: string): VariableDef | undefined {
  return Object.prototype.hasOwnProperty.call(VARIABLES_BY_KEY, key) ? VARIABLES_BY_KEY[key] : undefined;
}

type Named = Pick<VariableDef, "key" | "label" | "category">;
const aboutMoney = (def: Named) => HANDS_OFF_CATEGORIES.includes(def.category) || MONEY_KEY.test(def.key);
const aboutChoosing = (def: Named) => SELECTION.test(def.key) || SELECTION.test(def.label);

/**
 * A MONEY DIAL IN FREE TEXT. One rule, read twice: `proposalRefusal` keeps it off the save bar under every rule set,
 * and `adviceYours` keeps any value she suggested off its advice card. Free text is where an address, an account or
 * a token name is typed, so it is where hostile text would aim.
 */
function isFreeTextMoney(def: Named & Pick<VariableDef, "type">): boolean {
  if (def.type === "text" || def.type === "longtext") {
    return aboutMoney(def);
  }
  return false;
}

/** The same question, for a test that holds the table below to it: is this dial free text the money rule holds? */
export function holdsFreeTextMoney(def: Named & Pick<VariableDef, "type">): boolean {
  return isFreeTextMoney(def);
}

/** What one free-text money dial names. */
export type FreeTextNames = "address" | "destination" | "nothing";

/**
 * FREE TEXT ABOUT MONEY, DIAL BY DIAL (the coordinator, 28 Nov 2026). The money rule holds a dial by its category or
 * by a word in its key, and neither says what the text NAMES. This table does, one entry a dial, each with one line
 * saying why:
 *
 *   "address"      it names where value goes, and what is typed is an address
 *   "destination"  it names where value goes or who holds it some other way: a token, a currency, an account, a link
 *   "nothing"      it is free text about money that names no destination: a date, a tag, a window, words about pay
 *
 * WHAT FOLLOWS FROM A SIDE, and nothing else: the sentence a refusal uses (`proposalRefusal`), and the line an
 * advice card shows where a value of hers would stand (`adviceYours`). No side lets her prepare the dial or put a
 * value of hers on its card: every dial here is free text about money, refused under every rule set.
 *
 * A NEW FREE-TEXT MONEY DIAL IS PLACED HERE THE DAY IT IS ADDED. The test fails by the dial's key until it is, and
 * fails on an entry whose dial is gone. Until then it reads as "nothing", the one sentence that is true of any dial.
 */
export const FREE_TEXT_MONEY: Readonly<Record<string, { names: FreeTextNames; why: string }>> = {
  "tokens.equity_address": { names: "address", why: "The contract address of the equity token." },
  "tokens.voice_address": { names: "address", why: "The contract address of the governance token." },
  "hypha.treasury_address": { names: "address", why: "The address that holds the treasury." },
  "hypha.token_factory_address": { names: "address", why: "The contract that says whether a token may be linked." },
  "tokens.base_rpc_url": { names: "destination", why: "The endpoint balances are read from. It is sealed, so no card and no sentence here is ever read for it." },
  "hypha.link_treasury": { names: "destination", why: "The link people follow to the treasury." },
  "economy.hypha_space": { names: "destination", why: "The space that claims to move real value are raised into." },
  "gratitude.pool_token": { names: "destination", why: "The token the pool pays out." },
  "feedback.thanks_token": { names: "destination", why: "The token thanks for fixes are paid in." },
  "governance.weight_token": { names: "destination", why: "The token whose holders weigh a vote." },
  "redemption.tokens": { names: "destination", why: "The tokens that may be turned into money." },
  "ledger.org_redemption_currencies": { names: "destination", why: "The currencies a venture is paid out in." },
  "redemption.currencies": { names: "destination", why: "The currencies a member is paid out in." },
  "budgets.village_circle_id": { names: "destination", why: "The circle that holds the budget lines for the whole village." },
  "economy.claims_week_starts": { names: "nothing", why: "Four dates a year. A date sends value nowhere." },
  "stay.work_exchange_tag": { names: "nothing", why: "A tag that marks which Quests earn credits. The reward lives on each Quest." },
  "redemption.process_text": { names: "nothing", why: "The village's own words on how redemption works, read by members." },
  "governance.window_mint_rule": { names: "nothing", why: "The window a vote on minting opens in." },
  "org.pay_shape": { names: "nothing", why: "The shares of pay every role card shows, as percents and never an amount." },
  "org.pay_shape_at_risk": { names: "nothing", why: "One line of words under the pay shape." },
  "org.pay_shape_note": { names: "nothing", why: "One line of words under the pay shape." },
  "feed.category_slug": { names: "nothing", why: "A forum category. The money rule reads the word feed as a fee." },
};

/** What this free-text money dial names. A dial the table does not hold yet names nothing, until somebody places it. */
function freeTextNames(def: Pick<VariableDef, "key">): FreeTextNames {
  return Object.prototype.hasOwnProperty.call(FREE_TEXT_MONEY, def.key) ? FREE_TEXT_MONEY[def.key].names : "nothing";
}

/** One of her own three switches, or a dial under `agents.`: what she may do, and what the agent accounts may do. */
function isOwnOrAgents(def: Pick<VariableDef, "key">): boolean {
  if (def.key === HELPER_SWITCH || def.key === DOCK_SWITCH || def.key === MONEY_SWITCH || def.key.startsWith("agents.")) {
    return true;
  }
  return false;
}

/**
 * WHY AN ADVICE CARD FOR THIS DIAL MAY CARRY NO VALUE SHE SUGGESTED, or null when it may carry one. A rule about the
 * dial, the same under every rule set and whatever the model sent:
 *
 *   "own"      one of her own switches or the agents' settings: the village's decision, and a card never argues for it
 *   "address"  a money dial in free text that names an address (`FREE_TEXT_MONEY`): where value goes
 *   "text"     any other money dial in free text: a token, a currency list, a tag, a line about pay
 */
export function adviceYours(def: VariableDef): AdviceYours | null {
  if (isOwnOrAgents(def)) return "own";
  if (isFreeTextMoney(def)) return freeTextNames(def) === "address" ? "address" : "text";
  return null;
}

/**
 * Whether the guide may see this dial at all. NEVER, UNDER ANY RULES, A SEALED
 * ONE: a dial whose value moved into the secrets, or one that is withheld
 * because it can carry a key or people's private details. She may still say
 * that it exists and where a person changes it (`proposalRefusal`). Of the
 * rest: under the wide rules every dial, and under the rules as they always
 * were no dial about money or about choosing people.
 */
export function guideMaySee(def: (Named & Pick<VariableDef, "movedToSecret" | "withheld">) | undefined, rules: GuideRules = TODAYS_RULES): boolean {
  if (!def || def.movedToSecret || def.withheld) return false;
  return rules.wide || (!aboutMoney(def) && !aboutChoosing(def));
}

/**
 * Why the helper may not propose a change to this dial, or null when it may.
 * The sentence lands in the panel, so it is written for the admin. It is the
 * server's own plain sentence and never the guide's voice: what is true, and
 * what the person can do.
 *
 * Asked in this order. These hold under every rule set: a dial Admin does not
 * know, a sealed one, a withheld one, her own three switches, and any dial
 * under `agents.`. A money dial is refused unless the rules open money dials,
 * and then only free text is. Free text that names where value goes or who
 * holds it (`FREE_TEXT_MONEY`: an address, a token, a currency, an account)
 * says so. Free text about money that names no destination (a date, a tag,
 * words about pay, or `feed.category_slug`, which the pattern's "fee" catches
 * inside "feed") is told only what is true of it: it stays in the person's
 * hands, and where to change it.
 * A dial about choosing people is refused under every rule set, a money dial
 * that is also about choosing people among them.
 */
export function proposalRefusal(def: VariableDef | undefined, rules: GuideRules = TODAYS_RULES): string | null {
  if (!def) return "That is not a setting Admin knows.";
  if (def.movedToSecret) return `${def.label} lives in the sealed connections now, so change it under Integrations yourself.`;
  if (def.withheld) return `${def.label} can hold a key or people's private details, so only a person changes it: open Game Mechanics to set it.`;
  if (def.key === HELPER_SWITCH) return "The helper cannot switch itself on or off. That is the village's decision, made under Game Mechanics.";
  if (def.key === DOCK_SWITCH) return "The guide cannot turn its own dock on or off. That is the village's decision, made under Game Mechanics.";
  if (def.key === MONEY_SWITCH) return "What the guide may prepare is your village's decision, so only a person changes this: open Game Mechanics to set it.";
  if (def.key.startsWith("agents.")) return `${def.label} decides what the agent accounts may do, so only a person changes it: open Game Mechanics to set it.`;
  if (aboutMoney(def)) {
    // Money dials open only with the wide rules: a rule set that names one without the other opens nothing.
    if (!(rules.wide && rules.moneyDials)) return `${def.label} is about money, and money settings stay in your own hands. Open ${def.category} under Game Mechanics to change it.`;
    if (isFreeTextMoney(def)) {
      if (freeTextNames(def) === "nothing") {
        return `${def.label} stays in your own hands: open ${def.category} under Game Mechanics to change it.`;
      }
      return `${def.label} names where value goes or who holds it, so only a person changes it: open ${def.category} under Game Mechanics to set it.`;
    }
    // An open money dial is still asked the next question: one that is also about choosing people stays a person's.
  }
  if (aboutChoosing(def)) {
    return `${def.label} is about choosing people for roles, and the helper stays out of selection. Change it by hand under Game Mechanics.`;
  }
  return null;
}

/** Whether the helper may propose this dial. */
export function mayPropose(def: VariableDef | undefined, rules: GuideRules = TODAYS_RULES): boolean {
  return proposalRefusal(def, rules) === null;
}

/** A value as the model sent it, as the text a dial stores; null when it sent none. */
function saidValue(raw: unknown): string | null {
  return typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean" ? String(raw).trim() : null;
}

/**
 * The card for one proposed change, or the plain reason there is none.
 * `current` is what the dial holds now; a proposal that changes nothing is
 * refused rather than drawn, because an Apply button that does nothing
 * teaches an admin the button is decoration.
 */
export function buildProposal(
  raw: unknown,
  current: (key: string) => string | undefined,
  rules: GuideRules = TODAYS_RULES,
): { ok: true; proposal: HelperProposal } | { ok: false; error: string; held?: true } | null {
  if (!raw || typeof raw !== "object") return null;
  const key = clip((raw as any).key, 120);
  if (!key) return null;
  const def = dialOf(key);
  const refusal = proposalRefusal(def, rules);
  // `held`: a rule about the dial refused it, whatever value was asked for. The other refusals are about the value.
  if (refusal || !def) return { ok: false, error: refusal ?? "That is not a setting Admin knows.", held: true };
  const to = saidValue((raw as any).value) ?? "";
  const problem = validateVariable(def, to);
  if (problem) return { ok: false, error: `${def.label} cannot be set to that: ${problem}` };
  const from = current(key) ?? def.default;
  if (from === to) return { ok: false, error: `${def.label} is already set to that.` };
  return {
    ok: true,
    proposal: {
      key,
      label: def.label,
      category: def.category,
      from,
      to,
      why: clip((raw as any).why, 400),
      applyPath: `/api/admin/variables/${encodeURIComponent(key)}`,
    },
  };
}

// ── Advice: said, never applied ─────────────────────────────────────────────

/** The shape of `advise` in the answer, as both answerers are told it and as `buildAdvice` reads it. */
export const ADVISE_ANSWER_SHAPE = '"advise": null or {"key": "<setting key>", "value": "<the value you suggest, as text, or leave it out>", "why": "<one sentence>"}';

/**
 * The advice card for one setting, or null. Only under the wide rules, and
 * only for a dial she may see there. Everything on the card but `suggested`
 * and `why` is read from the dial's own definition and its current value, and
 * nothing else the model sent is kept: no route, address, path, tab or label
 * of its own. `suggested` is kept only when the dial would take it and it
 * changes something, and never for a dial `adviceYours` names: her own
 * switches, the agents' settings and free-text money show what they hold now
 * and no value of hers.
 */
export function buildAdvice(raw: unknown, current: (key: string) => string | undefined, rules: GuideRules = TODAYS_RULES): HelperAdvice | null {
  if (!rules.wide || !raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const key = clip((raw as any).key, 120);
  const def = key ? dialOf(key) : undefined;
  if (!def || !guideMaySee(def, rules)) return null;
  const now = current(key) ?? def.default;
  const yours = adviceYours(def);
  const said = saidValue((raw as any).value);
  const suggested = yours === null && said !== null && said !== now && validateVariable(def, said) === null ? said : null;
  return { key, label: def.label, category: def.category, now, suggested, yours, why: clip((raw as any).why, 400) };
}

// ── Finding things ──────────────────────────────────────────────────────────

const STOP = new Set([
  "the", "and", "for", "how", "what", "where", "when", "who", "why", "can", "does", "this", "that", "with",
  "from", "into", "our", "your", "you", "are", "was", "will", "would", "should", "could", "there", "here",
  "about", "change", "set", "find", "show", "turn", "make", "want", "need", "page", "setting", "settings",
  "admin", "village", "please", "help", "tell", "explain", "which", "have", "has", "its", "it's", "not",
]);

/** The words of a question worth matching on. */
export function queryWords(q: string): string[] {
  return Array.from(new Set(
    String(q ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)),
  ));
}

function score(words: string[], strong: string, medium: string, weak: string): number {
  let n = 0;
  const s = strong.toLowerCase(), m = medium.toLowerCase(), w = weak.toLowerCase();
  for (const word of words) {
    if (s.includes(word)) n += 3;
    if (m.includes(word)) n += 2;
    if (w.includes(word)) n += 1;
  }
  return n;
}

/**
 * Admin pages and dials ranked against the question, with every dial the guide
 * may not see under `rules` left out before ranking: money, selection and
 * sealed dials under the rules as they always were, and sealed dials alone
 * under the wide ones. The value of a dial that can carry a credential is
 * withheld, the way the public mechanics feed withholds it: this result goes
 * to a model provider.
 */
export function searchAdmin(
  query: string,
  tabs: readonly HelperTab[],
  dials: readonly HelperDial[],
  limits = { tabs: 8, dials: 10 },
  rules: GuideRules = TODAYS_RULES,
): { pages: Array<HelperTab>; settings: Array<HelperDial & { proposable: boolean }>; leftOut: string } {
  const words = queryWords(query);
  const pages = tabs
    .map((t) => ({ t, n: score(words, t.label, t.group, t.help) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, limits.tabs)
    .map((x) => x.t);
  const settings = dials
    .filter((d) => guideMaySee(dialOf(d.key), rules))
    .map((d) => ({ d, n: score(words, d.label, `${d.category} ${d.key}`, d.description) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, limits.dials)
    .map(({ d }) => {
      const def = dialOf(d.key);
      const hidden = def ? withheldFromPublic({ withheld: def.withheld, value: d.value }) : false;
      return {
        ...d,
        description: d.description.slice(0, 300),
        value: hidden ? "(withheld: it can carry a key)" : d.value,
        proposable: mayPropose(def, rules),
      };
    });
  return { pages, settings, leftOut: rules.wide ? "Sealed settings are never shown to the guide." : "Money, role selection and sealed settings are never shown to the guide." };
}
