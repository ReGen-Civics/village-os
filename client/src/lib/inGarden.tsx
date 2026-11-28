/**
 * AN ADMIN PAGE OUTSIDE /admin, DRAWN INSIDE ITS GARDEN PLACE (the Admin Garden, the outside pages).
 *
 * The router wraps each such page once: `inGarden(AdminReview)`. Which place it opens in is read from
 * shared/gardenOutsidePages.ts by the page's address, inside the garden's own lazy chunk, so nothing here names a
 * place and nothing here is typed twice.
 *
 * EXACTLY TODAY FOR A READER WHO CANNOT OPEN ADMIN (a steward, a circle's lead, an applicant, a member, a visitor,
 * the signed-out browser): the page itself, with nothing fetched. This file is on every visitor's first view, so it
 * asks one question with what the browser already holds and leaves the rest to a small lazy door that only an
 * admin's browser loads (components/admin/gardenOutside/OutsideDoor.tsx): the dial, the old admin, the place.
 *
 * The page is the same component in every case, with the same props. Nothing here decides who may open it: every
 * page keeps its own route, its own gate and its own refusal.
 */
import { lazy, Suspense, type ComponentType } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/lib/adminAccess";

const Door = lazy(() => import("@/components/admin/gardenOutside/OutsideDoor"));

export function inGarden<P extends object>(Page: ComponentType<P>): ComponentType<P> {
  return function InGarden(props: P) {
    if (!hasAdminAccess(useOptionalAuth()?.user)) return <Page {...props} />;
    return (
      <Suspense fallback={null}>
        <Door page={Page as ComponentType<object>} pageProps={props} />
      </Suspense>
    );
  };
}
