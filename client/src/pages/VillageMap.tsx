/**
 * How power is held, /map/circles: the one org chart the Map and the Hall share (the lead, 2 Dec 2026), drawn as a
 * page. Everything it does lives in components/power/OrgChart.tsx; this file keeps the route's name and its import.
 */
import OrgChart from "@/components/power/OrgChart";

export default function VillageMap() {
  return <OrgChart />;
}
