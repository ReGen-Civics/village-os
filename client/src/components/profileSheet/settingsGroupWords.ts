/**
 * THE SETTINGS GROUPS' NAMES AND SEARCH WORDS, held once for the two searches that read them: the settings page's
 * own box (pages/ProfileSettings.tsx) and the profile's "Find anything on your sheet or in settings" (sheetSearch.ts).
 * Kept beside each other they cannot drift, which two copies of a word list always do.
 */
import { msg } from "@lingui/core/macro";
import { i18n as appI18n, type I18n, type MessageDescriptor } from "@lingui/core";

export const SETTINGS_GROUPS = ["account", "privacy", "notifications", "look", "inner", "agents"] as const;
export type SettingsGroup = (typeof SETTINGS_GROUPS)[number];

export const SETTINGS_GROUP_WORDS: Record<SettingsGroup, { label: MessageDescriptor; words: MessageDescriptor }> = {
  account: {
    label: msg({ message: "Account", context: "settings: a group" }),
    words: msg({ message: "email, address, time zone, booking link, agreements, sign out", context: "settings: words a search for the account group matches" }),
  },
  privacy: {
    label: msg({ message: "Privacy", context: "settings: a group" }),
    words: msg({ message: "who sees what, visitors, first name, roles, badges, standing, borrowed, booked, calendar, home", context: "settings: words a search for the privacy group matches" }),
  },
  notifications: {
    label: msg({ message: "Notifications and your data", context: "settings: a group" }),
    words: msg({ message: "email, digest, reminders, delete, leave, data", context: "settings: words a search for the notifications group matches" }),
  },
  look: {
    label: msg({ message: "Language and look", context: "settings: a group" }),
    words: msg({ message: "language, Spanish, English, light, dark, mode", context: "settings: words a search for the look group matches" }),
  },
  inner: {
    label: msg({ message: "Inner life", context: "settings: a group" }),
    words: msg({ message: "Gene Keys, Human Design, lines, character, class", context: "settings: words a search for the inner life group matches" }),
  },
  agents: {
    label: msg({ message: "Connected tools and agents", context: "settings: a group" }),
    words: msg({ message: "guide, agent, token, key, inbox, assistant", context: "settings: words a search for the agents group matches" }),
  },
};

/** A group's name and search words in the reader's language. */
export function settingsGroupWords(group: SettingsGroup, i18n: Pick<I18n, "_"> = appI18n): { label: string; words: string } {
  return { label: i18n._(SETTINGS_GROUP_WORDS[group].label), words: i18n._(SETTINGS_GROUP_WORDS[group].words) };
}
