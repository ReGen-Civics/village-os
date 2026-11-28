/**
 * A page that is nothing but the garden's gate, for byPerson.test.tsx, written from shared/gardenOutsideGate.ts
 * (gardenOutsidePages.test.ts holds it to that text). Nothing in the app imports it.
 */
import { lazy as gardenLazy, Suspense as GardenSuspense } from "react";
import { useAuth as useGardenAuth } from "@/contexts/AuthContext";
import { hasAdminAccess as gardenAdminAccess } from "@/lib/adminAccess";

function Fixture() {
  return <p data-testid="page">today</p>;
}

/*
 * THE ADMIN GARDEN: with the village's garden dial on, a person who may open Admin finds this page inside its garden
 * place (shared/gardenOutsidePages.ts); everybody else gets the page itself, with nothing more fetched. The same
 * lines end every gardened page: shared/gardenOutsideGate.ts says why they are here.
 */
const GardenDoor = gardenLazy(() => import("@/components/admin/gardenOutside/OutsideDoor"));

export default function FixtureInGarden() {
  if (!gardenAdminAccess(useGardenAuth().user)) return <Fixture />;
  return (
    <GardenSuspense fallback={null}>
      <GardenDoor page={Fixture} pageProps={{}} />
    </GardenSuspense>
  );
}
