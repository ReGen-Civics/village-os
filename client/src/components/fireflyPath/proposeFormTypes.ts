/**
 * WHAT THE APPLICATION FORM READS (pages/ProposeARole.tsx): a role as the form's own read serves it, and the form's
 * load state. Their own file so the form's page stays one reading long.
 */
import type { OpenProposalTerm } from "@shared/openProposalTerm";
import type { FoundingSetup } from "@shared/foundingApplication";
import type { TermsWords } from "@shared/termsWords";
import type { VoiceClipLimits } from "@/components/voice/VoiceInvite";

export interface FormRole {
  id: string;
  name: string;
  circle: string;
  aim: string | null;
  accountabilities?: string[];
  timeCommitment?: string | null;
  /** The role's suggested wording for the eight settings and the commitment it asks (joining lane PR 3). */
  terms?: { words?: TermsWords; commitmentPct?: number | null }; commitmentMin?: number | null; payCeiling?: import("@shared/roleCardSections").PayCeiling | null; payShape?: import("@shared/proposalSplit").ShapeShare[]; // the commitment range (Rye, 14 Nov 2026) and the split in force (17 Nov)
  conversations?: Array<{ role: string; minutes: number; finalApproval?: boolean }>; held?: boolean; stillRecruiting?: boolean; full?: boolean;
  bookingUrl?: string | null;
  /** A check happens for this role whatever the references say (0370). */
  alwaysChecked?: boolean;
  opensLater?: boolean; // opens after the founding team (Rye, 14 Nov 2026): OpensLaterNote
  comingSoon?: boolean; futureVenture?: boolean; // 16 Nov 2026: StateNote in place of OpensLaterNote
}

export type FormState =
  | { kind: "loading" }
  | { kind: "closed"; message: string }
  | { kind: "open"; village: string; season: { id: string; name: string | null; startsOn: string } | null; term: OpenProposalTerm | null; goals: Array<{ id: string; text: string }>; roles: FormRole[]; setup: FoundingSetup; clips: VoiceClipLimits; lettersTick: string | null }
  | { kind: "failed" };
