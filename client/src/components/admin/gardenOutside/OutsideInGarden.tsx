/**
 * AN OUTSIDE PAGE, DRAWN INSIDE ITS PLACE (Admin's side of the outside pages; loaded only by Admin, lazily).
 *
 * At /admin?tab=outside&page=<its address>, Admin hands the garden's shell the page's place (outsideAddress.ts) and
 * draws this as the place's page. The page is today's own component, unchanged. It reads its own address through a
 * router of its own: its route's parameters, its search, and every link it follows go to the real address, where the
 * page's own gate brings a person in the garden back inside. Its site menus give way to the place's (gardenOutside.css).
 *
 * The Village board is drawn here even while the village's story pages are hidden: the board is an admin's tool, and
 * in the garden it is reached by this address, never by the story page's.
 */
import { Suspense } from "react";
import { Trans } from "@lingui/react/macro";
import { Route, Router, useLocation } from "wouter";
import { titleRepeatsHeader, type outsideOf } from "./outsideAddress";
import { OUTSIDE_PAGE_LOADERS } from "./pageLoaders";
import "./gardenOutside.css";

export default function OutsideInGarden({ open }: { open: NonNullable<ReturnType<typeof outsideOf>> }) {
  const [, navigate] = useLocation();
  const pattern = open.found?.page.path;
  const Page = pattern ? OUTSIDE_PAGE_LOADERS[pattern] : undefined;
  if (!pattern || !Page) {
    return (
      <p className="text-sm text-muted-foreground" data-garden-outside-missing="">
        <Trans context="admin garden, an address that names no page the garden draws">This page does not open inside the garden.</Trans>
      </p>
    );
  }
  // The page's own address, as the page reads it; whatever it follows is a real address.
  const hook = (): [string, typeof navigate] => [open.path, navigate];
  const searchHook = () => open.search;
  return (
    <div data-garden-outside="">
      <div data-garden-outside-page="" data-garden-outside-named={titleRepeatsHeader(pattern) ? "" : undefined}>
        <Router hook={hook} searchHook={searchHook}>
          <Suspense fallback={null}>
            <Route path={pattern} component={Page} />
          </Suspense>
        </Router>
      </div>
    </div>
  );
}
