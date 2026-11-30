/**
 * /partner is an old address. Proposing business with the village has one intake now, /work-with-us, and the partner
 * questions live there (`?kind=partner`, components/work/PartnerForm.tsx). This keeps every old link, bookmark and email
 * that points here working: it redirects while the village serves /work-with-us.
 *
 * A village that switched /work-with-us off keeps the partner questions on this address, so switching the intake off
 * never takes a way of proposing away from it (nothing is removed without Rye's ruling).
 */
import { Redirect } from "wouter";
import Layout from "@/components/Layout";
import { useLingui } from "@lingui/react/macro";
import { useStoryPageShown } from "@/lib/brochure";
import { useRouteWords } from "@/components/ContributorRoutes";
import PartnerForm from "@/components/work/PartnerForm";
import { EYEBROW, H1, LEDE, WORLD } from "@/components/journey/look";
import { PARTNER_INTAKE_HREF } from "@shared/contributorRoutes";

export default function Partner() {
  const { t } = useLingui();
  const shown = useStoryPageShown();
  const words = useRouteWords().partner;
  if (shown("/work-with-us")) return <Redirect to={PARTNER_INTAKE_HREF} replace />;
  return (
    <Layout>
      <section className={`${WORLD} py-16 sm:py-24`}>
        <div className="container grid max-w-3xl gap-8">
          <header className="grid gap-3">
            <p className={EYEBROW}>{t({ message: "Four ways to build", context: "partner form: eyebrow" })}</p>
            <h1 className={H1}>{words.verb}</h1>
            <p className={LEDE}>{words.line}</p>
          </header>
          <PartnerForm />
        </div>
      </section>
    </Layout>
  );
}
