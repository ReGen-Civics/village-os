/**
 * THE ROAD TO LAUNCH, inside the garden's frame.
 *
 *   /admin/road            the fourteen stones, in order, each with its state
 *   /admin/road/<stone>    one stone: what it is for, and every control that
 *                          sits on it, working as it works today
 *
 * BEHIND THE VILLAGE'S DIAL (`platform.admin_garden`, off by default). With
 * the dial off this page is not a place: it sends whoever opened it to the
 * launch page they have always had, and that page draws exactly as before.
 * With the dial on, the old launch page and the old setup game send their
 * people here (shared/roadDoors.ts), each old view landing on its stone.
 *
 * WHO SEES IT. Whoever may read the launch page: an admin or a founder. A
 * member keeps the member's copy of the old page, which holds the test run
 * and the hand-over, and a stranger meets its sign-in.
 *
 * The file is named Admin*.tsx so the build keeps it in a chunk of its own
 * (client/src/lib/privilegedChunks.ts): nobody who is not on the road ever
 * downloads it, and nothing here is on any page's first view.
 */
import { Redirect, useRoute } from "wouter";
import Layout from "@/components/Layout";
import { Garden } from "@/components/admin/garden";
import RoadFrame from "@/components/road/RoadFrame";
import { useRoadDial } from "@/components/road/roadData";
import { useAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/lib/adminAccess";
import { authToken } from "@/lib/gameApi";
import { OLD_LAUNCH_PATH } from "@shared/roadDoors";
import { ROAD_PATH, isRoadStoneId } from "@shared/roadStones";

export default function AdminRoad() {
  const { user, loading } = useAuth();
  const mayRead = hasAdminAccess(user);
  const token = loading ? undefined : mayRead ? authToken() : null;
  const dial = useRoadDial(token);
  const [, params] = useRoute(`${ROAD_PATH}/:stone`);

  // Nothing is drawn while the answer is not known, so neither page flashes before the other.
  if (loading || dial === "unknown") return <Layout><div className="min-h-screen" aria-busy="true" /></Layout>;
  if (!user || !mayRead || !token || dial === "off") return <Redirect to={OLD_LAUNCH_PATH} replace />;

  const stone = params?.stone;
  if (stone !== undefined && !isRoadStoneId(stone)) return <Redirect to={ROAD_PATH} replace />;

  return (
    <Layout>
      <Garden personKey={String(user.id)}>
        <RoadFrame token={token} stone={stone ?? null} isFounder={user.role === "founder"} />
      </Garden>
    </Layout>
  );
}
