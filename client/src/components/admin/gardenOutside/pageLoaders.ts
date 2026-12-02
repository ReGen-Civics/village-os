/**
 * THE OUTSIDE PAGES, AS THE GARDEN LOADS THEM (Admin's side: admin code may import a member page; that direction costs
 * a member nothing). One lazy page per mounted route path in shared/gardenOutsidePages.ts; gardenOutsidePages.test.ts
 * holds the two equal. Each module's default export is the page with its garden gate, which on /admin draws the page.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

type Page = LazyExoticComponent<ComponentType<object>>;

export const OUTSIDE_PAGE_LOADERS: Readonly<Record<string, Page>> = {
  "/admin/review": lazy(() => import("@/pages/AdminReview")),
  "/admin/proposals": lazy(() => import("@/pages/ProposedChanges")),
  "/governance/work": lazy(() => import("@/pages/Review")),
  "/governance/decisions": lazy(() => import("@/pages/Decisions")),
  "/review/structure/:batchId": lazy(() => import("@/pages/StructureReview")),
  "/governance/decisions/:id": lazy(() => import("@/pages/Decision")),
  "/governance/decisions/changes/:id": lazy(() => import("@/pages/ChangeRequest")),
  "/governance/decisions/drafts/:draftId": lazy(() => import("@/pages/OrgDraft")),
  // Consent between meetings: the Decisions page draws it by its address (pages/Decisions.tsx).
  "/governance/consent/:id": lazy(() => import("@/pages/Decisions")),
  "/admin/role-progress": lazy(() => import("@/pages/RoleProgress")),
  "/open-proposals/:id": lazy(() => import("@/pages/OpenProposal")),
  "/open-proposals/:id/references": lazy(() => import("@/pages/ApplicationReferences")),
  "/role-applications/:id": lazy(() => import("@/pages/SeatApplication")),
  "/powers": lazy(() => import("@/pages/Powers")),
  "/governance/treasury": lazy(() => import("@/pages/GovernanceTreasury")),
  "/network": lazy(() => import("@/pages/Network")),
  "/project-history": lazy(() => import("@/pages/ProjectHistory")),
};
