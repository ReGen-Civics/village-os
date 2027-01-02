// @vitest-environment jsdom
/**
 * AN ADOPTED APPLICANT WHO IS NOT A MEMBER YET ASKS NO MEMBERS-ONLY READ (rehearsal village, finding 14; the lead,
 * 14 Dec 2026). The profile's components asked reads the server refuses to anyone it has not admitted: the companions,
 * the circle's consent asks, the tensions they raised, what waits on them and the beyond-the-role prompts. Each one
 * now asks only when `useMemberReads` says so. The same components drawn for a member still ask every one (control),
 * and with no auth context mounted they ask as they always did.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, waitFor } from "@testing-library/react";

const auth: { user: Record<string, unknown> | null } = { user: null };
let mounted = true;
vi.mock("@/contexts/AuthContext", () => ({
  useOptionalAuth: () => (mounted ? { user: auth.user, loading: false } : undefined),
  useAuth: () => ({ user: auth.user, loading: false }),
}));

import { mayAskMemberReads, useMemberReads } from "./memberReads";
import { useCompanions } from "@/components/profileDash/companionStanding";
import { useBeyondPrompts } from "@/components/beyond/useBeyondPrompts";
import { useDashData } from "@/components/profileDash/useDashData";
import ConsentAsksCard from "@/components/consent/ConsentAsksCard";
import FollowUps from "@/components/followUps/FollowUps";
import WaitingOnYou from "@/components/profile/WaitingOnYou";
import { TOKEN_KEY } from "@/lib/gameApi";

const ADOPTED = { id: "u-new", name: "Rowan Field", role: "member", membershipGranted: false, stageGranted: null };
const MEMBER = { id: "u-old", name: "Ada Stone", role: "member", membershipGranted: true, stageGranted: "member" };

/** The reads the server refuses to an account it has not admitted. */
const MEMBERS_ONLY = ["/api/me/companions", "/api/consent/mine", "/api/consent/start", "/api/role-tensions/raised", "/api/governance/waiting-on-me", "/api/governance/beyond-the-role/prompts"];

let asked: string[] = [];
beforeEach(() => {
  asked = [];
  mounted = true;
  localStorage.setItem(TOKEN_KEY, "t-test");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      asked.push(String(url).split("?")[0]);
      return { ok: true, status: 200, json: async () => ({ asks: [], seats: [], companions: [], prompts: {}, toConsent: [], circle: null, askedCount: 0 }) } as Response;
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

/** Draws every component the profile mounts that asks a members-only read, and waits for their first asks. */
async function drawTheProfileReaders(): Promise<string[]> {
  renderHook(() => useCompanions(true));
  renderHook(() => useBeyondPrompts());
  renderHook(() => useDashData(String(auth.user?.id ?? "u")));
  render(<ConsentAsksCard />);
  render(<FollowUps sessionsOn={false} />);
  render(<WaitingOnYou />);
  // Every reader asks on mount: wait until the reads that go to anybody have gone, then read what went.
  await waitFor(() => expect(asked).toContain("/api/asks"));
  await new Promise((r) => setTimeout(r, 50));
  return MEMBERS_ONLY.filter((u) => asked.includes(u));
}

describe("the members-only reads on the profile", () => {
  it("the rule: an account not admitted yet is not asked for; a member, an admin, a founder and nobody signed in are", () => {
    expect(mayAskMemberReads(ADOPTED)).toBe(false);
    expect(mayAskMemberReads({ ...ADOPTED, stageGranted: "guest" })).toBe(false);
    expect(mayAskMemberReads(MEMBER)).toBe(true);
    expect(mayAskMemberReads({ ...ADOPTED, stageGranted: "member" })).toBe(true);
    expect(mayAskMemberReads({ ...ADOPTED, role: "admin" })).toBe(true);
    expect(mayAskMemberReads({ ...ADOPTED, role: "founder" })).toBe(true);
    expect(mayAskMemberReads(null)).toBe(true);
  });

  it("REHEARSAL FINDING 14: an adopted applicant who is not a member yet asks none of them", async () => {
    auth.user = ADOPTED;
    expect(renderHook(() => useMemberReads()).result.current).toBe(false);
    expect(await drawTheProfileReaders()).toEqual([]);
  });

  it("CONTROL: a member asks every one of them, as before", async () => {
    auth.user = MEMBER;
    expect(await drawTheProfileReaders()).toEqual(MEMBERS_ONLY);
  });

  it("CONTROL: with no auth context mounted (a shared card, a test) the components ask as they always did", async () => {
    auth.user = ADOPTED;
    mounted = false;
    expect(renderHook(() => useMemberReads()).result.current).toBe(true);
  });
});
