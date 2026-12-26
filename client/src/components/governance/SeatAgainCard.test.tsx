// @vitest-environment jsdom
/**
 * ASKED FOR AGAIN, at first sight (SeatAgainCard.tsx): on the card itself in both languages, and on every step of the form
 * that is about the person, opened the way the notice before a place ends opens it (shared/seatAgain.ts).
 */
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setupI18n, type I18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { formatter } from "@lingui/format-po";
import { compileMessage } from "@lingui/message-utils/compileMessage";
import { seatAgainLink, seatAgainRole, type SeatAgain, type SeatAsked } from "@shared/seatAgain";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";

vi.mock("@/components/natural", () => ({ BreathingLoader: () => null }));
vi.mock("@/components/natural/useReducedMotion", () => ({ useReducedMotion: () => true, prefersReducedMotion: () => true }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: { id: "u-sol" } }), useAuth: () => ({ user: { id: "u-sol" } }) }));

import ProposalWizard from "./ProposalWizard";
import SeatAgainCard from "./SeatAgainCard";
import { rememberMember } from "./pickSources";

afterEach(cleanup);

const RUNS: SeatAgain = { name: "Sol", roleName: "Game Steward", sitsUntil: "2027-03-21", endedOn: null, from: "2027-03-21", until: "2027-06-20", gap: false };
const GAP: SeatAgain = { ...RUNS, from: "2027-04-06", gap: true };
const ENDED: SeatAgain = { ...RUNS, sitsUntil: null, endedOn: "2027-03-21", from: "2027-04-06" };
const words = (el: Element) => Array.from(el.querySelectorAll("p")).map((p) => p.textContent?.replace(/\s+/g, " ").trim());

async function spanish(): Promise<I18n> {
  const dir = path.resolve(import.meta.dirname, "../../locales");
  const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
  const es = setupI18n({ locale: "es", messages: { es: Object.fromEntries(Object.entries(catalog).filter(([, m]) => m.translation).map(([id, m]) => [id, compileMessage(m.translation as string)])) } });
  es.activate("es");
  return es;
}

describe("the card", () => {
  const drawn = (props: Parameters<typeof SeatAgainCard>[0], i18n?: I18n) => {
    const card = <SeatAgainCard {...props} />;
    const { container } = render(i18n ? <I18nProvider i18n={i18n}>{card}</I18nProvider> : card);
    return words(container);
  };

  it("says from which day to which, that they sit there now, and that nothing changes until the vote carries", () => {
    expect(drawn({ again: RUNS })).toEqual([
      "Asked for again",
      "From 21 March 2027 until 20 June 2027",
      "Sol sits in Game Steward now, until 21 March 2027. This vote is about the time after that.",
      "Nothing changes until the vote carries.",
    ]);
  });

  it("names the days in between when nobody holds the place, and the day a place ended", () => {
    expect(drawn({ again: GAP })[2]).toBe("Sol sits in Game Steward now, until 21 March 2027. From then until 6 April 2027 nobody holds this place, because a vote needs time to take effect.");
    cleanup();
    expect(drawn({ again: ENDED }).slice(1)).toEqual(["From 6 April 2027 until 20 June 2027", "Sol sat in Game Steward until 21 March 2027.", "Nothing changes until the vote carries."]);
  });

  it("once the vote has carried it no longer waits for that", () => {
    expect(drawn({ again: RUNS, running: false })).toHaveLength(3);
  });

  it("gives the reason when the village cannot be asked now, and draws nothing for anybody new", () => {
    expect(drawn({ again: { ...RUNS, until: null }, problem: "Add the next season in Admin first." })).toEqual([
      "Asked for again",
      "Sol sits in Game Steward now, until 21 March 2027.",
      "Add the next season in Admin first.",
    ]);
    cleanup();
    expect(drawn({ again: null })).toEqual([]);
  });

  it("reads the same in Spanish, days and all", async () => {
    const es = await spanish();
    expect(drawn({ again: RUNS }, es)).toEqual([
      "Se propone de nuevo",
      "Del 21 de marzo de 2027 al 20 de junio de 2027",
      "Sol ocupa ahora el rol Game Steward, hasta el 21 de marzo de 2027. Esta votación decide sobre el tiempo que sigue.",
      "Nada cambia hasta que la votación se apruebe.",
    ]);
    cleanup();
    expect(drawn({ again: GAP }, es)[2]).toBe("Sol ocupa ahora el rol Game Steward, hasta el 21 de marzo de 2027. Desde ese día hasta el 6 de abril de 2027 nadie ocupa este lugar, porque una votación necesita tiempo para entrar en vigor.");
    cleanup();
    expect(drawn({ again: ENDED }, es)[2]).toBe("Sol ocupó el rol Game Steward hasta el 21 de marzo de 2027.");
    cleanup();
    expect(drawn({ again: null, underWay: "bal-1" }, es)).toEqual(["Ya se le preguntó a la aldea sobre esto."]);
    expect(screen.getByRole("link").textContent).toBe("Ver esa votación");
  });

});

describe("the form, opened from the notice", () => {
  const calls: string[] = [];
  let answer: SeatAsked;
  let mayOpenBallot = true;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  const SEASON = {
    current: { id: "winter", endsOn: "2027-03-21" }, timezone: "America/Costa_Rica", today: "2027-02-20", seatVoteLandsAt: "2027-03-08T09:30:00.000Z",
    seasons: [{ id: "winter", startsOn: "2026-12-21", endsOn: "2027-03-21" }, { id: "spring", startsOn: "2027-03-21", endsOn: "2027-06-20" }],
  };

  // The table of the server's words loads with the first refusal, and reading it in takes a busy machine some seconds.
  beforeAll(async () => { await import("@/lib/serverWords/words"); }, 60_000);

  beforeEach(() => {
    calls.length = 0;
    mayOpenBallot = true;
    answer = { again: RUNS, underWay: null, problem: null };
    vi.useFakeTimers({ now: new Date("2027-02-20T18:00:00Z"), toFake: ["Date"] });
    window.history.replaceState(null, "", seatAgainLink("game-steward"));
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { method?: string }) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url === "/api/governance/wizard") return json({ conductable: ["role_seat"], advisory: [], mayOpenAdvisory: false, mayOpenBallot, supportThreshold: 0, draftCap: 5 });
      if (url === "/api/governance/drafts") return json(init?.method === "POST" ? { success: true, draft: { id: "pd-1" }, created: true } : { cap: 5, drafts: [] });
      if (url.startsWith("/api/governance/role-seats/asked?")) return json(answer);
      if (url === "/api/roles") return json([{ id: "game-steward", name: "Game Steward", description: "", capabilities: ["steward.veto"], holders: [] }]);
      if (url === "/api/season") return json(SEASON);
      return json({});
    }));
    rememberMember("u-sol", "Sol Amery");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    window.history.replaceState(null, "", "/propose");
  });

  const open = () => render(<ProposalWizard start={{ type: "role_seat", answers: { userId: "u-sol", roleId: "game-steward" } }} />);
  const card = async () => within((await screen.findByText("Asked for again")).closest("section")!);

  it("the address of the notice names the role, and the reader as me", () => {
    expect(seatAgainLink("game-steward")).toBe("/propose?type=role_seat&role=game-steward&member=me");
    expect(seatAgainRole(window.location.search)).toBe("game-steward");
    expect(seatAgainRole(new URL(seatAgainLink("a role&more"), "https://village.example").search)).toBe("a role&more");
    for (const other of ["", "?type=role_application&seat=s-1", "?type=role_seat&role=x", "?type=role_seat&member=me"]) expect(seatAgainRole(other), other).toBeNull();
  });

  it("the first screen shows who, the days, and that nothing changes yet", async () => {
    open();
    expect((await card()).getByText("From 21 March 2027 until 20 June 2027")).toBeTruthy();
    expect(screen.getByText("Sol Amery"), "the picked member by name").toBeTruthy();
    expect(screen.queryByText(/u-sol/)).toBeNull();
    const [said, picked] = [screen.getByText("Asked for again"), screen.getByText("Sol Amery")];
    expect(said.compareDocumentPosition(picked) & Node.DOCUMENT_POSITION_FOLLOWING, "what this is about comes before the fields").toBeTruthy();
    expect(calls).toContain("GET /api/governance/role-seats/asked?userId=u-sol&roleId=game-steward&termEndsOn=");
  });

  it("the step about the end measures from the day the place ends, and asks again when another day is picked", async () => {
    open();
    await card();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    const box = await waitFor(() => document.querySelector<HTMLInputElement>('input[type="date"]') ?? Promise.reject(new Error("no date box yet")));
    expect((await card()).getByText("From 21 March 2027 until 20 June 2027")).toBeTruthy();
    // The vote takes effect on 8 March, the place runs until the 21st, so the first day that can be picked is the 22nd.
    await waitFor(() => expect(box.getAttribute("min")).toBe("2027-03-22"));
    expect(box.getAttribute("max"), "a steward: the end of the season the new time is in").toBe("2027-06-20");
    answer = { ...answer, again: { ...RUNS, until: "2027-05-01" } };
    fireEvent.change(box, { target: { value: "2027-05-01" } });
    await waitFor(() => expect(calls).toContain("GET /api/governance/role-seats/asked?userId=u-sol&roleId=game-steward&termEndsOn=2027-05-01"));
    await waitFor(async () => expect((await card()).getByText("From 21 March 2027 until 1 May 2027")).toBeTruthy());
  });

  it("the last look before it is sent says it once more, with names and no ids", async () => {
    open();
    await card();
    for (let i = 0; i < 3; i++) fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByText("Read it back")).toBeTruthy();
    expect((await card()).getByText("Nothing changes until the vote carries.")).toBeTruthy();
    expect(screen.getByText("Sol Amery")).toBeTruthy();
    expect(screen.queryByText(/u-sol/)).toBeNull();
  });

  it("says on the first screen why the village cannot be asked now, in the words the server gave a code for", async () => {
    answer = { again: { ...RUNS, until: null }, underWay: null, problem: { error: "the server's English", code: "power.stewardVotedInAlready", values: { firstName: "Sol", endsOn: "2027-06-20" } } };
    open();
    expect(await (await card()).findByText("Sol is voted in until 20 June 2027 already. A steward role lasts one season at a time, so open this vote once that season has begun.")).toBeTruthy();
    cleanup();
    answer = { ...answer, problem: { error: "A newer server's sentence.", code: "power.notInThisBuild" } };
    open();
    expect(await (await card()).findByText("A newer server's sentence.")).toBeTruthy();
  });

  it("says that the village has been asked already, with the way there", async () => {
    answer = { ...answer, underWay: "bal-7" };
    open();
    const link = (await card()).getByRole("link", { name: "See that vote" });
    expect(link.getAttribute("href")).toBe("/governance/decisions/bal-7");
  });

  it("tells somebody who may not open a vote who does, before anything else, and does not lead them through the form", async () => {
    mayOpenBallot = false;
    open();
    const kind = await screen.findByRole("button", { name: /Seat someone in a role/ });
    expect(kind.hasAttribute("disabled")).toBe(true);
    const said = document.querySelector("[data-closed-door]")!;
    expect(words(said)).toEqual(["Seat someone in a role", "A member who holds the power to open votes puts this one to the village. Ask one of them to carry it."]);
    expect(said.compareDocumentPosition(kind) & Node.DOCUMENT_POSITION_FOLLOWING, "over the list of kinds").toBeTruthy();
    expect(screen.queryByText("Asked for again")).toBeNull();
  });
});
