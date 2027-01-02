/**
 * THE SHEET'S TWO ROWS OF DOORS (B+, 8 Dec 2026), drawn by pages/Profile.tsx.
 *
 *   SheetTopRow   at the top of Today: the search over the sheet and settings, and the two doors (Settings, Invite)
 *   SheetFoot     at the sheet's foot: the line that says what lives in settings, and the quick links the old page
 *                 carried as a card (the lead, 8 Dec 2026: "are we sure we're not losing anything?")
 */
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { Settings, UserPlus } from "lucide-react";
import SheetSearch from "@/components/profileSheet/SheetSearch";
import { BTN_LINE, LINK } from "@/components/profileDash/dashUi";
import { useStoryPageShown } from "@/lib/brochure";

export function SheetTopRow() {
  const { t } = useLingui();
  return (
      <div className="flex items-start gap-3 pt-4 sm:gap-4 sm:pt-8">
        <div className="min-w-0 flex-1">
          <SheetSearch />
        </div>
        <Link
          href="/profile/settings"
          className={`${BTN_LINE} max-sm:min-h-12 max-sm:w-12 max-sm:px-0`}
          aria-label={t({ message: "Settings", context: "Profile: the top row's door to the settings page" })}
          data-settings-door=""
        >
          <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
          <span className="max-sm:sr-only">{t({ message: "Settings", context: "Profile: the top row's door to the settings page" })}</span>
        </Link>
        <a
          href="#invite"
          className={`${BTN_LINE} max-sm:min-h-12 max-sm:w-12 max-sm:px-0`}
          aria-label={t({ message: "Invite a friend", context: "Profile: the top row's door to inviting" })}
        >
          <UserPlus className="h-[18px] w-[18px]" aria-hidden="true" />
          <span className="max-sm:sr-only">{t({ message: "Invite", context: "Profile: the top row's door to inviting, short" })}</span>
        </a>
      </div>
  );
}

export function SheetFoot() {
  const { t } = useLingui();
  const storyShown = useStoryPageShown();
  return (
      <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-dash-edge pt-6 text-sm text-muted-foreground">
        <p className="m-0">
          {t({ message: "Your account, notifications, language and inner life live in settings.", context: "Profile: the line at the foot of the sheet" })}
        </p>
        <nav aria-label={t({ message: "Quick links", context: "Profile: the foot of the sheet's links to other pages" })} className="flex flex-wrap items-center gap-x-5">
          {[
            { href: "/quests", label: t({ message: "Quests", context: "profile, quick links" }) },
            { href: "/circles", label: t({ message: "Circles", context: "profile, quick links" }) },
            { href: "/housing", label: t({ message: "Housing", context: "profile, quick links" }) },
          ]
            .filter((l) => storyShown(l.href))
            .map((l) => (
              <Link key={l.href} href={l.href} className={`${LINK} inline-flex min-h-11 items-center`}>
                {l.label}
              </Link>
            ))}
          <Link href="/profile/settings" className={`${LINK} inline-flex min-h-11 items-center`}>
            {t({ message: "Open settings", context: "Profile: the foot of the sheet's door to the settings page" })}
          </Link>
        </nav>
      </div>
  );
}
