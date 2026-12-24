/**
 * The count beside an account entry, in the avatar menu and the drawer: My tasks' open tasks, Messages' unread, and
 * Waiting on you's waiting things (NavLink.count). Each badge (nav/countBadges.ts) is read only while the menu is open, so
 * nothing polls.
 */
import { Suspense } from "react";
import { MessageCountBadge, TaskCountBadge, WaitingCount } from "@/components/nav/countBadges";
import type { NavLink } from "@/config/nav";

/** `named`: on a host with another name (a shut folder), the waiting count says what it counts; a row says just the number. */
export default function AccountCount({ count, who, named = false }: { count: NavLink["count"]; who: string | number; named?: boolean }) {
  if (!count) return null;
  return (
    <Suspense fallback={null}>
      {count === "tasks" ? <TaskCountBadge who={who} /> : count === "messages" ? <MessageCountBadge who={who} /> : <WaitingCount who={who} bare={!named} />}
    </Suspense>
  );
}
