import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { entranceLikely } from "@/lib/entranceStatus";
import { authToken, useGameConfig } from "@/lib/gameApi";
import { LocaleProvider } from "./LocaleProvider";
import { forgetHolder, loadMyWords } from "./holderWords";
import { loadVillageWords } from "./villageWords";

/**
 * The app's language sources, wired into the provider (internal spec i18n,
 * US1, US2.4, US3).
 *
 * The member's saved choice comes from their profile (`prefs.locale`), the
 * village default from the public config (dial `village.default_locale`).
 * When a signed-in member picks a language it is saved to their profile, so it
 * follows them to every device; a visitor's stays in this browser.
 */
function saveForMember(tag: string | null): void {
  const token = authToken();
  if (!token) return;
  fetch("/api/profile/locale", {
    // save-ok: local-first. The provider has already switched the page and
    // stored the choice in this browser; the server copy only carries it to
    // another device, so a refusal costs nothing the member can see here.
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ locale: tag ?? "" }),
  }).catch(() => {});
}

export function LocaleRoot({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const { user } = useAuth();
  const config = useGameConfig();
  const saved = user?.prefs?.locale ?? null;
  const villageDefault = config?.defaultLocale ?? null;
  const offered = config?.offeredLocales ?? null;
  // The village's own words (docs/EDIT_WORDS_SPEC.md, 8.1): the published ones when the config names a version for a
  // language, and nothing at all otherwise; a holder's waiting ones once after sign-in.
  const wordsVersion = config?.wordsVersion;
  useEffect(() => {
    // Outside the portal entrance the door's own changed sentences come with its status, and the rest is refused until they are in.
    if (wordsVersion && !entranceLikely()) loadVillageWords(wordsVersion);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the version map is what the fetch follows
  }, [wordsVersion]);
  const signedInAs = user?.id ?? null;
  useEffect(() => {
    if (signedInAs) void loadMyWords();
    else forgetHolder();
  }, [signedInAs]);
  return (
    <LocaleProvider sources={{ saved, villageDefault, offered }} fallback={fallback} onChoose={saveForMember}>
      {children}
    </LocaleProvider>
  );
}
