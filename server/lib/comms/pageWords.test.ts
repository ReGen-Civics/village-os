import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GUEST_REFUSAL_WORDS } from "../../../shared/comms/guests";
import { BLOCKED_WORDS, KIND_WORDS } from "../../../shared/comms/preferences";
import { PAGE_WORDS, pageWords, whenIn, type PageWords } from "./pageWords";

/**
 * THE ONE-CLICK PAGES' WORDS (the email-words work, PR 4, group 2). The English is what the handlers wrote before, pinned here from main's
 * own source; the Spanish is held to the rules every Spanish line of this work answers to.
 */
const en = PAGE_WORDS.en;
const es = PAGE_WORDS.es;

describe("the English is exactly what the handlers wrote before", () => {
  it("keeps every sentence byte for byte (pinned from main)", () => {
    expect(en.lettersTitle("Test Village")).toBe("Letters from Test Village");
    expect(en.lettersOffer("Test Village")).toBe("Press the button and you will get letters from Test Village: news from the people here, sent only to those who ask for it.");
    expect(en.lettersStoppedAll).toBe("You asked us to stop every email to this address. Start your email again first, and then letters can come.");
    expect(en.lettersStoppedAllShort).toBe("You asked us to stop every email to this address. Start your email again first.");
    expect(en.lettersOnTitle("Test Village")).toBe("You get letters from Test Village");
    expect(en.lettersStopAnyTime).toBe("You can stop them any time, here or from the link at the foot of each one.");
    expect([en.lettersStop, en.lettersYes, en.lettersNo]).toEqual(["Stop my letters", "Yes, send me letters", "No thanks"]);
    expect(en.lettersIgnore).toBe("If you did not ask for this, close this page. Nothing happens unless you press.");
    expect([en.lettersOnDone, en.lettersOffDone, en.lettersOffNote]).toEqual(["Your letters are on", "No letters", "That is fine. We will not send you letters."]);
    expect(en.lettersThanks("Test Village")).toBe("Thank you. The next letter from Test Village will reach you.");
    expect([en.yourEmailFrom("Test Village"), en.saved]).toEqual(["Your email from Test Village", "Saved"]);
    expect([en.seatBackTitle, en.seatBackNote("Supper", "Saturday")]).toEqual(["Seat given back", "Your seat at Supper, Saturday, goes to the next person waiting."]);
    expect([en.cancelledTitle("Supper"), en.cancelledNote("Saturday")]).toEqual(["Supper is cancelled", "It was planned for Saturday. Nothing to do."]);
    expect([en.endedTitle("Supper"), en.endedNote("Saturday")]).toEqual(["Supper has ended", "It met Saturday."]);
    expect([en.noSeatTitle, en.noSeatNote("Supper", "Saturday"), en.noSeatAdvice]).toEqual(["No seat held", "You're not down as coming to Supper, Saturday.", "To come after all, say yes on the calendar."]);
    expect([en.cantTitle("Supper"), en.cantNote, en.cantGive]).toEqual(["Can't make it to Supper?", "Give your seat back and it goes to the next person waiting.", "Give my seat back"]);
    expect([en.onListTitle, en.onListNote, en.onListGive]).toEqual(["You're on the list", "Plans changed? Give your place back below.", "Give my place back"]);
    expect([en.waitlistTitle(3), en.waitlistNote, en.waitlistLeave]).toEqual(["Waitlist: number 3", "We'll email you the moment a seat opens.", "Leave the waitlist"]);
    expect([en.linkExpiredTitle, en.linkExpired]).toEqual(["Link expired", "This link has expired. Ask again on the calendar and we'll send a new one."]);
    expect([en.confirmTitle("Supper"), en.confirmNote, en.confirmPlace]).toEqual(["Confirm your place at Supper", "Full by now? You'll go on the waitlist, and we'll email you when a seat opens.", "Confirm my place"]);
    expect([en.nothingToGive, en.placeGivenBack, en.placeGoesOn]).toEqual(["Nothing to give back", "Place given back", "It goes to whoever has waited longest."]);
    expect([en.inTitle, en.seeYou("Supper", "Saturday"), en.filledUp("Supper")]).toEqual(["You're in!", "See you at Supper, Saturday.", "Supper filled up, so you're in the queue. We'll email you the moment a seat opens."]);
    expect(en.priced).toBe("This one has a seat price. Create an account to come.");
    expect([en.pricedTitle, en.seeGathering]).toEqual(["This gathering has a price", "See the gathering"]);
    expect(en.pricedMember).toBe("This one has a seat price. Open the gathering to see it and take your seat.");
    expect(es.pricedMember).toBe("Este encuentro tiene un precio por lugar. Abra el encuentro para verlo y tomar su lugar.");
    expect([en.alreadyBegun, en.pickAnother, en.saveSeatTitle("Supper"), en.saveSeat]).toEqual(["Already begun", "Pick another gathering on the calendar.", "Save a seat at Supper", "Save me a seat"]);
    expect([en.hostSees, en.about("Supper", "Saturday"), en.youWrote("soup"), en.yourAnswer, en.yes, en.no, en.thanks]).toEqual([
      "Your host sees your answer and your name.",
      "About Supper, Saturday.",
      "You wrote: soup",
      "Your answer",
      "Yes",
      "No",
      "Thank you!",
    ]);
    expect([en.voteSetTitle("Supper"), en.voteSet, en.votePickTitle]).toEqual(["Supper is set", "The time is set.", "Pick the times you can make"]);
    expect([en.tally("Sat 6pm", 1, false), en.tally("Sat 6pm", 2, true)]).toEqual(["Sat 6pm: 1 can come.", "Sat 6pm: 2 can come, leading."]);
    expect([en.voteIntro("Supper"), en.voteYourPicks("Sat 6pm; Sun 6pm"), en.voteNoPicks, en.voteTakeBack("Sat 6pm"), en.voteCanMake("Sat 6pm"), en.voteSaved]).toEqual([
      "Supper. The time with the most picks becomes the gathering's time.",
      "Your picks: Sat 6pm; Sun 6pm.",
      "No picks from you yet.",
      "Take back Sat 6pm",
      "I can make Sat 6pm",
      "Vote saved",
    ]);
    expect(en.signInToAnswer).toBe("Sign in to answer this gathering.");
    expect([
      en.noticeConfirmFirst,
      en.noticeNotificationsInAccount,
      en.noticeStartedAgain,
      en.noticeStoppedAll,
      en.noticeStartFirst,
      en.noticePaused(14),
      en.noticeResumed,
      en.noticeLettersSent,
    ]).toEqual([
      "We send you an email to confirm first.",
      "Which notifications come by email is set in your account.",
      "Email from the village can reach you again.",
      "Done. The only email that still comes is the kind you ask for, like a password link.",
      "You asked us to stop every email. Press Start again first.",
      "Paused for 14 days. It starts again by itself.",
      "Your email has started again.",
      "We sent you an email. Press the button in it and your letters start.",
    ]);
    expect([en.theVillage, en.unsubscribeEveryLabel, en.unsubscribeHoldNothing]).toEqual(["the village", "Every email", "Done. We hold nothing for this address."]);
    expect(en.unsubscribeDone("events", "Test Village")).toBe("Done. You will not get gathering reminders from Test Village.");
    expect(en.unsubscribeDone("paths", "Test Village")).toBe("Done. You will not get path emails from Test Village.");
    expect(en.unsubscribeDone("letters", "Test Village")).toBe("Done. You will not get letters from Test Village.");
    expect(en.unsubscribeDone("notices", "Test Village")).toBe("Done. You will not get your notifications by email from Test Village.");
  });

  it("is the shared English where one exists: the stopped-address reasons, the kind labels and the guest refusals", () => {
    expect(en.blocked).toEqual(BLOCKED_WORDS);
    expect(en.guestRefusal).toEqual(GUEST_REFUSAL_WORDS);
    for (const kind of ["events", "paths", "letters", "notices"] as const) expect(en.kindLabel[kind]).toBe(KIND_WORDS[kind].label);
  });
});

/** Every function of a table, called with sample values, so a sentence that drops one of its parts shows. */
// A REAL time, not a made-up one: the shape the pages are handed ("sábado, 19 de diciembre a las 8:00 p. m.", with its comma and no article).
const REAL_WHEN = whenIn("es", new Date("2026-12-20T02:00:00Z"), "America/Costa_Rica", null);
const SAMPLES = { village: "Aldea Prueba", title: "Cena comunitaria", when: REAL_WHEN, label: "sáb 18:00", answer: "sopa", list: "sáb 18:00; dom 18:00" };
function sentencesOf(w: PageWords): Array<[string, string]> {
  const { village, title, when, label, answer, list } = SAMPLES;
  const out: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(w)) {
    if (typeof value === "string") out.push([key, value]);
    else if (typeof value === "function") {
      const f = value as (...a: unknown[]) => string;
      if (key === "tally") {
        for (const count of [0, 1, 2]) for (const leading of [false, true]) out.push([`tally ${count} ${leading}`, f(label, count, leading)]);
      } else if (key === "unsubscribeDone") {
        for (const kind of ["all", "events", "paths", "letters", "notices"]) out.push([`unsubscribeDone ${kind}`, f(kind, village)]);
      } else if (key === "waitlistTitle") out.push([key, f(3)]);
      else if (key === "noticePaused") out.push([key, f(14)]);
      else if (key === "seatBackNote" || key === "noSeatNote" || key === "seeYou" || key === "about") out.push([key, f(title, when)]);
      else if (key === "cancelledNote" || key === "endedNote" || key === "whenAlone" || key === "whenSentence") out.push([key, f(when)]);
      else if (key === "titleWhen") out.push([key, f(title, when)]);
      else if (key === "youWrote") out.push([key, f(answer)]);
      else if (key === "voteYourPicks") out.push([key, f(list)]);
      else if (key === "voteTakeBack" || key === "voteCanMake") out.push([key, f(label)]);
      else if (key.startsWith("letters") || key === "yourEmailFrom") out.push([key, f(village)]);
      else out.push([key, f(title)]);
    } else for (const [k2, v2] of Object.entries(value as Record<string, string>)) out.push([`${key}.${k2}`, v2]);
  }
  return out;
}

describe("the Spanish", () => {
  const spanish = sentencesOf(es);
  const english = sentencesOf(en);

  it("has a sentence for every English sentence, and no English one is empty", () => {
    expect(spanish.map(([k]) => k)).toEqual(english.map(([k]) => k));
    for (const [k, v] of [...spanish, ...english]) expect(v.trim(), k).not.toBe("");
  });

  it("carries every name the English carries (the village, the gathering, the time, the place in the queue, the days)", () => {
    for (const [k, v] of spanish) {
      if (/^(lettersTitle|lettersOffer|lettersOnTitle|lettersThanks|yourEmailFrom|unsubscribeDone)/.test(k)) expect(v, k).toContain(SAMPLES.village);
      if (/^(seatBackNote|noSeatNote|seeYou|about|cantTitle|confirmTitle|saveSeatTitle|cancelledTitle|endedTitle|filledUp|voteSetTitle|voteIntro)/.test(k)) expect(v, k).toContain(SAMPLES.title);
      if (/^(seatBackNote|noSeatNote|seeYou|about|cancelledNote|endedNote)/.test(k)) expect(v, k).toContain(SAMPLES.when);
    }
    expect(es.waitlistTitle(3)).toContain("3");
    expect(es.noticePaused(14)).toContain("14");
    expect(es.tally(SAMPLES.label, 5, false)).toContain("5");
    expect(es.tally(SAMPLES.label, 1, true)).toContain(" 1 ");
  });

  it("is whole sentences for a count: one person, and many", () => {
    expect(es.tally("L", 1, false)).toBe("L: 1 persona puede asistir.");
    expect(es.tally("L", 1, true)).toBe("L: 1 persona puede asistir, va adelante.");
    expect(es.tally("L", 0, false)).toBe("L: 0 personas pueden asistir.");
    expect(es.tally("L", 4, true)).toBe("L: 4 personas pueden asistir, va adelante.");
  });

  it("leaves no English behind, no asiento, no tuteo and no dash", () => {
    for (const [k, v] of spanish) {
      expect(v, k).not.toMatch(/\b(the|you|your|and|seat|letters?|waitlist|please|thank|email|village|gathering|calendar|link|press|done)\b/i);
      expect(v, k).not.toMatch(/asiento/i);
      expect(v, k).not.toMatch(/\b(t[uú]|tu|tus|ti|contigo|vos|puedes|quieres|tienes|haz|pulsa|elige|escribe|ven)\b/i);
      expect(v, k).not.toMatch(/ [-–—] |—|–/);
    }
  });

  it("tags every Spanish line `needs-native-review` unless it is es.po's own", () => {
    const src = fs.readFileSync(path.resolve(import.meta.dirname, "pageWords.ts"), "utf8");
    const block = src.slice(src.indexOf("const ES: PageWords"), src.indexOf("/** One typed pair"));
    const lines = block.split("\n").filter((l) => /^\s{2}\w+:\s*(\(|"|\{)/.test(l) && /["`]/.test(l) && !/^\s{2}\w+: \{\s*$/.test(l));
    expect(lines.length).toBeGreaterThan(60);
    for (const l of lines) expect(l, l).toMatch(/needs-native-review|es\.po/);
  });

  it("says the same four things for the stopped-address reasons as es.po does for the page", () => {
    expect(Object.keys(es.blocked).sort()).toEqual(Object.keys(BLOCKED_WORDS).sort());
    expect(es.blocked.unsubscribed_all).toBe("Usted nos pidió detener todo correo a esta dirección.");
    expect(es.kindLabel.events).toBe("Recordatorios de encuentros");
    expect(es.yourEmailFrom("X")).toBe("Su correo de X");
  });
});

describe("a Spanish time inside a sentence (read aloud, with the real shape of the time)", () => {
  const when = REAL_WHEN;
  it("is the shape the pages are handed", () => {
    expect(when).toBe("sábado, 19 de diciembre a las 8:00 p. m.");
  });
  it("puts the article before the day in every sentence that holds a time", () => {
    expect(es.seatBackNote("Cena comunitaria", when)).toBe("Su lugar en Cena comunitaria (el sábado, 19 de diciembre a las 8:00 p. m.) pasa a la siguiente persona en espera.");
    expect(es.noSeatNote("Cena comunitaria", when)).toBe("Usted no figura entre quienes asisten a Cena comunitaria, el sábado, 19 de diciembre a las 8:00 p. m.");
    expect(es.about("Cena comunitaria", when)).toBe("Sobre Cena comunitaria, el sábado, 19 de diciembre a las 8:00 p. m.");
    expect(es.seeYou("Cena comunitaria", when)).toBe("Nos vemos en Cena comunitaria, el sábado, 19 de diciembre a las 8:00 p. m.");
    expect(es.endedNote(when)).toBe("Fue el sábado, 19 de diciembre a las 8:00 p. m.");
    // The time ends in a full stop of its own ("p. m."): a sentence must not write a second one.
    for (const sentence of [es.noSeatNote("X", when), es.about("X", when), es.seeYou("X", when), es.endedNote(when), es.titleWhen("X", when), es.whenSentence(when), es.cancelledNote(when)]) expect(sentence).not.toMatch(/\.\./);
    expect(es.cancelledNote(when)).toBe("Estaba previsto para el sábado, 19 de diciembre a las 8:00 p. m. No hay nada que hacer.");
    expect(es.titleWhen("Cena comunitaria", when)).toBe("Cena comunitaria, el sábado, 19 de diciembre a las 8:00 p. m.");
  });
  it("starts a line that is only the time with a capital", () => {
    expect(es.whenAlone(when)).toBe("Sábado, 19 de diciembre a las 8:00 p. m.");
    expect(es.whenSentence(when)).toBe("Sábado, 19 de diciembre a las 8:00 p. m.");
    expect(en.whenAlone("Saturday, December 19 at 8:00 PM")).toBe("Saturday, December 19 at 8:00 PM");
    expect(en.whenSentence("Saturday, December 19 at 8:00 PM")).toBe("Saturday, December 19 at 8:00 PM.");
    expect(en.titleWhen("Supper", "Saturday")).toBe("Supper, Saturday.");
  });
  it("every sentence of the table that holds the time holds the real time whole", () => {
    for (const [k, v] of sentencesOf(es)) if (/seatBackNote|noSeatNote|about|seeYou|endedNote|cancelledNote|titleWhen|whenAlone|whenSentence/.test(k)) expect(v.toLowerCase(), k).toContain(when.toLowerCase());
  });
});

describe("the hour in a Spanish time: 'a la' for one o'clock, 'a las' for every other, and noon and midnight", () => {
  const CR = "America/Costa_Rica";
  const at = (iso: string) => whenIn("es", new Date(iso), CR, null);
  it("says a la 1:00 and a las 8:00, 12:00", () => {
    expect(at("2099-01-15T19:00:00Z")).toMatch(/^[a-záéíóú]+, 15 de enero a la 1:00 p\. m\.$/);
    expect(at("2099-01-16T02:00:00Z")).toMatch(/^[a-záéíóú]+, 15 de enero a las 8:00 p\. m\.$/);
    expect(at("2099-01-15T18:00:00Z")).toMatch(/^[a-záéíóú]+, 15 de enero a las 12:00 p\. m\.$/);
    expect(at("2099-01-15T06:00:00Z")).toMatch(/^[a-záéíóú]+, 15 de enero a las 12:00 a\. m\.$/);
    expect(at("2099-01-15T07:00:00Z")).toMatch(/^[a-záéíóú]+, 15 de enero a la 1:00 a\. m\.$/);
  });
  it("reads right in every sentence that holds a time, at each of those hours, with no double full stop", () => {
    for (const iso of ["2099-01-15T19:00:00Z", "2099-01-16T02:00:00Z", "2099-01-15T18:00:00Z", "2099-01-15T06:00:00Z"]) {
      const when = at(iso);
      for (const sentence of [es.seatBackNote("Cena", when), es.noSeatNote("Cena", when), es.about("Cena", when), es.seeYou("Cena", when), es.endedNote(when), es.cancelledNote(when), es.titleWhen("Cena", when), es.whenSentence(when)]) {
        expect(sentence, when).toContain(when.charAt(0) === when.charAt(0).toUpperCase() ? when : when.slice(1));
        expect(sentence).not.toMatch(/\.\./);
      }
    }
    expect(es.endedNote(at("2099-01-15T19:00:00Z"))).toBe("Fue el " + at("2099-01-15T19:00:00Z"));
  });
});

describe("the expired-link refusal's English is the table's", () => {
  it("is the same sentence as guests.ts writes at the call", () => {
    const src = fs.readFileSync(path.resolve(import.meta.dirname, "guests.ts"), "utf8");
    expect(src).toContain(`const EXPIRED = "${en.linkExpired}";`);
  });
});

describe("a deliberate pin update (23 Dec 2026): the unsubscribe-everything sentence", () => {
  // OLD, from main: "Done. You will not get any email except the kind you ask for from <village>."  NEW below, in both languages. Only this sentence moved.
  it("says what the village WILL do, in both languages, and starts a sentence with a capital", () => {
    expect(en.unsubscribeDone("all", "Test Village")).toBe("Done. Test Village will only email you what you ask for, like a password link.");
    expect(en.unsubscribeDone("all", "the village")).toBe("Done. The village will only email you what you ask for, like a password link.");
    expect(es.unsubscribeDone("all", "Test Village")).toBe("Listo. Test Village solo le enviará los correos que usted pida, como un enlace de contraseña.");
    expect(es.unsubscribeDone("all", "la aldea")).toBe("Listo. La aldea solo le enviará los correos que usted pida, como un enlace de contraseña.");
  });
});

describe("the language chosen", () => {
  it("is English for anything but Spanish", () => {
    expect(pageWords("es")).toBe(es);
    expect(pageWords("en")).toBe(en);
    expect(pageWords(undefined)).toBe(en);
    expect(pageWords(null)).toBe(en);
  });
  it("writes the time in the page's language", () => {
    const start = new Date("2026-12-20T02:00:00Z");
    expect(whenIn("en", start, "America/Costa_Rica", null)).toBe(whenIn(undefined, start, "America/Costa_Rica", null));
    expect(whenIn("es", start, "America/Costa_Rica", null)).not.toBe(whenIn("en", start, "America/Costa_Rica", null));
    expect(whenIn("es", start, "America/Costa_Rica", null)).toMatch(/sábado|viernes|domingo/i);
  });
});
