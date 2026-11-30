/**
 * /partner is an old address. Proposing business with the village has one intake now, /work-with-us, and the partner
 * questions live there (`?kind=partner`, components/work/PartnerForm.tsx). This keeps every old link, bookmark and
 * email that points here working.
 */
import { Redirect } from "wouter";
import { PARTNER_INTAKE_HREF } from "@shared/contributorRoutes";

export default function Partner() {
  return <Redirect to={PARTNER_INTAKE_HREF} replace />;
}
