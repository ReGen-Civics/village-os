/**
 * Every sentence the role proposal steps say (role proposals PR C), so a test
 * can assert the words and the voice guard reads them in one place. The
 * server's own sentences (refusals, the consent state, the nudge) stay where
 * the server keeps them, in shared/roleProposals.ts and
 * shared/roleProposalConsent.ts, and are drawn as sent.
 *
 * Plain words. "Role", never "seat", for a role (Rye, 2026-10-21). A role is
 * named, never the person who holds it (Rye, 2026-10-22): who holds or applies
 * is a count. The 2026-10-30 amendment ("Treasurer (Rick)" on member views,
 * `shared/roleHolderLabel.ts`) does not reach here: a proposal's shared link
 * is read by anyone holding it, so it stays counts and role titles.
 */
// A value import of the runtime, so the build compiles the step titles below (config/navWords.ts says why).
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ConsentState } from "@shared/roleProposalConsent";
import { seasonHeading } from "@shared/roleProposalHonesty";

export const STEPS = ["roles", "beyond", "words", "season", "terms", "preview", "share"] as const;
export type StepKey = (typeof STEPS)[number];

export const STEP_TITLES: Record<StepKey, MessageDescriptor> = {
  roles: msg({ message: "Pick your roles", context: "role proposal, the title of step 1" }),
  // Optional, after the roles (the lead, 1 Dec 2026; client/src/components/beyond/).
  beyond: msg({ message: "Beyond the role", context: "role proposal, the title of the optional step after the roles" }),
  words: msg({ message: "Each role's words", context: "role proposal, the title of the step for each role's words" }),
  season: msg({ message: "Your season", context: "role proposal, the title of the season step" }),
  terms: msg({ message: "Terms and review dates", context: "role proposal, the title of the terms step" }),
  preview: msg({ message: "Preview your card", context: "role proposal, the title of the preview step" }),
  share: msg({ message: "Share and submit", context: "role proposal, the title of the last step" }),
};

/** A step's title in the reader's language. Call it while rendering. */
export const stepTitle = (step: StepKey): string => i18n._(STEP_TITLES[step]);

export const RP_WORDS = {
  // The profile button. The card at the top of the profile uses the shorter
  // lines below. This pair stays for the list under My applications.
  propose: "Propose my roles for next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  continue: "Continue my proposal for next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  profileKicker: "Next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  profilePropose: "Propose your role", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  profileProposeLine: "Say the roles you will hold next season.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  profileContinue: "Continue your role proposal", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  draftLine: (done: number, of: number) => (done === 0 ? "Nothing written yet" : `${done} of ${of} parts written`), // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  draftReady: "Ready to submit. It is not sent yet.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  profileSubmitted: "Your role proposal", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  profileSee: "See where it stands", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  profileFailed: "Your role proposal did not load.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  // The page.
  title: "Propose my roles for next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  forSeason: (name: string, starts: string) => seasonHeading(name, starts),
  signIn: "Sign in to propose your roles.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  signInLine: "Propose the roles you will hold next season, and share the draft for feedback before you submit it.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  membersOnly: "Proposing roles opens at the member rung.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  starting: "Starting from your current card", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  reading: "Reading your proposal", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  missing: "There is no proposal by that id.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  stepOf: (n: number, of: number) => `Step ${n} of ${of}`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  goToStep: (n: number, title: string) => `Step ${n}: ${title}`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  back: "Back", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  next: "Next", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  saving: "Saving", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  savedReturn: "Saved. Come back any time from your profile.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  // The front door, before the steps: keep what you hold, start with three questions, or go straight to the steps.
  welcomeTitle: "Let's draft your roles", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  welcomeLede: "Answer three short questions first, or go straight to the seven steps. It saves as you go, so you can stop and come back.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  onProposal: (roles: string) => `Already on this proposal: ${roles}.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  keepLine: "To carry on as you are, write your aim and one goal for the season, then send it.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  keepRole: (n: number) => (n === 1 ? "Keep my role as it is" : "Keep my roles as they are"), // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  askedFor: (role: string) => `You already asked for ${role}.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  askedTakeOff: (role: string) => `You already asked for ${role}, so this proposal cannot ask again. Take it off to send the rest.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  guideHere: (who: string) => `Your guide here is ${who}.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  termsLoading: "Loading your terms…", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  opsFillsOpen: (ops: string) => `Anything left open, you fill in together with ${ops}.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  fullControl: "All the steps", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  yourWordsTitle: "In your words", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  yourWordsLede: "Write the way you talk. These stay exactly as you wrote them.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  yourWordsKept: "Your words, kept as you wrote them", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  anyLanguage: "Any language is welcome. Write in the language you think in.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  love: "What do you love doing?", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  offer: "What would you offer the village?", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  whyHere: "Why here, why now?", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  loveHint: "A ramble is welcome. Speak it if that is easier.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  startQuestions: "Start with three questions", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  straightToSteps: "Go straight to the steps", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  goFailed: "That did not save, so you are still on this step. Your words are kept on this page. Check your connection, then try again.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  stayHere: "Stay here", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  editYourWords: "Edit your words", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  onToRoles: "Pick the roles", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  proposeThisRole: "Propose this role for next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  commitmentQuestion: "How much energy and attention does each role get?", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  commitmentChoose: "Choose a commitment", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  notSureYet: "Not sure yet", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  notSureLine: (partner: string) => `Leave these open. We'll fill them together with ${partner}.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  notSaved: "Not saved, try again", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  tryAgain: "Try again", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // Step 1.
  rolesLede: "Pick the roles you will hold next season: ones you hold now, open roles, or roles someone else holds now. Or propose a new role.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  picked: (n: number, max: number) => `${n} of at most ${max} picked.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  atMost: (max: number) => `One proposal holds at most ${max} roles. Take one off to add another.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  youHold: "Roles you hold", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  open: "Open roles", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  othersHold: "Roles someone else holds now", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  noRolesYet: "This village has no roles on its chart yet. Propose a new one below.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  loadingRoles: "Reading the roles", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  rolesFailed: "The roles did not load. Try again in a moment.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  roleNotOnChart: "That role is not on the chart, so it was left off this proposal.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  circleLine: (circle: string, purpose: string | null) => (purpose ? `${circle}: ${purpose}` : circle),
  noCircle: "Not in a circle yet", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  youHoldThis: "You hold this role now", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  heldBy: (n: number) => (n === 1 ? "Held by 1 other member now" : `Held by ${n} other members now`), // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  places: (free: number, of: number) => (free === 1 ? `1 of ${of} places open` : `${free} of ${of} places open`), // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  everyPlaceHeld: "Every place is held now", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  applying: (n: number) => (n === 1 ? "1 other member is applying" : `${n} other members are applying`), // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  newRoleHeading: "Propose a new role", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  newRoleLede: "A new role sits in a circle, and that circle consents to it with the rest of your proposal.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  newRoleName: "The new role's name", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  newRoleCircle: "The circle it sits in", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  pickCircle: "Pick a circle", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  addNewRole: "Add this new role", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  addAnotherRole: "Add another role", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  suggestionsHeading: "Roles that fit your words", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  suggested: "Suggested", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  noSuggestions: "No role suggestions from your words yet; pick below, or propose a new one.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  fromYourWords: "From your words:", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  removeNewRole: (name: string) => `Take ${name} off this proposal`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  newRoleTag: "New role", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  noCircles: "This village has no circles yet, so a new role has nowhere to sit.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // Step 2.
  wordsLede: "These are the words on each role's card. Change any of them for next season. A change shows in gold.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  pickRoleFirst: "Pick at least one role first, on the step before this one.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  whichRole: "Which role", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  changed: "Changed from the posted role", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  isNew: "New", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  seePosted: "See the posted words", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  posted: "The posted words", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  nothingPosted: "Nothing is written on the posted role.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  onePerLine: "One per line.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  countOnMeHint: "3 to 6 things, one per line.",
  reviewOn: "Review date", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  reviewHint: "The day this role is reviewed. Leave it empty if there is none yet.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  roleName: "Role name", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  fromHolder: "From whoever holds it now", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  fromHolderLede: "The runbook and how ready the role is to hand over, as they stand on the posted role.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  noRunbook: "No runbook written yet", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // Step 3.
  seasonLede: "Your own aim and goals for next season, and how they serve the village's goals for that season.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  aim: "Your aim for the season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  aimHelp: "What will be true at the end of next season because of you.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  needed: "Needed to submit", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  writeAim: "Write my aim", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  orgGoalsHeading: "The village's goals for next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  noOrgGoals: "The village hasn't set next season's goals yet.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  noOrgGoalsLine: "You can save your season anyway, and come back to these once they are set.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // Step 4.
  termsLede: "One set of terms covers every role in this proposal. Each role keeps its own review date.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  reviewDates: "Review dates", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  termsHeading: "Your terms", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  termsNotSaved: "These terms are not saved until the lines in red are fixed.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // Step 5.
  previewLede: "Your card as the circle will read it. Words you changed show in gold.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  previewFailed: "The preview did not load.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  loadingPreview: "Drawing your card", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // Step 6.
  shareHeading: "Share it for feedback", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  shareLede: "Share a link to this draft before you submit it, and read the feedback here.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  shareOff: "The link is off. Nobody else can read this draft.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  makeLink: "Make a share link", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sendToOps: (who: string) => `Send to ${who} to finish the terms together`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sendOpsLine: (who: string) => `The terms are still open. ${who.charAt(0).toUpperCase()}${who.slice(1)} can read this draft and fill them with you.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sentToOps: (who: string) => `Sent. ${who} can open the link.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  whoReads: "Who can read it", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  membersOnlyTier: "Members of the village", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  membersOnlyLine: "Members with the link read it, terms included, and can leave feedback.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  anyoneTier: "Anyone with the link", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  anyoneLine: "Anyone with the link reads the roles and their words. Terms, your season and feedback stay with members.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  copyLink: "Copy the link", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  copied: "Copied", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  copyFailed: "Copy did not work. Select the link and copy it.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  regenerate: "Make a new link", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  regenerated: "A new link is made. The old one no longer opens anything.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  turnOff: "Turn the link off", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  openShared: "Open the shared view", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  theLink: "The share link", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  feedbackHeading: "Feedback", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  noFeedback: "No feedback yet.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  fromWho: (from: string, on: string) => `${from}, ${on}`,
  submitHeading: "Submit for next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  submit: "Submit for next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  /** Only while the server names nobody: the server's own line names who adopts in this village (E8). */
  whoApproves: "The circle consents within 2 business days, or a founder or steward role adopts it.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  youAlign: "You align with these words when you submit:", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  confirm: "Yes, submit it", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  // The two presses at the end, while they are under way, and when no answer came.
  gettingReady: "One moment…", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sending: "Sending…", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  stillSending: "Still sending. What you wrote is saved.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  notSent: "It was not sent. What you wrote is saved. Try again.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sentUnknown: "No answer came, so we cannot say if it was sent. What you wrote is saved. Try again: it is never sent twice.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  confirmYou: "Your terms carry money, so the village asks you to confirm it is you before you send them.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  notYet: "Not yet", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  submitted: "Submitted. Your circle is asked now.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // The moment after the last press: what happened and who reads it next, each in words that stand alone.
  sentCircle: (by: string) => `Sent. The circle reads it next, and is asked to answer by ${by}.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sentCircleNoDay: "Sent. The circle reads it next.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sentPower: "Sent. Whoever may place people in roles reads it next.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sentPlain: "Sent.",
  hearCircle: "You get a notice when it is accepted, or if somebody objects.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  hearPower: "You get a notice when it is accepted.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // After submit.
  stateHeading: "Where it stands", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  seeApplication: "See the proposal", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  submittedOn: (day: string) => `Submitted on ${day}.`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  myProposals: "My role proposals", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  proposalFor: (season: string) => `Role proposal for ${season.trim() || "next season"}`, // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  proposalNoSeason: "Role proposal for next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  draftWords: "Draft, not submitted yet", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // The shared view.
  sharedTitle: "A role proposal for next season", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  yourOwn: "This is your own proposal.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  editYourOwn: "Open it to edit", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  linkOff: "This link is no longer shared.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sharedSignIn: "Sign in as a member of the village to read this proposal.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  readOnly: "You are reading this proposal. Feedback is for members of the village.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  feedbackLabel: "Your feedback", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  feedbackHelp: "Up to 1000 characters. The member who wrote this proposal reads it.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  sendFeedback: "Send feedback", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  yourFeedback: "Your feedback so far", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  feedbackSent: "Sent.",
  submittedNoFeedback: "This proposal is submitted, so feedback is closed.", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)

  // AI help.
  aiHelp: "Let AI help me with this", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  useSuggestion: "Use this", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
} as const;

/**
 * Where a submitted proposal stands, in plain words, keyed by the stored
 * union so a new state cannot print blank. The server's own sentence for the
 * state (`consent.words`) is drawn under each.
 */
export const STATE_HEADINGS: Record<ConsentState, string> = {
  open: "Waiting on the circle", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  objected: "An objection goes to the circle's next meeting", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  consented: "Consented by the circle, waiting for a holder of the power to record it", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  lapsed: "Waiting for a holder of the power", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
  "no-other-holders": "Waiting for a holder of the power", // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
};

export const ADOPTED_HEADING = "Adopted"; // i18n-ok: English source, drawn in the reader's language by proposalWordsMirror.ts (state headings: consentWords.ts)
