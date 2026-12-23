/**
 * OUR REVIEW'S WORDS AND PATH (Phase A, lane A2): pure, no database.
 *   - one path: the page after confirming, the status page and the team's track name the same six stages, in one order
 *   - the reviewed status path: review, invitation, conversations, decision, first cycle
 *   - the status page's words for it, in English and Spanish
 *   - the invitation lists the role's conversations as given; the not-invited letter is never personal
 */
import { describe, expect, it } from "vitest";
import { TRACK, TRACK_WORDS } from "./applicantOnboarding";
import { APPLICANT_LANGUAGES, applicantSteps, statusView, wordsIn } from "./applicantWords";
import { reviewedStatusFor, reviewStageOf, statusFor } from "./applicationReview";
import { declinedLetter, invitedLetter, letterHref, notInvitedLetter } from "./openProposalDecide";

const T0 = new Date("2026-11-11T12:00:00Z");
const ivs = (states: Array<"waiting" | "open" | "scored">) =>
  states.map((state, i) => ({ position: i + 1, state, roleName: ["Ops Role", "Hiring Role", "Vision Role"][i], minutes: [60, 30, 30][i], final: i === 2, dueAt: null }));
const base = { firstReplyAt: null, confirmedAt: T0, consentOpen: false, consentClosesAt: null, timeZone: "UTC" };

describe("one path, with one set of names", () => {
  it("the page after confirming, the status page one press on, and the team's track name the same six, in one order", () => {
    for (const lang of APPLICANT_LANGUAGES) {
      const confirmed = applicantSteps(lang, 1);
      expect(confirmed.map((s) => s.key)).toEqual([...TRACK]);
      const stages = TRACK.map((key, i) => ({ key, state: i === 0 ? ("done" as const) : i === 1 ? ("now" as const) : ("later" as const) }));
      const status = statusView(lang, { step: "review", actsNext: "x", path: [], booking: null, mode: "block", outcome: null, sixStages: { stages, now: "review", refine: { open: false, frozen: false, why: "", aim: "", versions: 0 } } });
      expect(confirmed.map((s) => s.name)).toEqual(status.path.map((p) => p.label));
      // Each says what happens there, in one line of its own.
      expect(new Set(confirmed.map((s) => s.when).filter(Boolean)).size).toBe(TRACK.length);
    }
    expect(applicantSteps("en", 1).map((s) => s.name)).toEqual(TRACK.map((key) => TRACK_WORDS[key]));
  });

  it("our review says when, by the village's own window, and once the founding team is in place where it waits on that", () => {
    const when = (lang: "en" | "es", moons: number | null) => applicantSteps(lang, moons)[1].when;
    expect(when("en", 1)).toBe("Within one moon cycle we invite you to a first conversation, or write to thank you.");
    expect(when("en", 2)).toMatch(/^Within 2 moon cycles we invite/);
    expect(when("en", null)).toMatch(/^Once our founding team is in place, we invite/);
    expect(when("es", 1)).toMatch(/^Dentro de un ciclo lunar le invitamos/);
    expect(when("es", 2)).toMatch(/^Dentro de 2 ciclos lunares le invitamos/);
    expect(when("es", null)).toMatch(/^Cuando nuestro equipo fundador esté completo, le invitamos/);
    // The list is drawn once the address is confirmed, so "Received" says the proposal is here, never that it will be.
    expect(applicantSteps("en", 1)[0].when).toBe("Your proposal has reached us.");
    expect(applicantSteps("es", 1)[0].when).toBe("Su propuesta ya nos llegó.");
  });
});

describe("the reviewed status path", () => {
  it("before the invitation: our review is now, the conversations wait, and the first cycle is last", () => {
    const s = statusFor({ ...base, decided: null, reviewFirst: true, interviews: ivs(["waiting", "waiting", "waiting"]) });
    expect(s.step).toBe("review");
    expect(s.path.map((p) => `${p.label}:${p.state}`)).toEqual([
      "Received:done", "Our review:now", "Invitation:later",
      "Conversation with Ops Role (60 minutes):later", "Conversation with Hiring Role (30 minutes):later", "Conversation with Vision Role (30 minutes):later",
      "Decision:later", "First cycle:later",
    ]);
    // CONTROL: the older path has no review step.
    expect(statusFor({ ...base, decided: null, interviews: ivs(["open", "waiting", "waiting"]) }).path.map((p) => p.label)).not.toContain("Our review");
  });

  it("after the conversations the decision is now; adopted, the first cycle is where they stand", () => {
    const at = statusFor({ ...base, decided: null, reviewFirst: true, invitedAt: T0, interviews: ivs(["scored", "scored", "scored"]) });
    expect(at.step).toBe("consent");
    expect(at.path.find((p) => p.label === "Decision")?.state).toBe("now");
    const yes = reviewedStatusFor({ ...base, decided: "adopted", reviewFirst: true, invitedAt: T0, interviews: ivs(["scored", "scored", "scored"]) });
    expect(yes.path[yes.path.length - 1]).toEqual({ label: "First cycle", state: "now" });
    const view = statusView("en", { step: yes.step, actsNext: yes.actsNext, path: yes.path, booking: null, mode: "block", outcome: "adopted", reviewFirst: true });
    expect(view.path[view.path.length - 1]).toEqual({ label: "First cycle", state: "now" });
  });

  it("not invited: only Received and Our review, and the page says so in the applicant's language", () => {
    const s = statusFor({ ...base, decided: "declined", reviewFirst: true, notInvited: true, interviews: ivs(["waiting", "waiting", "waiting"]) });
    expect(s.path.map((p) => p.label)).toEqual(["Received", "Our review"]);
    const es = statusView("es", { step: s.step, actsNext: s.actsNext, path: s.path, booking: null, mode: "block", outcome: "declined", reviewFirst: true, notInvited: true });
    expect(es.notInvited).toBe(true);
    expect(es.heading).toBe("Dónde está su propuesta");
    expect(es.path.map((p) => p.label)).toEqual(["Recibida", "Nuestra revisión"]);
    expect(es.move).toBe("No hace falta nada más de su parte. Ya le escribimos.");
  });

  it("reads the stage from ONE review step's answer", () => {
    const confirmed = { kind: "confirmed", detail: { reviewFirst: true } };
    expect(reviewStageOf([confirmed])).toBe("review");
    expect(reviewStageOf([confirmed, { kind: "review", detail: { answer: "invited" } }])).toBe("invited");
    expect(reviewStageOf([confirmed, { kind: "review", detail: { answer: "not_invited" } }])).toBe("not_invited");
    expect(reviewStageOf([{ kind: "confirmed", detail: {} }])).toBeNull();
  });
});

describe("the letters", () => {
  it("the invitation lists the conversations exactly as the role gives them, with the total", () => {
    const l = invitedLetter({ firstName: "Rowan", village: "V", roleNames: ["Lead Role"], conversations: [{ role: "A", minutes: 60 }, { role: "B", minutes: 30 }], statusLink: "https://v.test/s", lang: "en" });
    expect(l.text).toContain("- A conversation with A\n- A conversation with B\nAbout 90 minutes in all, or longer if needed.");
    expect(l.text).toContain("https://v.test/s");
    const es = invitedLetter({ firstName: null, village: "V", roleNames: ["Rol"], conversations: [{ role: "A", minutes: 60 }], statusLink: null, lang: "es" });
    expect(es.subject).toBe("Una invitación a conversar con V");
    expect(es.text).toContain("- Una conversación con A");
  });

  // The lead's words, 11 Dec 2026 ("Otherwise good to go"), which replace ruling 12's "we can't say yes this time".
  // Control: move noteLines after `matched` in notInvitedLetter, or drop a line, and the order below fails.
  it("the not-invited letter: thanks, the decider's note, why, three ways to stay connected, thanks again", () => {
    const connect = { gathering: "our weekly Wednesday potluck", eventsUrl: "https://events.example.test/", venturesUrl: "https://v.test/roles#open-ventures" };
    const l = notInvitedLetter({ firstName: "Rowan", village: "V", roleNames: ["Lead Role"], site: "https://v.test/", lang: "en", note: "Your garden plan moved us.", nextSeason: { name: null, startsOn: "2027-03-21" }, connect });
    expect(l.subject).toBe("Thank you for your proposal to V");
    const lines = l.text.split("\n").filter(Boolean);
    expect(lines).toEqual([
      "Hi Rowan,",
      "Thank you for proposing to hold Lead Role at V, and for the time and heart you put into it. We read every word.",
      "A note from us:",
      "Your garden plan moved us.",
      "We're not inviting you to the conversations for this role this time. This isn't a no to you: we had more strong proposals than places, and we chose the people most closely matched to what this role needs right now.",
      "We'd truly love to stay connected:",
      "- Come and meet us. Join our weekly Wednesday potluck or one of our events, and get to know the people building V: https://events.example.test/",
      `- Keep an eye on new roles. Roles open every season; the next begins ${wordsIn("en").day("2027-03-21")}, and you're very welcome to propose again: https://v.test/roles`,
      "- Explore our ventures. If you'd like to bring your own gifts to V in your own way, a venture may be an even better fit: https://v.test/roles#open-ventures",
      "Thank you again for wanting to build this with us. We hope to see you on the land soon.",
    ]);
  });

  it("with no gathering it says one of our events; with no events page, no link; no note, no note lines; Spanish in usted", () => {
    const plain = notInvitedLetter({ firstName: null, village: "V", roleNames: [], site: "https://v.test", lang: "en", connect: { gathering: null, eventsUrl: null, venturesUrl: null } });
    expect(plain.text).toContain("- Come and meet us. Come to one of our events, and get to know the people building V.");
    expect(plain.text).toContain("- Keep an eye on new roles. Roles open every season; you're very welcome to propose again: https://v.test/roles");
    expect(plain.text).not.toContain("ventures");
    expect(plain.text).not.toContain("A note from us");
    const es = notInvitedLetter({ firstName: "Ana", village: "V", roleNames: ["Rol"], site: "https://v.test", lang: "es", note: "Gracias.", connect: { gathering: "nuestro almuerzo de los miércoles", eventsUrl: "https://v.test/events", venturesUrl: "https://v.test/roles#open-ventures" } });
    expect(es.subject).toBe("Gracias por su propuesta a V");
    expect(es.text).toContain("Acompáñenos en nuestro almuerzo de los miércoles o en uno de nuestros eventos");
    expect(es.text.indexOf("Gracias.")).toBeLessThan(es.text.indexOf("Esta vez no le invitamos"));
    expect(es.text).not.toMatch(/\b(tú|tu propuesta|puedes)\b/);
  });

  it("the declined letter matches it: thanks, note, a reason that is never personal, the same three ways", () => {
    const connect = { gathering: null, eventsUrl: "https://v.test/events", venturesUrl: "https://v.test/roles#open-ventures" };
    const d = declinedLetter({ firstName: "Rowan", village: "V", roleNames: ["Lead Role"], site: "https://v.test", lang: "en", note: "Thank you for the talks.", connect });
    expect(d.subject).toBe("Thank you for your proposal to V");
    const t = d.text;
    const at = (s: string) => t.indexOf(s);
    expect(at("Thank you for proposing to hold Lead Role at V")).toBeGreaterThan(0);
    expect(at("Thank you for the talks.")).toBeGreaterThan(at("Thank you for proposing"));
    expect(at("We're not offering you this role this time.")).toBeGreaterThan(at("Thank you for the talks."));
    expect(at("We'd truly love to stay connected:")).toBeGreaterThan(at("We're not offering"));
    expect(t).toContain("- Explore our ventures.");
    expect(t.trim().endsWith("We hope to see you on the land soon.")).toBe(true);
  });

  it("a link is made the site's own unless it is https", () => {
    expect(letterHref("https://v.test/", "/a")).toBe("https://v.test/a");
    expect(letterHref("https://v.test", "https://x.test/p")).toBe("https://x.test/p");
  });
});
