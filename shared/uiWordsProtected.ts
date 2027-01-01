/**
 * THE BINDING SCREENS (docs/EDIT_WORDS_SPEC.md section 6): words a village's editors may not change from the words desk.
 *
 * A person is asked to sign in, pay, agree, leave, vote or send value on the strength of exactly what the screen says.
 * Letting words on those screens change quietly, on a daily timer, with the app's own thanks on top, would change what
 * the person agreed to. They are changed in the code, in a pull request anybody can read, and nowhere else.
 *
 * A message is PROTECTED when ANY file that uses it is on this list. The same sentence used on a protected screen and
 * on an ordinary page is protected everywhere, because one sentence is one message and cannot be two. The list is the
 * FLOOR and it FAILS CLOSED: a message with no file named for it (which should never happen) is protected too.
 *
 * Each entry is a repository path. One that ends in a slash is a whole folder; any other is that one file. Every entry
 * says which screen it is, so the next person can tell what the list holds and why.
 * `shared/uiWordsProtected.test.ts` proves each entry names a file that exists, names one real message from each group,
 * and proves an ordinary message is not caught.
 *
 * Both sides import this: the server refuses a save for a protected message (server/lib/uiWords.ts), and the browser
 * says so in place of the editor.
 */

export interface ProtectedPath {
  path: string;
  /** Which screen this is, in the words a person would use. */
  screen: string;
  /** The group of section 6 it belongs to. */
  group: ProtectedGroup;
}

export const PROTECTED_GROUPS = ["sign_in", "payment", "agreements", "consent_boxes", "leaving", "voting", "value"] as const;
export type ProtectedGroup = (typeof PROTECTED_GROUPS)[number];

export const PROTECTED_PATHS: readonly ProtectedPath[] = [
  // Sign-in, sign-up, password reset and the sign-in consent screen.
  { group: "sign_in", path: "client/src/pages/Login.tsx", screen: "the sign-in page" },
  { group: "sign_in", path: "client/src/pages/VisitorSignIn.tsx", screen: "the visitor sign-in page" },
  { group: "sign_in", path: "client/src/pages/Register.tsx", screen: "the sign-up page" },
  { group: "sign_in", path: "client/src/pages/ForgotPassword.tsx", screen: "asking for a password reset" },
  { group: "sign_in", path: "client/src/pages/Reset.tsx", screen: "setting a new password from a reset link" },
  { group: "sign_in", path: "client/src/pages/SetPassword.tsx", screen: "choosing a password" },
  { group: "sign_in", path: "client/src/pages/VerifyEmail.tsx", screen: "confirming an email address" },
  { group: "sign_in", path: "client/src/pages/OAuthAuthorize.tsx", screen: "the screen where a person allows a connector to act for them" },
  { group: "sign_in", path: "client/src/components/auth/", screen: "the sign-in buttons and the Google confirmation" },
  { group: "sign_in", path: "client/src/components/admin/AdminGate.tsx", screen: "the admin sign-in" },

  // Payment and checkout.
  { group: "payment", path: "client/src/pages/Pay.tsx", screen: "paying a person or the village" },
  { group: "payment", path: "client/src/components/pay/", screen: "the steps of a payment, its scan link and its receipt" },
  { group: "payment", path: "client/src/pages/Contribute.tsx", screen: "giving money to the village" },
  { group: "payment", path: "client/src/pages/Stay.tsx", screen: "paying for a stay" },
  { group: "payment", path: "client/src/pages/Crowdpool.tsx", screen: "pledging to a shared pool" },
  { group: "payment", path: "client/src/pages/CrowdpoolCampaign.tsx", screen: "pledging to a campaign" },
  { group: "payment", path: "client/src/components/crowdpool/", screen: "the pledge pieces of a shared pool" },
  { group: "payment", path: "client/src/pages/FundingRounds.tsx", screen: "pledging to a funding round" },
  { group: "payment", path: "client/src/components/fundingRounds/", screen: "the pledge pieces of a funding round" },
  { group: "payment", path: "client/src/components/investor/", screen: "an investor's expression of interest" },
  { group: "payment", path: "client/src/components/RedemptionPanel.tsx", screen: "redeeming credits" },
  { group: "payment", path: "client/src/components/review/SeraPayWalk.tsx", screen: "confirming a payment out" },
  { group: "payment", path: "client/src/components/review/SeraPayRow.tsx", screen: "confirming a payment out" },

  // The confidentiality agreement, the covenant and pledge, rights and legal notices.
  { group: "agreements", path: "client/src/pages/RightsAndAgreements.tsx", screen: "the rights and agreements page" },
  { group: "agreements", path: "client/src/components/rights/", screen: "the chapters of the residents' and stewards' rights" },
  { group: "agreements", path: "client/src/components/alignment/", screen: "aligning with the confidentiality agreement and every other agreed text" },
  { group: "agreements", path: "client/src/pages/LoveLetter.tsx", screen: "the membership letter a person signs" },
  { group: "agreements", path: "client/src/components/governance/VillageAgreements.tsx", screen: "the village's adopted agreements" },
  { group: "agreements", path: "client/src/components/profile/AlignedSection.tsx", screen: "what a member has aligned with" },
  { group: "agreements", path: "client/src/components/profile/JoiningWordsRead.tsx", screen: "the joining words a member reads and agrees to" },
  { group: "agreements", path: "client/src/components/profile/JoiningWordsSection.tsx", screen: "the joining words a member reads and agrees to" },
  { group: "agreements", path: "client/src/components/profile/JoiningWordsPublic.tsx", screen: "the joining words, shown in public" },
  { group: "agreements", path: "client/src/components/profile/PrivacyPanel.tsx", screen: "a member's privacy choices and their rights over their data" },
  { group: "agreements", path: "client/src/components/openProposal/PrivacyNote.tsx", screen: "the privacy note on an application" },
  { group: "agreements", path: "client/src/components/canvas/ConflictAgreementPublic.tsx", screen: "the village's agreement for working through a conflict" },

  // Consent boxes in the apply and membership flows.
  { group: "consent_boxes", path: "client/src/pages/RequestMembership.tsx", screen: "asking for membership" },
  { group: "consent_boxes", path: "client/src/pages/SeatApplication.tsx", screen: "applying for a role" },
  { group: "consent_boxes", path: "client/src/components/fireflyPath/ApplySteps.tsx", screen: "the steps of an application, with its agreement boxes" },
  { group: "consent_boxes", path: "client/src/components/fireflyPath/applyWords.ts", screen: "the words of the application's steps and agreement boxes" },
  { group: "consent_boxes", path: "client/src/components/fireflyPath/applyWordsT.ts", screen: "the words of the application's steps and agreement boxes" },
  { group: "consent_boxes", path: "client/src/components/fireflyPath/ReviewPromises.tsx", screen: "the promises an applicant reviews before sending" },
  { group: "consent_boxes", path: "client/src/components/openProposal/ReferencesBlock.tsx", screen: "the application's agreement boxes, such as the background check" },
  { group: "consent_boxes", path: "client/src/components/openProposal/TermsWeOffer.tsx", screen: "the terms an applicant is offered and accepts" },
  { group: "consent_boxes", path: "client/src/components/openProposal/MembershipAtApplication.tsx", screen: "the membership terms shown at an application" },
  { group: "consent_boxes", path: "client/src/components/comms/PathConsentBox.tsx", screen: "the box where a person agrees to be written to" },

  // Leaving the village and erasing an account.
  { group: "leaving", path: "client/src/components/LeavingNotices.tsx", screen: "what a person is told when they leave" },
  { group: "leaving", path: "client/src/components/LeavingKeeps.tsx", screen: "what the village keeps when a person leaves" },
  { group: "leaving", path: "client/src/components/alignment/LeavingEnds.tsx", screen: "how an agreement ends when a person leaves" },
  { group: "leaving", path: "client/src/components/rights/LeavingWellChapter.tsx", screen: "the rights a person has when leaving" },
  { group: "leaving", path: "client/src/components/yourList/ErasePrepPanel.tsx", screen: "erasing a member's account" },
  { group: "leaving", path: "client/src/components/admin/InvoluntaryExitDialog.tsx", screen: "ending a membership" },

  // Casting a vote, and a ballot's question and choices.
  { group: "voting", path: "client/src/components/governance/VoteWidget.tsx", screen: "casting a vote" },
  { group: "voting", path: "client/src/components/governance/VoteResult.tsx", screen: "a vote's result" },
  { group: "voting", path: "client/src/components/governance/VoterRoll.tsx", screen: "who may vote and how much their vote weighs" },
  { group: "voting", path: "client/src/components/governance/VoteClock.tsx", screen: "when a vote closes" },
  { group: "voting", path: "client/src/components/governance/PracticeVote.tsx", screen: "the practice vote" },
  { group: "voting", path: "client/src/components/governance/DecisionCard.tsx", screen: "a decision's question and choices" },
  { group: "voting", path: "client/src/components/governance/DecisionOutcome.tsx", screen: "a decision's outcome" },
  { group: "voting", path: "client/src/components/governance/now/", screen: "the decisions open to a vote now" },
  { group: "voting", path: "client/src/components/road/VoteHere.tsx", screen: "voting from the road" },
  { group: "voting", path: "client/src/components/admin/gate/CardVotes.tsx", screen: "the votes on a card" },
  { group: "voting", path: "client/src/components/consent/", screen: "answering a consent round" },
  { group: "voting", path: "client/src/pages/ConsentProposal.tsx", screen: "a proposal in a consent round" },
  { group: "voting", path: "client/src/pages/ConsentNew.tsx", screen: "opening a consent round" },
  { group: "voting", path: "client/src/pages/Decision.tsx", screen: "a decision and its vote" },
  { group: "voting", path: "client/src/pages/Decisions.tsx", screen: "the list of decisions" },
  { group: "voting", path: "client/src/pages/gameMechanicsBallotCopy.ts", screen: "the question and choices of a ballot" },

  // Sending, minting and swapping value, and every confirmation of it.
  { group: "value", path: "client/src/pages/Mint.tsx", screen: "minting tokens" },
  { group: "value", path: "client/src/components/admin/MintDesk.tsx", screen: "the desk where tokens are minted" },
  { group: "value", path: "client/src/components/SwapCard.tsx", screen: "swapping tokens" },
  { group: "value", path: "client/src/pages/Wallet.tsx", screen: "a wallet and sending from it" },
  { group: "value", path: "client/src/components/WalletCard.tsx", screen: "a wallet card" },
  { group: "value", path: "client/src/components/myMoon/MyTokenPay.tsx", screen: "being paid in tokens" },
  { group: "value", path: "client/src/components/admin/store/", screen: "the Store, where thanks and payments are sent and confirmed" },
  { group: "value", path: "client/src/components/admin/CashPayoutsTab.tsx", screen: "paying cash out" },
];

/** The entry that makes a file protected, or null. */
export function protectedEntryFor(file: string): ProtectedPath | null {
  const clean = file.split("?")[0]!.replace(/\\/g, "/");
  for (const entry of PROTECTED_PATHS) {
    if (entry.path.endsWith("/") ? clean.startsWith(entry.path) : clean === entry.path) return entry;
  }
  return null;
}

/** Is a message protected, given every file that uses it? Fails closed: no files at all means protected. */
export function isProtectedMessage(files: readonly string[] | undefined | null): boolean {
  if (!files || files.length === 0) return true;
  return files.some((f) => protectedEntryFor(f) !== null);
}

/** The screen that protects a message, for the sentence the person is told, or null when it is not protected. */
export function protectingScreen(files: readonly string[] | undefined | null): string | null {
  if (!files || files.length === 0) return "a screen the app could not name";
  for (const f of files) {
    const hit = protectedEntryFor(f);
    if (hit) return hit.screen;
  }
  return null;
}
