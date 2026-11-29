/**
 * THE ROLL COUNTER, on Bring your first people: how many the launch vote's roll holds against the number it needs,
 * who is on it, who holds the founder role and is not (with the one thing that would put them on it), and the two
 * ways to more: invite somebody (the member's own invite panel, the same door every member uses) and give an account
 * the founder role (Admin, People: only a founder gives it, until the vote carries).
 *
 * Every number is the launch read's (`GET /api/admin/launch`, vote.onTheRoll, vote.yesNeeded, vote.founders,
 * vote.notOnTheRoll), so this counter and the vote's own refusal never disagree.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { HINT, LABEL, LINK, TILE } from "@/components/journey/look";

const InvitePanel = lazy(() => import("@/components/profile/InvitePanel"));

interface VoteRead {
  onTheRoll: number | null;
  yesNeeded?: number | null;
  roll?: "founders" | "members";
  founders?: Array<{ id: string; name: string }>;
  notOnTheRoll?: Array<{ id: string; name: string; reason: "not_signed_in" | "left" }>;
}

export default function RollHere({ token }: { token: string }) {
  const { t } = useLingui();
  const [vote, setVote] = useState<VoteRead | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/admin/launch`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setVote(d?.vote ?? null))
      .catch(() => live && setVote(null));
    return () => {
      live = false;
    };
  }, [token]);

  if (!vote) return null;
  const on = Number(vote.onTheRoll ?? 0);
  const need = Number(vote.yesNeeded ?? 3);
  const founders = vote.roll !== "members";
  const away = vote.notOnTheRoll ?? [];
  return (
    <div className="flex flex-col gap-3">
      <div className={TILE} data-road-roll={`${on}/${need}`}>
        <p className={LABEL}>
          {founders
            ? t({ message: `${on} of ${need} founders on the launch roll`, context: "road to launch, the roll counter on Bring your first people" })
            : t({ message: `${on} of ${need} members on the launch roll`, context: "road to launch, the roll counter on Bring your first people" })}
        </p>
        {vote.founders?.length ? <p className={HINT}>{vote.founders.map((f) => f.name).join(", ")}</p> : null}
        {away.map((a) => (
          <p key={a.id} className={HINT} data-road-roll-away={a.reason}>
            {a.reason === "not_signed_in"
              ? t({ message: `${a.name} holds the founder role and has never signed in, so that account is not on the roll yet. Signing in puts it there.`, context: "road to launch, a founder off the roll who never signed in" })
              : t({ message: `${a.name} holds the founder role and has left the village, so that account does not count.`, context: "road to launch, a founder off the roll who left" })}
          </p>
        ))}
        {founders ? (
          <p className={HINT}>
            <Trans context="road to launch, how to add a founder">A founder gives the founder role on a person's card</Trans>{" "}
            <Link href="/admin?tab=players" className={LINK}>
              <Trans context="road to launch, the link to People">in Admin, People</Trans>
            </Link>
            .
          </p>
        ) : null}
      </div>
      <Suspense fallback={null}>
        <InvitePanel />
      </Suspense>
    </div>
  );
}
