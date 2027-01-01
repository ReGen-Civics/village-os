/**
 * Where every admin tab lives, in six plain areas.
 *
 * Home is the start page unless this device has turned it off. An old
 * `?tab=` link still opens that tab. The names and the one-line help are
 * the words a new steward reads.
 *
 * A tab is listed here once. A tab that was folded into another keeps its
 * address in adminTabAliases.ts and has no row here, so Home never shows one
 * page under two rows.
 */
import { i18n } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { storedText, writeStored } from "@/lib/safeStorage";
import { tabLanding } from "./adminTabAliases";

export const HOME_SWITCH_KEY = "admin.homeBase";

import type { AreaId } from "@shared/adminTabs";

export type { AreaId };

export interface AdminArea {
  id: AreaId;
  name: string;
  plain: string;
  help: string;
}

const AREA_WORDS: Record<AreaId, { name: MessageDescriptor; plain: MessageDescriptor; help: MessageDescriptor }> = {
  today: {
    name: msg({ message: "Today", context: "admin home, an area's name" }),
    plain: msg({ message: "What needs you now", context: "admin home, an area's name in plain words" }),
    help: msg({ message: "Start here. It shows what is waiting and where to go next.", context: "admin home, an area's one-line help" }),
  },
  inbox: {
    name: msg({ message: "Inbox", context: "admin home, an area's name" }),
    plain: msg({ message: "Everything people sent you", context: "admin home, an area's name in plain words" }),
    help: msg({ message: "Requests, notes and things waiting for an answer.", context: "admin home, an area's one-line help" }),
  },
  people: {
    name: msg({ message: "People", context: "admin home, an area's name" }),
    plain: msg({ message: "Members and players", context: "admin home, an area's name in plain words" }),
    help: msg({ message: "Who is here, and the roles they hold.", context: "admin home, an area's one-line help" }),
  },
  village: {
    name: msg({ message: "Your village", context: "admin home, an area's name" }),
    plain: msg({ message: "How the village is set up", context: "admin home, an area's name in plain words" }),
    help: msg({ message: "The pages, the rules and the parts you can turn on.", context: "admin home, an area's one-line help" }),
  },
  events: {
    name: msg({ message: "Events and messages", context: "admin home, an area's name" }),
    plain: msg({ message: "What you tell people", context: "admin home, an area's name in plain words" }),
    help: msg({ message: "The calendar and the mail the village sends.", context: "admin home, an area's one-line help" }),
  },
  connections: {
    name: msg({ message: "Connections", context: "admin home, an area's name" }),
    plain: msg({ message: "Outside services the village uses", context: "admin home, an area's name in plain words" }),
    help: msg({ message: "Email, payments and the other services the village connects to.", context: "admin home, an area's one-line help" }),
  },
};

/**
 * Each word is read through a getter, so it is said in the language the page is in when it is READ (inside a
 * component's render), not the one it was in when this file loaded.
 */
export const ADMIN_AREAS: AdminArea[] = (["today", "inbox", "people", "village", "events", "connections"] as AreaId[]).map((id) => ({
  id,
  get name() { return i18n._(AREA_WORDS[id].name); },
  get plain() { return i18n._(AREA_WORDS[id].plain); },
  get help() { return i18n._(AREA_WORDS[id].help); },
}));

// The tab table lives in shared/adminTabs.ts, so the server and the registry of acts read the same rows.
export { ADMIN_TABS, tabEntry, tabsInArea, type AdminTabEntry } from "@shared/adminTabs";

export function homeBaseOn(): boolean {
  return storedText("local", HOME_SWITCH_KEY) !== "0";
}

export function setHomeBaseOn(on: boolean): void {
  writeStored("local", HOME_SWITCH_KEY, on ? "1" : "0");
}

/** The tab to open when the address does not name one. */
export function fallbackAdminTab(): string {
  return homeBaseOn() ? "home" : "submissions";
}

/**
 * An explicit `?tab=` wins. A bare /admin uses the device's start page. A tab
 * that was folded into another opens the one that holds its control now.
 */
export function tabFromSearch(search: string): string {
  const named = new URLSearchParams(search).get("tab");
  return named && named.trim() ? tabLanding(named).tab : fallbackAdminTab();
}
