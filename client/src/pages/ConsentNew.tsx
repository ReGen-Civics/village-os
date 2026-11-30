/**
 * SEND FOR CONSENT: a member holding a role sends a proposal to the anchor
 * circle (docs/CIRCLE_CONSENT_DESIGN.md). Reached from the profile and from
 * the decision board. The page names the circle and how many people it asks,
 * what silence means, and that the trial binds nothing; then the form.
 */
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import ModuleGate, { SignInDoors } from "@/components/modules/ModuleGate";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { CARD, EYEBROW, FIELD, H1, HINT, LABEL, LEDE, WORLD } from "@/components/journey/look";
import ProposalForm from "@/components/consent/ProposalForm";
import TrialNote from "@/components/consent/TrialNote";
import { fetchStart, sendProposal, type Start } from "@/components/consent/consentClient";

export default function ConsentNew() {
  const { user } = useAuth();
  const modules = useModules();
  const governance = useModule("governance");
  const { t } = useLingui();
  const [, navigate] = useLocation();
  const [start, setStart] = useState<Start | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [roleId, setRoleId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !governance) return;
    void fetchStart().then((r) => {
      if (!r.ok) return setFailed(r.error);
      setStart(r.data);
      setRoleId(r.data.seats[0]?.roleId ?? "");
    });
  }, [user, governance]);

  if (modules.loaded && !governance) return <ModuleGate moduleId="governance" name="Decisions" />;

  const circle = start?.circle?.name ?? "";
  const ready = !!start && !!start.circle && start.seats.length > 0 && start.askedCount > 0;

  return (
    <Layout>
      <div className={WORLD}>
        <div className="container max-w-3xl space-y-6 px-4 py-8 sm:py-12">
          <header>
            <p className={EYEBROW}>
              <Trans context="consent between meetings: the send page, eyebrow">Between meetings</Trans>
            </p>
            <h1 className={`${H1} mt-1`}>
              {circle ? (
                <Trans context="consent between meetings: the send page, heading with the circle's name">Send for {circle} consent</Trans>
              ) : (
                <Trans context="consent between meetings: the send page, heading">Send for consent</Trans>
              )}
            </h1>
            <p className={`${LEDE} mt-2`}>
              <Trans context="consent between meetings: the send page, lede">
                Everyone asked can consent, advise, object or ask for a call. Silence counts as consent only for a person the message reached, and never for the kinds that need a clear yes. Mark it high priority and it needs at least one person's yes as well.
              </Trans>
            </p>
          </header>

          {!user ? (
            <div className={CARD}>
              <SignInDoors next="/governance/consent/new" />
            </div>
          ) : failed ? (
            <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
              {failed}
            </p>
          ) : !start ? (
            <p className={HINT} role="status">
              <Trans context="consent between meetings: the send page">Reading who would be asked.</Trans>
            </p>
          ) : (
            <section className={`${CARD} space-y-5`}>
              {start.trial ? <TrialNote /> : null}
              {!start.circle ? (
                <p className={HINT}>
                  <Trans context="consent between meetings: the send page">This village has not marked an anchor circle in its org chart yet, so there is nobody to ask.</Trans>
                </p>
              ) : start.seats.length === 0 ? (
                <p className={HINT}>
                  <Trans context="consent between meetings: the send page">Sending for consent opens to members who hold a role.</Trans>
                </p>
              ) : start.askedCount === 0 ? (
                <p className={HINT}>
                  <Trans context="consent between meetings: the send page">Nobody else holds a role in the anchor circle, so there is nobody to ask.</Trans>
                </p>
              ) : (
                <p className={HINT}>
                  <Trans context="consent between meetings: the send page, who is asked">
                    People asked in {circle}: {start.askedCount}. They have {start.windowHours} hours, and the clock pauses while a call waits.
                  </Trans>
                </p>
              )}
              {ready && (
                <ProposalForm
                  busy={busy}
                  error={error}
                  submitLabel={t({ message: "Send for consent", context: "consent between meetings: the send button" })}
                  before={
                    <label className={`${LABEL} block`}>
                      <Trans context="consent between meetings: the form, the role you propose from">The role you propose from</Trans>
                      <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className={`${FIELD} mt-1 block min-h-11 w-full text-base`}>
                        {start.seats.map((s) => (
                          <option key={s.roleId} value={s.roleId}>
                            {s.roleName}
                          </option>
                        ))}
                      </select>
                    </label>
                  }
                  onSubmit={async (w) => {
                    setBusy(true);
                    setError(null);
                    const r = await sendProposal({ ...w, proposerRoleId: roleId });
                    setBusy(false);
                    if (!r.ok) return setError(r.error === "offline" ? t`That did not go through. Try again in a moment.` : r.error);
                    navigate(`/governance/consent/${r.data.id}`);
                  }}
                />
              )}
              <Link href="/governance/decisions#consent" className="inline-flex min-h-11 items-center text-sm font-semibold text-notice hover:underline">
                <Trans context="consent between meetings: back to the board">Back to the decisions</Trans>
              </Link>
            </section>
          )}
        </div>
      </div>
    </Layout>
  );
}
