/**
 * Where somebody is on a role proposal: the way in they took, the step, and the
 * role a card linked here with. In the address, so a reload or a kept link opens
 * the same screen, and in this browser, so a draft opens where it was left.
 *
 * The screens of the front door are in FrontDoor.tsx. Only the proposal's own
 * page draws them, while four pages read these addresses.
 */
import { STEPS, type StepKey } from "./proposalWords";

/** `quick` starts with the three questions, `full` with the steps, and `keep` holds on to the roles as they are. */
export const PROPOSAL_PATHS = ["quick", "full", "keep"] as const;
export type ProposalPath = (typeof PROPOSAL_PATHS)[number];
export type FrontScreen = "welcome" | "yours" | "steps";

const isPath = (v: unknown): v is ProposalPath => (PROPOSAL_PATHS as readonly unknown[]).includes(v);

/** A link with no step opens the front door. A link that names a step stays on the steps. */
export function pathFromUrl(): ProposalPath {
  if (typeof window === "undefined") return "full";
  const q = new URLSearchParams(window.location.search);
  const path = q.get("path");
  if (isPath(path)) return path;
  return q.get("step") ? "full" : "quick";
}

/** The address says where the member is, so a reload or a kept link opens the same screen. */
export function rememberPlace(place: { path?: ProposalPath; step?: StepKey }): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (place.path) url.searchParams.set("path", place.path);
  if (place.step) url.searchParams.set("step", place.step);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
}

/** A role card opens the quick path with that role ready to add. */
export function proposeRoleHref(roleId: string): string {
  const q = new URLSearchParams({ role: roleId, path: "quick" });
  return `/role-proposals/new?${q.toString()}`;
}

/** The role a card linked here, once. */
export function roleFromUrl(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("role")?.trim() ?? "";
}

export interface SavedPlace {
  path: ProposalPath;
  step: StepKey;
  front: FrontScreen;
}

const placeKey = (id: string) => `rp-place:${id}`;

/** The link names a path or a step, so it wins over what this browser last had open. */
export function urlNamesPlace(): boolean {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search);
  return q.has("path") || q.has("step");
}

/** Where this browser last left this draft. Null when nothing was stored, or it cannot be read. */
export function readPlace(id: string): SavedPlace | null {
  if (typeof window === "undefined" || !id) return null;
  try {
    const raw = window.sessionStorage.getItem(placeKey(id));
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SavedPlace>;
    if (!isPath(p.path)) return null;
    if (p.front !== "welcome" && p.front !== "yours" && p.front !== "steps") return null;
    if (!(STEPS as readonly string[]).includes(p.step ?? "")) return null;
    return { path: p.path, step: p.step as StepKey, front: p.front };
  } catch {
    return null;
  }
}

export function writePlace(id: string, place: SavedPlace): void {
  if (typeof window === "undefined" || !id) return;
  try {
    window.sessionStorage.setItem(placeKey(id), JSON.stringify(place));
  } catch {
    // A private window can refuse storage. The draft itself is already on the server.
  }
}

/** Keep a role from the page that started the draft, onto the draft's own address. */
export function keepRoleOn(href: string): string {
  if (typeof window === "undefined") return href;
  const role = roleFromUrl();
  if (!role) return href;
  const url = new URL(href, window.location.origin);
  if (!url.searchParams.get("role")) url.searchParams.set("role", role);
  if (!url.searchParams.get("path")) url.searchParams.set("path", "quick");
  return `${url.pathname}${url.search}`;
}

/** The member door's agent side for one role (0374): a member proposes an agent they keep. */
export function agentProposalHref(roleId: string): string {
  const q = new URLSearchParams({ agent: "1", role: roleId });
  return `/role-proposals/new?${q.toString()}`;
}
