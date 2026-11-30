/**
 * THE ROLE THAT WELCOMES NEWCOMERS, BY ITS OWN NAME, for the note a reader reads when the desk refuses them: its holders
 * read the whole list of people applying (Rye, 29 Nov 2026, #1983), so the note names the role when the page can read it.
 *
 * Two reads the village already serves to a signed-in member, never new ones: the village's public dials
 * (`org.onboarding_role`, the role's id) and the org chart (the id's name). The same two the open terms row reads
 * (components/governance/useOpsPartner.ts, whose loaders these are), and the same rule for a name: a village that names no
 * role, or names one that is gone, paused or an example, gets no name, and the note says "the role that welcomes newcomers".
 */
import { useEffect, useState } from "react";
import { onboardingRoleName } from "@shared/roleProposalHonesty";
import { loadOrg } from "@/components/governance/pickSources";
import { loadOnboardingRoleId } from "@/components/governance/useOpsPartner";

/** The role's own name, or null until it is read, and for good when the village names none or the read fails. */
export function useOnboardingRoleName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all([loadOrg(), loadOnboardingRoleId()]).then(([org, id]) => {
      if (!alive) return;
      setName(onboardingRoleName(Array.isArray(org?.roles) ? org.roles : [], id));
    });
    return () => {
      alive = false;
    };
  }, []);
  return name;
}
