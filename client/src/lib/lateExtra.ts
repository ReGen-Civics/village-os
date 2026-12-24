/**
 * A LATE EXTRA THAT CANNOT BE HAD IS A MISSING EXTRA, never an error a visitor meets (23 Dec 2026).
 *
 * The shell's extras (the corner, the menu's joys, the glow on a section, Edit words' root) arrive after the first view
 * (lib/afterFirstView.ts), often while somebody is already typing. A lazy piece whose file does not arrive throws where
 * it is drawn, and the nearest boundary then puts a card in place of the whole page, their words with it. So an extra is
 * drawn through this: after the first view, or `atOnce`, and as nothing at all when its file is lost.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { firstViewDone } from "@/lib/afterFirstView";

/** For an extra the page draws from its start: it waits for nothing. */
export const atOnce = (): boolean => true;

export function lateExtra<T extends ComponentType<any>>(load: () => Promise<{ default: T }>, now: () => boolean = () => false): LazyExoticComponent<T> {
  return lazy(() => (now() ? Promise.resolve() : firstViewDone()).then(load).catch(() => ({ default: (() => null) as unknown as T })));
}
