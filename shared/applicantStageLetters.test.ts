/**
 * THE NEXT-STEP LETTERS' WORDS (the lead, 27 Nov 2026), the role-only booking, the short role labels, the start day and
 * the letters already on main in the same shape. Pure.
 */
import { describe, expect, it } from "vitest";
import { stageLetter, stageLetterKey, type StageLetterInput } from "./applicantStageLetters";
import { parseRoleShortLabels, roleShortLabel } from "./roleShortLabel";
import { bookingLinksText, roleBookingFor } from "./interviewBooking";
import { adoptedAccountLetter, adoptedInviteLetter, applicantUpdate, closedLetter, invitedLetter, startNowEnds } from "./openProposalDecide";
import { sayOnProfile } from "./applicantWords";
import { START_RULE_WORDS, allHandsOnOrAfter, startDayOf, startOf, weekdayIndex, weekdayName, weekdayOfIso, zoneLabel } from "./startDay";

const base: StageLetterInput = {
  kind: "references",
  firstName: "Rowan",
  roleNames: ["Lead Steward"],
  booking: null,
  followupRole: "Ops",
  finalCallRole: "Visionary",
  anchorCircle: "Anchor Circle",
  referencesOpen: true,
  refineOpen: true,
  statusLink: "https://village.example.test/application-status/op-1?token=t",
  lang: "en",
};

describe("the next-step letters", () => {
  it("one key per application and stage", () => {
    expect(stageLetterKey("op-1", "references")).toBe("open-proposal:op-1:stage:references");
    expect(stageLetterKey("op-1", "final_interview")).not.toBe(stageLetterKey("op-1", "references"));
  });

  it("References and proposal: a bulleted list of steps, the page's link, who acts by role", () => {
    const refs = stageLetter({ ...base, booking: { role: "Community", links: ["https://cal.example.test/c"] } });
    expect(refs.subject).toBe("Next up: your references and your proposal");
    expect(refs.text).toContain("Next step:\nEverything for this step is on your page, one button each: https://village.example.test/application-status/op-1?token=t");
    expect(refs.text).toContain("- Add your references. For each one we need their email, plus a WhatsApp number, a US phone number or a Signal number. Please let them know we'll be in touch.");
    expect(refs.text).toContain("- Keep refining your proposal. You can update it until it goes to the Anchor Circle for review.");
    expect(refs.text).toContain("- Book your conversation with Community: https://cal.example.test/c");
    expect(refs.text).toContain("Who acts next:\nYou, then Ops, who reaches out to your references.");
  });

  it("references already in are never asked again: we say we're about to reach out, and offer an edit while we can", () => {
    const inNow = stageLetter({ ...base, referencesIn: true, referencesEditable: true });
    expect(inNow.text).not.toContain("Add your references");
    expect(inNow.text).toContain("- Your references are in. Ops is about to reach out to them.");
    expect(inNow.text).toContain("- Want to change one? You can edit them on your page until we reach out.");
    // CONTROL: once somebody has reached out, no edit is offered.
    expect(stageLetter({ ...base, referencesIn: true, referencesEditable: false }).text).not.toContain("edit them");
  });

  it("the final conversation: connecting with the source, no presenting, refining continues until the circle", () => {
    const fin = stageLetter({ ...base, kind: "final_interview", booking: { role: "Visionary", links: ["https://cal.example.test/v"] } });
    expect(fin.subject).toBe("Next up: your final conversation with Visionary");
    expect(fin.text).toContain("It's a chance to connect with the source of this village.");
    expect(fin.text).toContain("You won't be presenting it.");
    expect(fin.text).toContain("until it goes to the Anchor Circle for review");
    expect(fin.text).not.toMatch(/fixed/i);
    expect(fin.text).toContain("Next step:\nBook your final conversation with Visionary: https://cal.example.test/v");
  });

  it("Agreement: the anchor circle by its own name accepts or counters, and nothing to book", () => {
    const agr = stageLetter({ ...base, kind: "agreement" });
    expect(agr.subject).toBe("Your proposal is with the Anchor Circle");
    expect(agr.text).toContain("Who acts next:\nThe Anchor Circle.");
    expect(agr.text).toContain("What you'll hear from us:\nAn email either way: a counter-offer to answer on your page, or the news that your proposal is accepted, with your start date.");
    expect(stageLetter({ ...base, kind: "agreement", anchorCircle: null }).text).toContain("Who acts next:\nThe circle.");
  });

  it("Agreement in the lead's words (30 Nov 2026): the village's name from the brand, the days from the dial", () => {
    const agr = stageLetter({ ...base, kind: "agreement", villageName: "Riverbend", agreementDays: 10 });
    expect(agr.text).toContain(
      "Your proposal is with the Anchor Circle.\n\nThe Anchor Circle is the small group that holds Riverbend's foundations. Each person in it reads your proposal and says whether they consent, within two business days. Your proposal is fixed from here, so everyone reads the version you sent. The whole step usually takes up to 10 days, including any counter-offer.",
    );
    expect(agr.text).toContain("Next step:\nThe Anchor Circle accepts your proposal as it is, or sends you a counter-offer.");
    // No name and no dial: "the village's", and the lead's 7.
    const plain = stageLetter({ ...base, kind: "agreement" }).text;
    expect(plain).toContain("holds the village's foundations");
    expect(plain).toContain("usually takes up to 7 days");
    const es = stageLetter({ ...base, kind: "agreement", lang: "es", villageName: "Riverbend", agreementDays: 1 }).text;
    expect(es).toContain("los cimientos de Riverbend");
    expect(es).toContain("hasta 1 día,");
  });

  it("carries only the booking it is handed: no booking, no link", () => {
    const none = stageLetter({ ...base, booking: null });
    expect(none.text).not.toMatch(/cal\.example\.test/);
    expect(none.text).toContain("- Your next conversation opens on your page when it's ready.");
  });

  it("a conversation nobody can book: we write with times, and nothing in the letter says the applicant books it (23 Dec 2026)", () => {
    // The interviewer reads the same: shared/applicantOnboarding.ts `talkNext`, "writes".
    for (const lang of ["en", "es"] as const) {
      const refs = stageLetter({ ...base, lang, booking: { role: "Community", links: [] } }).text;
      expect(refs).toContain(lang === "en" ? "- We'll write to you with times for your conversation with Community." : "- Le escribiremos con horarios para su conversación con Community.");
      expect(refs).not.toMatch(/opens on your page when|se abre en su página cuando/);
      const fin = stageLetter({ ...base, lang, kind: "final_interview", booking: { role: "Visionary", links: [] } }).text;
      expect(fin).toContain(lang === "en" ? "Who acts next:\nVisionary. They write to you with times, and then you meet." : "Quién actúa ahora:\nVisionary. Le escribe con horarios, y luego se reúnen.");
      expect(fin).not.toMatch(/You book|Usted reserva/);
      // CONTROL: with a link, the applicant books, in both.
      const open = { role: "Visionary", links: ["https://cal.example.test/v"] };
      expect(stageLetter({ ...base, lang, booking: open }).text).toContain("https://cal.example.test/v");
      expect(stageLetter({ ...base, lang, kind: "final_interview", booking: open }).text).not.toMatch(/They write to you with times|Le escribe con horarios/);
    }
  });

  it("a role with no conversations: the Agreement letter opens with our thanks and carries the note, and claims no conversation", () => {
    for (const lang of ["en", "es"] as const) {
      const one = stageLetter({ ...base, lang, kind: "agreement", reviewed: true, note: "Loved your garden plan." }).text;
      expect(one).toContain(lang === "en" ? "Thank you for proposing to hold Lead Steward. We read your proposal with care, and it is now with the Anchor Circle." : "Gracias por proponerse para ocupar Lead Steward. Leímos su propuesta con cuidado, y ahora está con el Anchor Circle.");
      expect(one).toContain("Loved your garden plan.");
      expect(one).not.toMatch(/written up|conversation|escritas|conversaci/i);
      // CONTROL: sent by the applicant after their conversations, it opens as it always has.
      expect(stageLetter({ ...base, lang, kind: "agreement" }).text).not.toMatch(/Thank you for proposing|Gracias por proponerse/);
    }
  });

  it("speaks the applicant's language", () => {
    const es = stageLetter({ ...base, lang: "es", kind: "final_interview", booking: { role: "Visionary", links: ["https://cal.example.test/v"] } });
    expect(es.subject).toBe("Lo que sigue: su conversación final con Visionary");
    expect(es.text.startsWith("Hola Rowan,")).toBe(true);
    expect(es.text).toContain("No tiene que presentarla.");
  });

  it("the refined letter goes with no booking link, only the page", () => {
    const r = stageLetter({ ...base, kind: "refined", booking: { role: "Community", links: ["https://cal.example.test/c"] } });
    expect(r.subject).toBe("Got it: your updated proposal");
    expect(r.text).not.toContain("cal.example.test");
  });
});

describe("the booking button, by role only", () => {
  it("short labels from the village's list, the full name otherwise", () => {
    const raw = "ops-role = Ops\ncommunity-role=Community; final-role = Visionary\n= nothing\nno-equals";
    expect(Array.from(parseRoleShortLabels(raw).entries())).toEqual([["ops-role", "Ops"], ["community-role", "Community"], ["final-role", "Visionary"]]);
    expect(roleShortLabel("ops-role", "Operations Role", raw)).toBe("Ops");
    expect(roleShortLabel("other", "Operations Role", raw)).toBe("Operations Role");
  });

  it("the role's own link first, and no person named", () => {
    const holders = [{ firstName: "Ana", bookingUrl: "https://cal.example.test/ana" }];
    expect(roleBookingFor("Ops", holders, "https://cal.example.test/ops")).toEqual({ label: "Ops", links: [{ who: null, url: "https://cal.example.test/ops" }] });
    // CONTROL: no role link, the holders' links, still unnamed.
    expect(roleBookingFor("Ops", [...holders, { firstName: "Ben", bookingUrl: "https://cal.example.test/ben" }], null).links.map((l) => l.who)).toEqual([null, null]);
    expect(bookingLinksText([{ who: null, url: "https://a.test" }, { who: null, url: "https://b.test" }])).toBe("\n1: https://a.test\n2: https://b.test");
  });
});

describe("the letters already on main, in the same shape (the lead, 27 Nov 2026)", () => {
  it("the invitation: all three calls as a list, the total, only the first one's link, who acts by role", () => {
    const l = invitedLetter({ firstName: "Rowan", village: "V", roleNames: ["Lead Role"], statusLink: null, lang: "en", conversations: [
      { role: "Operations Role", label: "Ops", minutes: 30, bookingLinks: [{ who: null, url: "https://cal.example.test/ops" }] },
      { role: "Community Role", label: "Community", minutes: 30, bookingLinks: [{ who: null, url: "https://cal.example.test/community" }] },
      { role: "Visionary Role", label: "Visionary", minutes: 30, final: true },
    ] });
    expect(l.text).toContain("Your conversations, in order:\n- A conversation with Ops\n- A conversation with Community\n- A final conversation with Visionary\nAbout 90 minutes in all, or longer if needed.");
    expect(l.text).not.toMatch(/30 minutes/);
    expect(l.text).toContain("Next step:\n- Book your first conversation, with Ops: https://cal.example.test/ops");
    expect(l.text).toContain("Who acts next:\nYou book the time. Then Ops meets with you.");
    expect(l.text).not.toContain("cal.example.test/community");
    expect(l.text).not.toContain("decides by consent");
    // Somebody who asked only to talk, about a role that names no conversations: who writes to them, and no circle yet.
    const talk = invitedLetter({ firstName: "Rowan", village: "V", roleNames: ["Lead Role"], statusLink: null, lang: "en", conversations: [], writer: "People and Operations" });
    expect(talk.text).toContain("We'll write to you with times for your first conversation, with People and Operations.");
    expect(talk.text).toContain("People and Operations. They write to you with times, and then you meet.");
    expect(talk.text).not.toMatch(/circle/i);
    expect(invitedLetter({ firstName: "Rowan", village: "V", roleNames: ["Lead Role"], statusLink: null, lang: "en", conversations: [] }).text).toContain("We'll write to you with times.");
    // With no link to book the first one, the letter never says "You book the time" (the rehearsal village, 10 Dec 2026).
    const noLink = invitedLetter({ firstName: "Rowan", village: "V", roleNames: ["Lead Role"], statusLink: null, lang: "en", conversations: [{ role: "Operations Role", label: "Ops", minutes: 30 }] });
    expect(noLink.text).toContain("We'll write to you with times for your first conversation, with Ops.");
    expect(noLink.text).toContain("Who acts next:\nOps. They write to you with times, and then you meet.");
    expect(noLink.text).not.toContain("You book the time");
  });

  it("the adoption letters: the start day, the all-hands with its link, who may start them sooner, who acts next", () => {
    const base2 = { firstName: "Rowan", village: "V", roleNames: ["Lead Role"], season: "Season of Roots", startsOn: "1 January 2027", lang: "en" as const, startDay: "Monday 4 January 2027", soonerRole: "Ops", allHands: { when: "Monday at 12:00 Costa Rica time", link: "https://meet.example.test/all-hands" }, flow: true, anchorCircle: "Anchor Circle" };
    for (const l of [adoptedInviteLetter({ ...base2, link: "https://v.example.test/join", days: 14 } as any), adoptedAccountLetter({ ...base2, signIn: "https://v.example.test/profile" } as any)]) {
      expect(l.text).toContain("You start on Monday 4 January 2027.");
      expect(l.text).toContain("If Ops asks you to start sooner, they'll write to you.");
      expect(l.text).toContain("That day, join us for our all-hands meeting, Monday at 12:00 Costa Rica time.\nThe video call: https://meet.example.test/all-hands");
      expect(l.text).toContain("Who acts next:\nYou. Make your profile, and it shows what to align with before you start.");
    }
    // A role still waiting on a seat promises no day.
    expect(adoptedAccountLetter({ ...base2, waitsForSeat: true, signIn: "https://v.example.test/profile" } as any).text).not.toContain("You start on");
    // In the flow the start line is the one statement of when: the headline names no "this moon" or "next season",
    // and "when the season begins" is said only when that is the start day.
    const plain = adoptedAccountLetter({ ...base2, signIn: "https://v.example.test/profile" } as any);
    expect(plain.subject).toBe("The Anchor Circle accepted your proposal");
    expect(plain.text).toContain("The Anchor Circle accepted your proposal to hold Lead Role.");
    expect(plain.text).not.toContain("Your roles start when Season of Roots begins");
    expect(plain.text).toContain("Sign in with this address to see your roles.\nhttps://v.example.test/profile");
    expect(adoptedAccountLetter({ ...base2, seasonSameDay: true, signIn: "https://v.example.test/profile" } as any).text).toContain("Your roles start when Season of Roots begins, on 1 January 2027.");
  });

  it("START NOW (e2e round 3, B2): the roles start today, no 'start sooner' is said, and the all-hands is the next one by its own date", () => {
    const base3 = { firstName: "Rowan", village: "V", roleNames: ["Lead Role"], season: null, startsOn: "28 November 2026", moon: { from: "28 November 2026", to: "9 December 2026" }, flow: true, startToday: true, startDay: "Saturday 28 November 2026", soonerRole: null, allHands: { when: "Monday 30 November 2026 at 12:00 Costa Rica time", link: "https://meet.example.test/all-hands" } };
    for (const lang of ["en", "es"] as const) {
      for (const l of [adoptedInviteLetter({ ...base3, lang, link: "https://v.example.test/join", days: 14 } as any), adoptedAccountLetter({ ...base3, lang, signIn: "https://v.example.test/profile" } as any)]) {
        expect(l.text).toContain(lang === "en" ? "Your roles start today, Saturday 28 November 2026." : "Sus roles empiezan hoy, Saturday 28 November 2026.");
        expect(l.text).toContain(lang === "en" ? "Join us for our next all-hands meeting, Monday 30 November 2026 at 12:00 Costa Rica time.\nThe video call: https://meet.example.test/all-hands" : "Acompáñenos en nuestra próxima reunión general, Monday 30 November 2026 at 12:00 Costa Rica time.");
        expect(l.text).not.toMatch(/start sooner|empezar antes/);
        expect(l.text).not.toMatch(/You start on|Usted empieza el|That day|Ese día/);
      }
    }
  });

  it("START NOW'S LAST DAY (the review of 28 Nov 2026): the days, from the plan's civil dates", () => {
    // A season role started now runs to the end of the season it was proposed for.
    expect(startNowEnds({ startNow: true, moonEndsOn: null, seasonEndsOn: "2027-03-20", meetingIso: "2026-11-30" })).toEqual({ seasonRunsTo: "2027-03-20", moonEndsFirst: null });
    // A moon role whose term ends before the meeting, or on its day (a term ends at that day's first moment).
    expect(startNowEnds({ startNow: true, moonEndsOn: "2026-11-29", seasonEndsOn: null, meetingIso: "2026-11-30" })).toEqual({ seasonRunsTo: null, moonEndsFirst: "2026-11-29" });
    expect(startNowEnds({ startNow: true, moonEndsOn: "2026-11-30", seasonEndsOn: null, meetingIso: "2026-11-30" })).toEqual({ seasonRunsTo: null, moonEndsFirst: "2026-11-30" });
    // CONTROLS: a moon that runs past the meeting, a letter with no meeting, and no start now say nothing more.
    expect(startNowEnds({ startNow: true, moonEndsOn: "2026-12-09", seasonEndsOn: null, meetingIso: "2026-11-30" })).toEqual({ seasonRunsTo: null, moonEndsFirst: null });
    expect(startNowEnds({ startNow: true, moonEndsOn: "2026-11-29", seasonEndsOn: null, meetingIso: null })).toEqual({ seasonRunsTo: null, moonEndsFirst: null });
    expect(startNowEnds({ startNow: false, moonEndsOn: "2026-11-29", seasonEndsOn: "2027-03-20", meetingIso: "2026-11-30" })).toEqual({ seasonRunsTo: null, moonEndsFirst: null });
  });

  it("START NOW'S LAST DAY in the letter: a season role's end beside today; a moon role that ends by the meeting says its end and the carry on", () => {
    const moon = { firstName: "Rowan", village: "V", roleNames: ["Lead Role"], season: null, startsOn: "28 November 2026", moon: { from: "28 November 2026", to: "29 November 2026" }, flow: true, startToday: true, startDay: "Saturday 28 November 2026", soonerRole: null, allHands: { when: "Monday 30 November 2026 at 12:00 Costa Rica time", link: null }, moonEndsFirst: "Sunday 29 November 2026" };
    const season = { ...moon, season: "Season of Roots", moon: null, moonEndsFirst: null, seasonRunsTo: "Saturday 20 March 2027" };
    for (const lang of ["en", "es"] as const) {
      const letters = (i: object) => [adoptedInviteLetter({ ...i, lang, link: "https://v.example.test/join", days: 14 } as any), adoptedAccountLetter({ ...i, lang, signIn: "https://v.example.test/profile" } as any)];
      for (const l of letters(moon)) {
        expect(l.text).toContain(
          lang === "en"
            ? "Join us for our next all-hands meeting, Monday 30 November 2026 at 12:00 Costa Rica time.\n\nYour roles this moon run until Sunday 29 November 2026, before that meeting. In their last week you can ask to carry on into the next moon."
            : "Acompáñenos en nuestra próxima reunión general, Monday 30 November 2026 at 12:00 Costa Rica time.\n\nSus roles de esta luna duran hasta el Sunday 29 November 2026, antes de esa reunión. En su última semana puede pedir continuar en la próxima luna.",
        );
        expect(l.text).not.toMatch(/renews|se renueva/);
      }
      for (const l of letters(season)) expect(l.text).toContain(lang === "en" ? "Your roles start today, Saturday 28 November 2026.\nYour roles run until Saturday 20 March 2027." : "Sus roles empiezan hoy, Saturday 28 November 2026.\nSus roles duran hasta el Saturday 20 March 2027.");
      // CONTROLS: no meeting named, nothing said of it; no start now, neither day.
      for (const l of letters({ ...moon, allHands: null })) expect(l.text).not.toMatch(/before that meeting|antes de esa reunión/);
      for (const l of letters({ ...season, startToday: false })) expect(l.text).not.toMatch(/run until|duran hasta/);
    }
  });

  it("OUTSIDE THE CONVERSATION FLOW (e2e round 3, B3): the letter and its subject are the ones production sends, word for word", () => {
    // Production's own letter for a moon role adopted onto an account (fold-qa e2e-r3, s7-noconversation-role-PROD.json).
    const l = adoptedAccountLetter({
      firstName: "Wren", village: "Unnamed Village", roleNames: ["Compost Steward"], season: "Season of Seeds", startsOn: "28 November 2026",
      moon: { from: "28 November 2026", to: "9 December 2026" }, lang: "en", signIn: "http://127.0.0.1:3298/profile", loveLetter: "http://127.0.0.1:3298/love-letter",
      // What the flow would add is ignored without `flow`: no start day, no all-hands, no buddy, no page, no circle's name.
      startDay: "Monday 30 November 2026", soonerRole: "Ops", allHands: { when: "Monday at 12:00", link: null }, buddy: { name: "Iva", role: "Ops" }, statusLink: "http://127.0.0.1:3298/application-status/x", anchorCircle: "Anchor Circle",
    } as any);
    expect(l.subject).toBe("Unnamed Village said yes to your proposal");
    expect(l.text).toBe("Hi Wren,\n\nUnnamed Village said yes to your proposal to hold Compost Steward this moon.\n\nSign in with this address to see your roles. Your roles run from 28 November 2026 to the next new moon, 9 December 2026.\nhttp://127.0.0.1:3298/profile\n\nWhat comes next:\n1. Sign in with this address.\n2. Your profile lists any agreements we ask you to align with before your role starts, such as our confidentiality agreement and your role's terms. Each one has its own door there.\n3. Once your role starts, your profile shows your first days with us, step by step.\n\nBefore you take the role, align with the Love Letter, the village's membership agreement. Aligning with it makes you a member, with a voice in the village's decisions:\nhttp://127.0.0.1:3298/love-letter\n");
    // A reviewed application outside the flow keeps the older welcome too, once the circle's round read consented.
    const reviewed = { firstName: "Wren", village: "V", roleNames: ["Compost Steward"], season: null, startsOn: "x", lang: "en", signIn: "https://v.example.test/profile", reviewed: true, anchorCircle: "Anchor Circle" };
    expect(adoptedAccountLetter({ ...reviewed, consented: true } as any).text).toContain("The circle has consented: we would love you to hold Compost Steward in V. Welcome.");
    // Accepted by the people who accept proposals while nobody in the circle had answered: no consent is claimed (23 Dec 2026).
    for (const lang of ["en", "es"]) {
      const own = adoptedAccountLetter({ ...reviewed, lang } as any).text;
      expect(own).toContain(lang === "en" ? "V said yes to your proposal: we would love you to hold Compost Steward. Welcome." : "V aceptó su propuesta: nos encantaría que ocupe Compost Steward.");
      expect(own).not.toMatch(/consented|consint/i);
    }
    const invite = adoptedInviteLetter({ firstName: "Wren", village: "V", roleNames: ["Compost Steward"], season: "Season of Roots", startsOn: "1 January 2027", lang: "en", link: "https://v.example.test/join", days: 14, anchorCircle: "Anchor Circle" } as any);
    expect(invite.subject).toBe("V said yes to your proposal");
    expect(invite.text).toContain("1. Create your profile with the button above.");
    expect(invite.text).not.toContain("Who acts next");
  });

  it("the yes on the bell says what the email says (the review of 28 Nov 2026): in the flow, the circle that accepted it", () => {
    for (const lang of ["en", "es"] as const) {
      const i = { firstName: "Rowan", village: "Test Village", roleNames: ["Gate Keeper"], replyMoons: 2, lang };
      const letter = adoptedAccountLetter({ ...i, season: null, startsOn: "x", flow: true, anchorCircle: "Anchor Circle", signIn: "https://v.example.test/profile" });
      const bell = applicantUpdate("adopted", { ...i, anchorCircle: "Anchor Circle" });
      expect(bell.title).toBe(letter.subject);
      expect(bell.title).toBe(lang === "en" ? "The Anchor Circle accepted your proposal" : "El Anchor Circle aceptó su propuesta");
      expect(bell.text).toContain(lang === "en" ? "The Anchor Circle accepted your proposal to hold Gate Keeper." : "El Anchor Circle aceptó su propuesta para ocupar Gate Keeper.");
      // CONTROL: outside the flow the letter names no circle, and the bell says the village said yes, as it did.
      const plain = adoptedAccountLetter({ ...i, season: null, startsOn: "x", signIn: "https://v.example.test/profile" });
      expect(applicantUpdate("adopted", i).title).toBe(plain.subject);
      expect(applicantUpdate("adopted", { ...i, anchorCircle: null }).title).toBe(lang === "en" ? "Test Village said yes to your proposal" : "Test Village aceptó su propuesta");
    }
  });

  it("the bell for a proposal with the circle says the conversations are written up only to somebody who had any", () => {
    for (const lang of ["en", "es"] as const) {
      const i = { firstName: "Rowan", village: "V", roleNames: ["Gate Keeper"], replyMoons: 2, lang };
      expect(applicantUpdate("consent", { ...i, talked: false }).text).toContain(lang === "en" ? "Your proposal to hold Gate Keeper is now with the circle." : "Su propuesta para ocupar Gate Keeper ahora está con el círculo.");
      expect(applicantUpdate("consent", { ...i, talked: false }).text).not.toMatch(/written up|escritas/);
      // CONTROL: after a conversation, the older sentence stands.
      expect(applicantUpdate("consent", i).text).toMatch(/written up|escritas/);
    }
  });

  it("the closed letter: a list of ways to stay close, and who acts next", () => {
    const c = closedLetter({ firstName: "Rowan", village: "V", roleNames: ["Lead Role"], site: "https://v.example.test", team: "Ops", statusLink: null, lang: "en" });
    expect(c.text).toContain("Next step:\nNothing more to do. If you'd like to stay close:\n- Take a quest: https://v.example.test/quests\n- Make a proposal again whenever a role calls to you.");
    expect(c.text).toContain("Who acts next:\nYou, if you choose to make a proposal again.");
    expect(closedLetter({ firstName: null, village: "V", roleNames: [], site: "https://v.example.test", team: "Ops", statusLink: null, lang: "es" }).text).toContain("Quién actúa ahora:");
  });

  it("the profile says the page's 'below' as the application's page", () => {
    expect(sayOnProfile("en", "Book your conversation with Ops below.")).toBe("Book your conversation with Ops on your proposal's page.");
    expect(sayOnProfile("es", "Reserve abajo su conversación.")).toBe("Reserve en la página de su propuesta su conversación.");
  });
});

describe("the start day (the lead, 27 Nov 2026: accepted Friday, start Monday, after the season begins)", () => {
  it("is the first all-hands weekday after the acceptance, and never before the role starts", () => {
    // Accepted Friday 27 Nov 2026, season already begun: Monday 30 Nov.
    expect(startDayOf("2026-11-01", "2026-11-27", 1)).toBe("2026-11-30");
    // Accepted on a Monday: the next Monday, never the same day.
    expect(startDayOf(null, "2026-11-30", 1)).toBe("2026-12-07");
    // The season starts later: the first Monday on or after its first day.
    expect(startDayOf("2027-01-01", "2026-11-27", 1)).toBe("2027-01-04");
    expect(startDayOf("2027-01-04", "2026-11-27", 1)).toBe("2027-01-04");
  });
  it("RULING 8: on or after the NEXT season's start in every term mode; with start now, the day it is adopted and the next all-hands; and says which rule", () => {
    // QA pass 1: a moon-term village got Monday 30 November when the next season begins Monday 21 December.
    const seasons = ["2026-09-21", "2026-12-21", "2027-03-20"];
    expect(startOf({ acceptedIso: "2026-11-27", weekday: 1, seasonStarts: seasons, startNow: false })).toEqual({ iso: "2026-12-21", rule: "next_season", allHandsIso: "2026-12-21" });
    // Start now (e2e round 3, B2): the role starts the day it is adopted, a Friday here, and the all-hands is the NEXT one.
    expect(startOf({ acceptedIso: "2026-11-27", weekday: 1, seasonStarts: seasons, startNow: true })).toEqual({ iso: "2026-11-27", rule: "start_now", allHandsIso: "2026-11-30" });
    // Adopted on the all-hands day itself: that day's all-hands is the next one.
    expect(startOf({ acceptedIso: "2026-11-30", weekday: 1, seasonStarts: seasons, startNow: true })).toEqual({ iso: "2026-11-30", rule: "start_now", allHandsIso: "2026-11-30" });
    expect(startOf({ acceptedIso: "2026-11-27", weekday: 1, seasonStarts: [], startNow: false })).toEqual({ iso: "2026-11-30", rule: "no_season", allHandsIso: "2026-11-30" });
    // A season starting on a Wednesday: the first Monday on or after it.
    expect(startOf({ acceptedIso: "2026-11-27", weekday: 1, seasonStarts: ["2026-12-23"], startNow: false }).iso).toBe("2026-12-28");
    expect(START_RULE_WORDS.next_season("Monday")).toBe("the first Monday on or after the next season begins");
    expect(START_RULE_WORDS.start_now("Monday")).toContain("because Ops chose to start now");
  });
  it("B1 (e2e round 3): adopted on either of a moon's last two days, the start day is a real all-hands day, and its weekday is the date's own", () => {
    // The moon of 9 November to 9 December 2026, whose last all-hands (a Monday) is 7 December. The next season begins 21 December.
    const seasons = ["2026-09-21", "2026-12-21", "2027-03-20"];
    for (const accepted of ["2026-12-08", "2026-12-09"]) {
      const day = startOf({ acceptedIso: accepted, weekday: 1, seasonStarts: seasons, startNow: false });
      expect(day).toEqual({ iso: "2026-12-21", rule: "next_season", allHandsIso: "2026-12-21" });
      // Never the acceptance day, and never the moon's last day.
      expect(day.iso).not.toBe(accepted);
      expect(weekdayOfIso(day.iso)).toBe(1);
      expect(`${weekdayName(weekdayOfIso(day.iso), "en")} ${day.iso}`).toBe("Monday 2026-12-21");
      // With start now the role starts that day, a Tuesday and a Wednesday, and the all-hands is the next Monday by the calendar.
      const now = startOf({ acceptedIso: accepted, weekday: 1, seasonStarts: seasons, startNow: true });
      expect(now).toEqual({ iso: accepted, rule: "start_now", allHandsIso: "2026-12-14" });
      expect(weekdayName(weekdayOfIso(now.iso), "en")).toBe(accepted === "2026-12-08" ? "Tuesday" : "Wednesday");
    }
    // The round's own case: Saturday 28 November 2026 is never called a Monday.
    expect(weekdayName(weekdayOfIso("2026-11-28"), "en")).toBe("Saturday");
    expect(allHandsOnOrAfter("2026-11-28", 1)).toBe("2026-11-30");
  });
  it("reads the village's weekday and zone, in the applicant's language", () => {
    expect(weekdayIndex("Monday")).toBe(1);
    expect(weekdayIndex("jueves")).toBe(4);
    expect(weekdayIndex("nonsense")).toBe(1);
    expect(weekdayName(1, "es")).toBe("lunes");
    expect(zoneLabel("America/Costa_Rica", "en")).toBe("Costa Rica time");
    expect(zoneLabel("America/Costa_Rica", "es")).toBe("hora de Costa Rica");
  });
});
