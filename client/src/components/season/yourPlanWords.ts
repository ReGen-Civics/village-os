/**
 * THE WORDS OF "YOUR PLAN" (YourPlan.tsx), in a file of their own so that the page fits one reading.
 *
 * Each is a message, drawn in the reader's language where it is used. One with a day or a name in it takes that value
 * here, so the sentence and the way its day is written come from one place.
 */
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { civilDayWords, PLAN_MEASURES_MAX } from "@shared/seasonPlans";

const measuresMax = PLAN_MEASURES_MAX;

export const MY_SEASON_WORDS = {
  noSeason: msg({ message: "There is no season to plan yet.", context: "season, your plan tab: no season" }),
  noSeasonLine: msg({ message: "Planning opens one moon before the next season starts. You will get a notice.", context: "season, your plan tab: no season line" }),
  rolesHeading: msg({ message: "Your roles", context: "season, your plan tab: roles heading" }),
  noRoles: msg({ message: "You hold no roles yet.", context: "season, your plan tab: no roles" }),
  carryOn: msg({ message: "Carry on", context: "season, your plan tab: carry on" }),
  carryOnOpens: msg({ message: "Carry on opens a proposal to keep the role.", context: "season, your plan tab: what the Carry on button does, before the line that says when the new terms start" }),
  chooseAgain: msg({ message: "A new season has begun, so this role is ready to be re-chosen. You still hold it.", context: "season, your plan tab: a role whose term still runs after the season turned" }),
  powersOff: msg({ message: "The powers that come with it are off until it is.", context: "season, your plan tab: after the line that says a role is ready to be re-chosen, for a role that carries powers" }),
  termEnded: (on: string) => {
    const day = civilDayWords(on, i18n.locale);
    return msg({ message: `Its term ended on ${day}.`, context: "season, your plan tab: a held role whose term is over" });
  },
  byMoon: (from: string) => {
    const day = civilDayWords(from, i18n.locale);
    return msg({ message: `This role runs moon by moon. In its last week, from ${day}, you can carry it on at the top of this page.`, context: "season, your plan tab: a role held for one moon at a time" });
  },
  placeTaken: msg({ message: "Somebody else was chosen for this role since your term ended. You can propose for another one.", context: "season, your plan tab: a role that cannot be carried on" }),
  openRoles: msg({ message: "See the open roles", context: "season, your plan tab: link beside a role that cannot be carried on" }),
  handBack: msg({ message: "Hand it back", context: "season, your plan tab: hand back" }),
  notSure: msg({ message: "Not sure", context: "season, your plan tab: not sure" }),
  handingBackLine: msg({ message: "You hand this role back when the season turns.", context: "season, your plan tab: handing back line" }),
  carryingOn: msg({ message: "You asked to carry on", context: "season, your plan tab: carrying on" }),
  heldThrough: msg({ message: "You hold it through your application", context: "season, your plan tab: held through" }),
  applyMembersOnly: msg({ message: "Proposing for a role opens at the member rung. Once you reach it, you can make a proposal here.", context: "season, your plan tab: apply members only" }),
  applyHeading: msg({ message: "Make a proposal for a role", context: "season, your plan tab: apply heading" }),
  applyLine: msg({ message: "Ask the village for any role on the chart. You pick up to three in one proposal.", context: "season, your plan tab: apply line" }),
  apply: msg({ message: "Make a proposal for a role", context: "season, your plan tab: apply" }),
  applicationsHeading: msg({ message: "Your proposals this season", context: "season, your plan tab: applications heading" }),
  partHeading: msg({ message: "Your part", context: "season, your plan tab: part heading" }),
  partLine: msg({ message: "What you will do this season. You file it. Nobody votes on it.", context: "season, your plan tab: part line" }),
  aim: msg({ message: "Your aim", context: "season, your plan tab: aim" }),
  aimHelp: msg({ message: "What will be true at the end of the season because of you.", context: "season, your plan tab: aim help" }),
  quests: msg({ message: "Quests a moon", context: "season, your plan tab: quests" }),
  fewest: msg({ message: "Fewest", context: "season, your plan tab: fewest" }),
  most: msg({ message: "Most", context: "season, your plan tab: most" }),
  thisMoon: msg({ message: "Done this moon", context: "season, your plan tab: this moon" }),
  measures: msg({ message: "How you measure your work", context: "season, your plan tab: measures" }),
  measure: msg({ message: "Measure", context: "season, your plan tab: measure" }),
  target: msg({ message: "Target", context: "season, your plan tab: target" }),
  addMeasure: msg({ message: "Add a measure", context: "season, your plan tab: add measure" }),
  removeMeasure: msg({ message: "Remove this measure", context: "season, your plan tab: remove measure" }),
  suggested: msg({ message: "Suggested. Saved when you save.", context: "season, your plan tab: suggested" }),
  fromRoles: msg({ message: "From your roles", context: "season, your plan tab: from roles" }),
  fromRolesLine: msg({ message: "Add one, then set your own target.", context: "season, your plan tab: from roles line" }),
  pickUpTo: msg({ message: `Pick up to ${measuresMax}.`, context: "season, your plan tab: pick up to" }),
  add: msg({ message: "Add", context: "season, your plan tab: add" }),
  added: msg({ message: "Added", context: "season, your plan tab: added" }),
  addNamed: (measure: string) => msg({ message: `Add ${measure}`, context: "season, your plan tab: add named" }),
  fromTerms: msg({ message: "From its terms", context: "season, your plan tab: from terms" }),
  fromAnswersFor: msg({ message: "What it answers for", context: "season, your plan tab: from answers for" }),
  termsTarget: (target: string) => msg({ message: `Aims for ${target}.`, context: "season, your plan tab: terms target" }),
  noRoleMeasures: msg({ message: "Your roles do not list what they answer for yet.", context: "season, your plan tab: no role measures" }),
  applyForMeasures: msg({ message: "Make a proposal for a role to see measures from its role.", context: "season, your plan tab: apply for measures" }),
  save: msg({ message: "Save", context: "season, your plan tab: save" }),
  file: msg({ message: "File my season", context: "season, your plan tab: file" }),
  saved: msg({ message: "Saved.", context: "season, your plan tab: saved" }),
  filedNow: msg({ message: "Filed. The village can read your season.", context: "season, your plan tab: filed now" }),
  filedOn: (on: string) => {
    const day = civilDayWords(on, i18n.locale);
    return msg({ message: `Filed on ${day}.`, context: "season, your plan tab: the plan was filed, on a day" });
  },
  changed: msg({ message: "You have changes that are not filed yet.", context: "season, your plan tab: changed" }),
  notFiled: msg({ message: "Not filed yet.", context: "season, your plan tab: not filed" }),
  sent: msg({ message: "Your proposal is sent, and your season counts as filed with it.", context: "season, your plan tab: no plan filed, and a role asked for" }),
  commonsEyebrow: msg({ message: "What we tend together", context: "season, your plan tab: commons eyebrow" }),
  commonsHeading: msg({ message: "The commons", context: "season, your plan tab: commons heading" }),
} as const;
