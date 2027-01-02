/**
 * THE CO-FOUNDER WORDS IN FORCE (R32), for both crowdpool route files: the village's own `ackText`, else the
 * platform's, and their version, a digest of the words, so changing a word asks everybody again.
 */
import { PLATFORM_ACKNOWLEDGEMENT } from "../../shared/crowdpoolRoutes";
import { ackVersionOf, type CampaignRecord } from "../repos/crowdpool";

export function ackWordsOf(campaign: Pick<CampaignRecord, "ackText">): { text: string; version: string } {
  const text = campaign.ackText && campaign.ackText.trim() !== "" ? campaign.ackText.trim() : PLATFORM_ACKNOWLEDGEMENT;
  return { text, version: ackVersionOf(text) };
}
