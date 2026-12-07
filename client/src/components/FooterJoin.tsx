/**
 * THE FOOTER'S JOIN COLUMN, the ways in. Layout draws it first for a signed-out reader and after Community for a
 * signed-in one, as before (the lead's ruling, relayed 28 Nov 2026). It moves in the DOM, so the tab order and a
 * screen reader meet it where the eye does. Its own file because Layout.tsx sits at the monolith ratchet's line.
 */
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";

const LINK = "text-white hover:underline transition-colors text-sm flex min-h-11 items-center";

export default function FooterJoin({ storyShown, footerName, commerce, crowdpool }: {
  storyShown: (href: string) => boolean;
  footerName: (href: string, fallback: string) => string;
  commerce: boolean;
  crowdpool: boolean;
}) {
  const { t } = useLingui();
  return (
    <div>
      <h2 className="font-display text-lg font-semibold mb-4"><Trans context="Layout, h2">Join</Trans></h2>
      <ul className="space-y-0">
        {storyShown("/investor") && (
          <li>
            <Link href="/investor" className={LINK}>
              {footerName("/investor", "Investor")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
            </Link>
          </li>
        )}
        {storyShown("/steward") && (
          <li>
            <Link href="/steward" className={LINK}>
              {footerName("/steward", "Village Steward")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
            </Link>
          </li>
        )}
        {storyShown("/resident") && (
          <li>
            <Link href="/resident" className={LINK}>
              {footerName("/resident", "Resident")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
            </Link>
          </li>
        )}
        {storyShown("/prosperity") && (
          <li>
            <Link href="/prosperity" className={LINK}>
              {footerName("/prosperity", "Prosperity Creator")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
            </Link>
          </li>
        )}
        {storyShown("/visit") && (
          <li>
            <Link href="/visit" className={LINK}>
              {footerName("/visit", "Plan a Visit")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
            </Link>
          </li>
        )}
        {/* Work with us: the four ways to build, top of /roles, and the partner form (the lead, 23 Nov 2026). */}
        <li><Link href="/roles#four-ways" className={LINK} data-footer-four-ways="">{footerName("/work-with-us", "Work With Us")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}</Link></li>
        <li><Link href="/partner" className={LINK}>{t({ message: "Become a partner", context: "four ways to build: a partnership" })}</Link></li>
        {storyShown("/opportunities") && (
          <li>
            <Link href="/opportunities" className={LINK}>
              {footerName("/opportunities", "Business Opportunities")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
            </Link>
          </li>
        )}
        {commerce && (
          <li>
            <Link href="/contribute" className={LINK}>
              <Trans context="Layout, Link">Contribute</Trans>
            </Link>
          </li>
        )}
        {/* Three module pages that lived behind exactly one menu entry
            each. The footer is the second door: it is on every page, it
            survives a nav reshuffle, and it costs a fork nothing when
            the module is off. */}
        {crowdpool && (
          <li>
            <Link href="/campaigns" className={LINK}>
              <Trans context="Layout, Link">Crowd pooling</Trans>
            </Link>
          </li>
        )}
      </ul>
    </div>
  );
}
