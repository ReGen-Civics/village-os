/**
 * MAKE THIS YOURS, ITS MEASURE AND ITS EDITORS. The measure moved to shared/setupMeasure.ts so the road can count each
 * step with it (the one setup road, item 40); this file keeps the client-only parts beside it, under the name every
 * importer already uses.
 */
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ContentEditor } from "./wizardFacts";

export * from "@shared/setupMeasure";

/*
 * THE CONTENT STEP'S EDITORS, in the order the wizard lists them. Moved here
 * from `SetupWizard` in client/src/pages/Admin.tsx, beside the steps it belongs
 * to, so that file stays under the monolith ratchet while it gains a door.
 *
 * The "Journey page copy" row came out with the four tabs it pointed at.
 * It sent a founder to an editor whose saves the journey pages never read,
 * and a wizard that hands somebody a door to a room that was demolished is
 * worse than one that stays quiet about it.
 */
export { PAGE_OFF_HINT, contentEditorHint, useWizardFacts } from "./wizardFacts";

/** An editor's name, in the reader's language: call it where it is drawn, so a language switch redraws it. */
export const contentEditorLabel = (c: ContentEditor): string => i18n._(c.label);

export const SETUP_CONTENT_EDITORS: readonly ContentEditor[] = [
  /*
   * ORG CHART AND TEAM PAGE WERE MISSING FROM THIS LIST, and they are the two
   * surfaces a fresh village publishes people on. A founder walked the whole
   * wizard and was never shown the screen where the seats and the team cards
   * are edited, so whatever was already on /team and /roles stayed there and
   * read as the village's own. That is how a fork published four strangers.
   *
   * First in the list on purpose: people are the thing a visitor looks for
   * first and the thing a village is most answerable for.
   */
  { tab: "org-chart", label: msg({ message: "Org Chart", context: "admin setup wizard, content step, an editor name" }), hint: msg({ message: "Your circles, your roles, and who holds them. This is what /roles and /team show.", context: "admin setup wizard, content step, an editor hint" }) },
  { tab: "team", label: msg({ message: "Team Page", context: "admin setup wizard, content step, an editor name" }), hint: msg({ message: "The portraits and short bios on /team, for the people you want a card for.", context: "admin setup wizard, content step, an editor hint" }), brochure: true },
  { tab: "faqs", label: msg({ message: "FAQs", context: "admin setup wizard, content step, an editor name" }), hint: msg({ message: "The Common Questions on each journey page.", context: "admin setup wizard, content step, an editor hint" }), brochure: true },
  { tab: "milestones", label: msg({ message: "Build Progress", context: "admin setup wizard, content step, an editor name" }), hint: msg({ message: "Your real build milestones shown on the homepage.", context: "admin setup wizard, content step, an editor hint" }), brochure: true },
  { tab: "training-modules", label: msg({ message: "Training modules", context: "admin setup wizard, content step, an editor name" }), hint: msg({ message: "Your community's onboarding/learning modules.", context: "admin setup wizard, content step, an editor hint" }) },
  { tab: "visit-config", label: msg({ message: "Visit program", context: "admin setup wizard, content step, an editor name" }), hint: msg({ message: "Visit types, logistics, and booking copy.", context: "admin setup wizard, content step, an editor hint" }), brochure: true },
  { tab: "investor-summary", label: msg({ message: "Investor summary", context: "admin setup wizard, content step, an editor name" }), hint: msg({ message: "The plain-language money facts on the investor page.", context: "admin setup wizard, content step, an editor hint" }), brochure: true },
  { tab: "season", label: msg({ message: "Season", context: "admin setup wizard, content step, an editor name" }), hint: msg({ message: "The current season banner (name, theme, dates).", context: "admin setup wizard, content step, an editor hint" }) },
  { tab: "quests-admin", label: msg({ message: "Quests", context: "admin setup wizard, content step, an editor name" }), hint: msg({ message: "Keep the starter quests that fit, clear the rest, and post your own.", context: "admin setup wizard, content step, an editor hint" }) },
];

