/**
 * THE WAY FROM PROFILE SETTINGS TO A MEMBER'S HYPHA ACCOUNT. "Connected tools and agents" is where people look for it;
 * the account itself is linked on the profile (HyphaProfileCard), so this is a door and no second form.
 *
 * It draws nothing where linking is closed and this member has nothing linked, the same rule that card keeps.
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import type { MyHypha } from "@shared/hyphaPeople";
import { authToken } from "@/lib/gameApi";
import { BTN_PRIMARY, CARD, EYEBROW } from "@/components/journey/look";
import { ask } from "./bridgeApi";

export default function HyphaSettingsDoor() {
  const { t } = useLingui();
  const [mine, setMine] = useState<MyHypha | null>(null);
  useEffect(() => {
    void (async () => {
      const got = await ask<MyHypha>(fetch("/api/hypha/people/me", { headers: { Authorization: `Bearer ${authToken() ?? ""}` } }));
      if (got.ok && typeof got.body?.open === "boolean") setMine(got.body);
    })();
  }, []);

  if (!mine || (!mine.open && !mine.linked && !mine.request)) return null;
  const begun = !!mine.linked || mine.request?.state === "waiting";
  return (
    <section className={`${CARD} space-y-3`} data-testid="settings-hypha-door">
      <p className={EYEBROW}>{t({ message: "Your Hypha account", context: "settings: eyebrow over the door to the member's Hypha account" })}</p>
      <p className="text-base text-foreground">
        {mine.linked
          ? t({ message: "Your wallet there is linked. Change it, or see what you hold, on your profile.", context: "settings: what the Hypha door leads to, once an account is linked" })
          : begun
            ? t({ message: "A steward is looking at the wallet you sent. See how it stands on your profile.", context: "settings: what the Hypha door leads to, while a steward looks" })
            : t({ message: "Link it, so this village knows which wallet there is yours.", context: "settings: what the Hypha door leads to, before an account is linked" })}
      </p>
      <Link href="/profile#hypha" className={BTN_PRIMARY}>
        {begun ? t({ message: "Open your Hypha account", context: "settings: the door to a Hypha account" }) : t({ message: "Link your Hypha account", context: "settings: the door to linking a Hypha account" })}
      </Link>
    </section>
  );
}
