/**
 * The applicant's own cards on Today (the lead, 27 Nov 2026): a proposal begun here and not sent, their application's next step while it waits, and their
 * first week once adopted. Each draws nothing when it has nothing to say.
 */
import UnfinishedDoor from "@/components/fireflyPath/UnfinishedDoor";
import ApplicationNextCard from "@/components/profile/ApplicationNextCard";
import FirstWeekCard from "@/components/profile/FirstWeekCard";

export default function ApplicantCards() {
  return (
    <>
      <UnfinishedDoor />
      <ApplicationNextCard />
      <FirstWeekCard />
    </>
  );
}
