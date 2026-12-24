/**
 * THE SMALL COUNTS A MEMBER SEES beside a menu entry and on the menu buttons: open tasks, unread messages, what waits on
 * them. Each is a chunk of its own, so the first page's scripts do not grow, and one whose file is lost is a missing
 * count, never an error in place of the page (lib/lateExtra.ts). One place for all who draw them.
 */
import { atOnce, lateExtra } from "@/lib/lateExtra";

export const TaskCountBadge = lateExtra(() => import("@/components/tasks/TaskCountBadge"), atOnce);
export const MessageCountBadge = lateExtra(() => import("@/components/messages/MessageCountBadge"), atOnce);
export const WaitingCount = lateExtra(() => import("@/components/nav/WaitingCount"), atOnce);
