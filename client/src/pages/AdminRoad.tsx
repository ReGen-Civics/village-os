/**
 * THE ROAD TO LAUNCH'S OWN ADDRESSES, kept so every link ever sent still lands:
 *
 *   /admin/road            the stone list
 *   /admin/road/<stone>    one stone
 *
 * The road itself is the Ceiba's views now (client/src/components/admin/ceiba/). So this page only sends a person on:
 *
 *   in the garden          to the Ceiba's view, `/admin?place=ceiba&view=<stone>`, with the rest of the address
 *                          (`?view=list` becomes `show=list`, `?item=` stays), in place, so the back button skips it
 *   signed out             to the stone, where the sign-in keeps its address
 *   not in the garden      to the launch page they have always had, kept there by ?old=1 so the two never send
 *                          each other round (the garden's switch off, or this person on the old admin)
 *
 * The Ceiba's `whenOff` names this page, so a view opened with the garden off arrives here and goes on to the old
 * launch page.
 *
 * WHO. Whoever may read the launch page: an admin or a founder. Anybody else goes to the old page, which keeps the
 * member's copy and its sign-in. The file is named Admin*.tsx so the build keeps it in a chunk of its own
 * (client/src/lib/privilegedChunks.ts).
 */
import { Redirect, useRoute } from "wouter";
import Layout from "@/components/Layout";
import { oldAdminOnDevice, useInGarden } from "@/components/admin/gardenMount/useGardenDial";
import { useAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/lib/adminAccess";
import { authToken } from "@/lib/gameApi";
import { OLD_LAUNCH_PATH, ROAD_LIST_VIEW, oldPageHref } from "@shared/roadDoors";
import { CEIBA_ROAD_VIEW, ROAD_PATH, ceibaViewPath, isRoadStoneId } from "@shared/roadStones";

/** The Ceiba's address for an old road address: its stone (or the road), and what the old address asked for. */
export function ceibaFor(stone: string | undefined, search: string): string {
  const q = new URLSearchParams(search);
  const params: Record<string, string> = {};
  if (q.get("view") === ROAD_LIST_VIEW) params.show = ROAD_LIST_VIEW;
  const item = q.get("item");
  if (item) params.item = item;
  return ceibaViewPath(stone && isRoadStoneId(stone) ? stone : CEIBA_ROAD_VIEW, params);
}

export default function AdminRoad() {
  const { user, loading } = useAuth();
  const mayRead = hasAdminAccess(user);
  const token = loading ? undefined : mayRead ? authToken() : null;
  // The garden lane's one reader, answered as Admin answers it: in the garden unless the switch said off or this person chose the old admin.
  const garden = useInGarden(token ?? null, user ? String(user.id) : undefined);
  const old = garden.phase === "ready" && !garden.inGarden;
  const [, params] = useRoute(`${ROAD_PATH}/:stone`);
  // A switch this device was last told is off is read again before anybody is sent away on it.
  if (loading || (token && old && !garden.oldChosen && !garden.known)) return <Layout><div className="min-h-screen" aria-busy="true" /></Layout>;
  // Signed out: on to the stone, where the sign-in keeps its address. Signed in without Admin, or an admin on the old dashboard: the launch page.
  if (user ? !mayRead || old : oldAdminOnDevice()) return <Redirect to={oldPageHref(OLD_LAUNCH_PATH)} replace />;
  return <Redirect to={ceibaFor(params?.stone, typeof window === "undefined" ? "" : window.location.search)} replace />;
}
