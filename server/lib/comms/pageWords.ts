/**
 * THE WORDS A ONE-CLICK PAGE AND THE UNSUBSCRIBE ANSWER SAY, in English and in Spanish (the email-words work, PR 4, group 2; docs/I18N.md,
 * "Email words").
 *
 * `/email/a?t=` is one page for every answer an email asks for (server/lib/comms/actions.ts): confirm letters, a guest confirming, "can't
 * make it", a time vote, a recap answer, saying yes to the next gathering. Each handler's `describe()` and `act()` return the title, the
 * sentences and the labels the page draws, and the client draws exactly what it is sent. So the words are written HERE, once per language, as
 * one typed pair: `Record<MailLanguage, PageWords>` makes a language with a missing sentence a type error, and a sentence that names a
 * thing (the village, a gathering, a time) is a function of those things so a sentence is never glued from parts.
 *
 * PLURALS ARE WHOLE SENTENCES. A count that changes the wording is two sentences, never a word with an "s" glued on (`tally`).
 *
 * THE LANGUAGE is the page's, not an email's (server/lib/comms/pageLanguage.ts): the browser's saved choice, then its Accept-Language, then the
 * contact's language, then the village default. The English is byte for byte what the handlers wrote before (server/lib/comms/pageWords.test.ts
 * pins it, taken from main before the change).
 *
 * WHAT IS NOT HERE, ON PURPOSE: a refusal that carries a `code` (server/lib/refuse.ts), because the client draws those from its own Lingui table
 * in the reader's language; and the page's own chrome ("Send", "Loading...", "Your email choices"), which is client text.
 *
 * THE VOCABULARY IS THE SITE'S OWN, taken from client/src/locales/es.po and the typed Spanish tables, never invented here:
 *   email         correo            ("Su correo de {village}", "Detener todos los correos")
 *   letters       cartas            ("Cartas"; the letters-confirmation email, shared/comms/defaults/esMembers.ts)
 *   village       aldea             (es.po, and the Spanish emails' footer)
 *   gathering     encuentro;  seat / place   lugar;  waitlist   lista de espera;  calendar   calendario  (shared/comms/defaults/esGatherings.ts)
 *   host          persona anfitriona          (esGatherings.ts: "persona anfitriona de un encuentro")
 *   thank you     Gracias;  start again   Empezar de nuevo;  done   Listo  (es.po: "Done." = "Listo.", "Start again" = "Empezar de nuevo")
 * Usted throughout, no tuteo, no "asiento", no dashes. Every Spanish line is `needs-native-review`; none has been read by a native speaker.
 */
import { gatheringDay, gatheringWhen } from "../../../shared/comms/mergeFields";
import type { MailLanguage } from "../../../shared/mailLanguage";

/** The five reasons an address receives nothing, in the words a page shows (shared/comms/preferences.ts holds the English). */
export type BlockedKey = "bounced" | "complained" | "unsubscribed_all" | "manual" | "erased";

/** The four kinds of email a person can switch, in the words the unsubscribe answer names (shared/comms/preferences.ts holds the English). */
export type KindKey = "events" | "paths" | "letters" | "notices";

export interface PageWords {
  // ── Letters, confirmed from the email (`letters_confirm`) ──
  lettersTitle(village: string): string;
  lettersOffer(village: string): string;
  lettersStoppedAll: string;
  lettersStoppedAllShort: string;
  lettersOnTitle(village: string): string;
  lettersStopAnyTime: string;
  lettersStop: string;
  lettersIgnore: string;
  lettersYes: string;
  lettersNo: string;
  lettersOnDone: string;
  lettersThanks(village: string): string;
  lettersOffDone: string;
  lettersOffNote: string;
  // ── The preferences link ──
  yourEmailFrom(village: string): string;
  saved: string;
  // ── Why an address receives nothing ──
  blocked: Record<BlockedKey, string>;
  // ── The one-click "can't make it" page (`cant_make_it`) ──
  seatBackTitle: string;
  seatBackNote(title: string, when: string): string;
  cancelledTitle(title: string): string;
  cancelledNote(when: string): string;
  endedTitle(title: string): string;
  endedNote(when: string): string;
  noSeatTitle: string;
  noSeatNote(title: string, when: string): string;
  noSeatAdvice: string;
  cantTitle(title: string): string;
  cantNote: string;
  cantGive: string;
  // ── The guest's confirmation, and the next gathering (`guest_confirm`, `rsvp_next`) ──
  onListTitle: string;
  onListNote: string;
  onListGive: string;
  waitlistTitle(place: number): string;
  waitlistNote: string;
  waitlistLeave: string;
  linkExpiredTitle: string;
  linkExpired: string;
  confirmTitle(title: string): string;
  confirmNote: string;
  confirmPlace: string;
  nothingToGive: string;
  placeGivenBack: string;
  placeGoesOn: string;
  inTitle: string;
  seeYou(title: string, when: string): string;
  filledUp(title: string): string;
  priced: string;
  /** The page a one-press link opens for a gathering that has a seat price: it says so, names the price (shared/seatPriceWords.ts) and leads to the gathering. */
  /** What a MEMBER reads when a press at a gathering with a seat price is refused: a guest's sentence (`priced`) tells them to create an account, which they have. */
  pricedMember: string;
  pricedTitle: string;
  seeGathering: string;
  alreadyBegun: string;
  pickAnother: string;
  saveSeatTitle(title: string): string;
  saveSeat: string;
  // ── A recap answer (`recap_answer`) ──
  hostSees: string;
  about(title: string, when: string): string;
  youWrote(answer: string): string;
  yourAnswer: string;
  yes: string;
  no: string;
  thanks: string;
  // ── A time, written the way a Spanish sentence needs it ("el sábado, 19 de diciembre a las 8:00 p. m.") ──
  /** "<title>, <when>." in a paragraph: the English as it always was; the Spanish puts the article before the day. */
  titleWhen(title: string, when: string): string;
  /** A line that is only the time, with no full stop (the can't-make-it page). */
  whenAlone(when: string): string;
  /** A line that is only the time, with a full stop. */
  whenSentence(when: string): string;
  // ── A time vote (`time_vote`) ──
  voteSetTitle(title: string): string;
  voteSet: string;
  /** One line of the tally. Four sentences, not a word with a letter glued on: one or many can come, leading or not. */
  tally(label: string, count: number, leading: boolean): string;
  votePickTitle: string;
  voteIntro(title: string): string;
  voteYourPicks(list: string): string;
  voteNoPicks: string;
  voteTakeBack(label: string): string;
  voteCanMake(label: string): string;
  voteSaved: string;
  // ── A link whose person is gone ──
  signInToAnswer: string;
  // ── The preferences page's own answers (the notice at the top, and the notes beside a switch) ──
  noticeConfirmFirst: string;
  noticeNotificationsInAccount: string;
  noticeStartedAgain: string;
  noticeStoppedAll: string;
  noticeStartFirst: string;
  noticePaused(days: number): string;
  noticeResumed: string;
  noticeLettersSent: string;
  // ── The unsubscribe answer ──
  theVillage: string;
  unsubscribeEveryLabel: string;
  unsubscribeHoldNothing: string;
  /** "Done. You will not get <what> from <village>." One whole sentence per kind (the Spanish moves the kind's own word into place). */
  unsubscribeDone(kind: KindKey | "all", village: string): string;
  /** The kind's name for the unsubscribe view's label, as shared/comms/preferences.ts writes it. */
  kindLabel: Record<KindKey, string>;
  /** The refusals a guest meets at the door, as `/email/a` hands them back as plain `error` text (shared/comms/guests.ts holds the English). */
  guestRefusal: Record<"not_found" | "not_a_gathering" | "comms_closed" | "calendar_closed" | "rsvp_closed" | "not_public" | "not_open" | "started" | "priced" | "guests_off", string>;
}

const EN: PageWords = {
  lettersTitle: (v) => `Letters from ${v}`,
  lettersOffer: (v) => `Press the button and you will get letters from ${v}: news from the people here, sent only to those who ask for it.`,
  lettersStoppedAll: "You asked us to stop every email to this address. Start your email again first, and then letters can come.",
  lettersStoppedAllShort: "You asked us to stop every email to this address. Start your email again first.",
  lettersOnTitle: (v) => `You get letters from ${v}`,
  lettersStopAnyTime: "You can stop them any time, here or from the link at the foot of each one.",
  lettersStop: "Stop my letters",
  lettersIgnore: "If you did not ask for this, close this page. Nothing happens unless you press.",
  lettersYes: "Yes, send me letters",
  lettersNo: "No thanks",
  lettersOnDone: "Your letters are on",
  lettersThanks: (v) => `Thank you. The next letter from ${v} will reach you.`,
  lettersOffDone: "No letters",
  lettersOffNote: "That is fine. We will not send you letters.",
  yourEmailFrom: (v) => `Your email from ${v}`,
  saved: "Saved",
  blocked: {
    bounced: "Email to this address stopped because messages to it bounced. Ask a person at the village to start it again.",
    complained: "Email to this address stopped after one of our emails was marked as spam. Ask a person at the village if you want it back.",
    unsubscribed_all: "You asked us to stop every email to this address.",
    manual: "A person at the village stopped email to this address. Ask them if you want it back.",
    erased: "This address was erased from the village, so no email goes to it.",
  },
  seatBackTitle: "Seat given back",
  titleWhen: (title, when) => `${title}, ${when}.`,
  whenAlone: (when) => when,
  whenSentence: (when) => `${when}.`,
  seatBackNote: (title, when) => `Your seat at ${title}, ${when}, goes to the next person waiting.`,
  cancelledTitle: (title) => `${title} is cancelled`,
  cancelledNote: (when) => `It was planned for ${when}. Nothing to do.`,
  endedTitle: (title) => `${title} has ended`,
  endedNote: (when) => `It met ${when}.`,
  noSeatTitle: "No seat held",
  noSeatNote: (title, when) => `You're not down as coming to ${title}, ${when}.`,
  noSeatAdvice: "To come after all, say yes on the calendar.",
  cantTitle: (title) => `Can't make it to ${title}?`,
  cantNote: "Give your seat back and it goes to the next person waiting.",
  cantGive: "Give my seat back",
  onListTitle: "You're on the list",
  onListNote: "Plans changed? Give your place back below.",
  onListGive: "Give my place back",
  waitlistTitle: (place) => `Waitlist: number ${place}`,
  waitlistNote: "We'll email you the moment a seat opens.",
  waitlistLeave: "Leave the waitlist",
  linkExpiredTitle: "Link expired",
  linkExpired: "This link has expired. Ask again on the calendar and we'll send a new one.",
  confirmTitle: (title) => `Confirm your place at ${title}`,
  confirmNote: "Full by now? You'll go on the waitlist, and we'll email you when a seat opens.",
  confirmPlace: "Confirm my place",
  nothingToGive: "Nothing to give back",
  placeGivenBack: "Place given back",
  placeGoesOn: "It goes to whoever has waited longest.",
  inTitle: "You're in!",
  seeYou: (title, when) => `See you at ${title}, ${when}.`,
  filledUp: (title) => `${title} filled up, so you're in the queue. We'll email you the moment a seat opens.`,
  priced: "This one has a seat price. Create an account to come.",
  pricedMember: "This one has a seat price. Open the gathering to see it and take your seat.",
  pricedTitle: "This gathering has a price",
  seeGathering: "See the gathering",
  alreadyBegun: "Already begun",
  pickAnother: "Pick another gathering on the calendar.",
  saveSeatTitle: (title) => `Save a seat at ${title}`,
  saveSeat: "Save me a seat",
  hostSees: "Your host sees your answer and your name.",
  about: (title, when) => `About ${title}, ${when}.`,
  youWrote: (answer) => `You wrote: ${answer}`,
  yourAnswer: "Your answer",
  yes: "Yes",
  no: "No",
  thanks: "Thank you!",
  voteSetTitle: (title) => `${title} is set`,
  voteSet: "The time is set.",
  tally: (label, count, leading) => `${label}: ${count} can come${leading ? ", leading" : ""}.`,
  votePickTitle: "Pick the times you can make",
  voteIntro: (title) => `${title}. The time with the most picks becomes the gathering's time.`,
  voteYourPicks: (list) => `Your picks: ${list}.`,
  voteNoPicks: "No picks from you yet.",
  voteTakeBack: (label) => `Take back ${label}`,
  voteCanMake: (label) => `I can make ${label}`,
  voteSaved: "Vote saved",
  signInToAnswer: "Sign in to answer this gathering.",
  noticeConfirmFirst: "We send you an email to confirm first.",
  noticeNotificationsInAccount: "Which notifications come by email is set in your account.",
  noticeStartedAgain: "Email from the village can reach you again.",
  noticeStoppedAll: "Done. The only email that still comes is the kind you ask for, like a password link.",
  noticeStartFirst: "You asked us to stop every email. Press Start again first.",
  noticePaused: (days) => `Paused for ${days} days. It starts again by itself.`,
  noticeResumed: "Your email has started again.",
  noticeLettersSent: "We sent you an email. Press the button in it and your letters start.",
  theVillage: "the village",
  unsubscribeEveryLabel: "Every email",
  unsubscribeHoldNothing: "Done. We hold nothing for this address.",
  unsubscribeDone: (kind, v) =>
    kind === "all"
      ? `Done. ${upper(v)} will only email you what you ask for, like a password link.`
      : `Done. You will not get ${EN_KIND_LOWER[kind]} from ${v}.`,
  kindLabel: { events: "Gathering reminders", paths: "Path emails", letters: "Letters", notices: "Your notifications by email" },
  guestRefusal: {
    not_found: "This gathering isn't on the calendar. Pick another one there.",
    not_a_gathering: "This isn't a gathering. Pick one from the calendar.",
    comms_closed: "Guests can't sign up here yet. Ask a member to bring you.",
    calendar_closed: "This calendar is for members. Ask a member to bring you.",
    rsvp_closed: "Answers are closed for now. Check back soon.",
    not_public: "This one is for members. Ask a member to bring you.",
    not_open: "This gathering isn't taking answers. Pick another on the calendar.",
    started: "This one has already begun. Pick another on the calendar.",
    priced: "This one has a seat price. Create an account to come.",
    guests_off: "This one is for members. Ask a member to bring you.",
  },
};

/** A full stop after a time, unless the time already ends in one ("8:00 p. m." is a time that ends in a stop). */
const stop = (s: string): string => (s.endsWith(".") ? s : `${s}.`);

/** A name that starts a sentence: "the village" is "The village". */
const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The English kind names, lower-cased the way the answer has always put them in the middle of a sentence. */
const EN_KIND_LOWER: Record<KindKey, string> = { events: "gathering reminders", paths: "path emails", letters: "letters", notices: "your notifications by email" };

// needs-native-review: the one-click pages and the unsubscribe answer, 22 Dec 2026
const ES: PageWords = {
  lettersTitle: (v) => `Cartas de ${v}`, // needs-native-review
  lettersOffer: (v) => `Pulse el botón para empezar a recibir cartas de ${v}: noticias de la gente de aquí, enviadas solo a quienes las piden.`, // needs-native-review
  lettersStoppedAll: "Usted nos pidió detener todo correo a esta dirección. Empiece de nuevo su correo primero y después podrán llegar las cartas.", // needs-native-review
  lettersStoppedAllShort: "Usted nos pidió detener todo correo a esta dirección. Empiece de nuevo su correo primero.", // needs-native-review
  lettersOnTitle: (v) => `Usted recibe cartas de ${v}`, // needs-native-review
  lettersStopAnyTime: "Puede detenerlas cuando quiera, aquí o desde el enlace al pie de cada una.", // needs-native-review
  lettersStop: "Detener mis cartas", // needs-native-review
  lettersIgnore: "Si usted no pidió esto, cierre esta página. No pasa nada a menos que pulse.", // needs-native-review
  lettersYes: "Sí, envíenme cartas", // needs-native-review
  lettersNo: "No, gracias", // needs-native-review
  lettersOnDone: "Sus cartas están activadas", // needs-native-review
  lettersThanks: (v) => `Gracias. La próxima carta de ${v} le llegará.`, // needs-native-review
  lettersOffDone: "Sin cartas", // needs-native-review
  lettersOffNote: "Está bien. No le enviaremos cartas.", // needs-native-review
  yourEmailFrom: (v) => `Su correo de ${v}`, // es.po: "Your email from {village}"
  saved: "Guardado", // needs-native-review
  blocked: {
    // The five are es.po's own translations of shared/comms/preferences.ts's BLOCKED_WORDS (client/src/pages/EmailPages.tsx, BLOCKED_MSG).
    bounced: "El correo a esta dirección se detuvo porque los mensajes rebotaron. Pida a una persona de la aldea que lo reactive.",
    complained: "El correo a esta dirección se detuvo porque uno de nuestros correos se marcó como spam. Pida a una persona de la aldea que lo reactive si lo desea.",
    unsubscribed_all: "Usted nos pidió detener todo correo a esta dirección.",
    manual: "Una persona de la aldea detuvo el correo a esta dirección. Pídale que lo reactive si lo desea.",
    erased: "Esta dirección se borró de la aldea, así que no se le envía ningún correo.",
  },
  seatBackTitle: "Lugar devuelto", // needs-native-review
  titleWhen: (title, when) => stop(`${title}, el ${when}`), // needs-native-review
  whenAlone: (when) => upper(when), // needs-native-review
  whenSentence: (when) => stop(upper(when)), // needs-native-review
  seatBackNote: (title, when) => `Su lugar en ${title} (el ${when}) pasa a la siguiente persona en espera.`, // needs-native-review
  cancelledTitle: (title) => `${title} se canceló`, // needs-native-review
  cancelledNote: (when) => `${stop(`Estaba previsto para el ${when}`)} No hay nada que hacer.`, // needs-native-review
  endedTitle: (title) => `${title} ya terminó`, // needs-native-review
  endedNote: (when) => stop(`Fue el ${when}`), // needs-native-review
  noSeatTitle: "Sin lugar reservado", // needs-native-review
  noSeatNote: (title, when) => stop(`Usted no figura entre quienes asisten a ${title}, el ${when}`), // needs-native-review
  noSeatAdvice: "Si al final quiere asistir, diga que sí en el calendario.", // needs-native-review
  cantTitle: (title) => `¿No puede asistir a ${title}?`, // needs-native-review
  cantNote: "Devuelva su lugar y pasa a la siguiente persona en espera.", // needs-native-review
  cantGive: "Devolver mi lugar", // needs-native-review
  onListTitle: "Usted está en la lista", // needs-native-review
  onListNote: "¿Cambiaron sus planes? Devuelva su lugar abajo.", // needs-native-review
  onListGive: "Devolver mi lugar", // needs-native-review
  waitlistTitle: (place) => `Lista de espera: número ${place}`, // needs-native-review
  waitlistNote: "Le escribiremos en cuanto se libere un lugar.", // needs-native-review
  waitlistLeave: "Salir de la lista de espera", // needs-native-review
  linkExpiredTitle: "El enlace venció", // needs-native-review
  linkExpired: "Este enlace venció. Pídalo de nuevo en el calendario y le enviaremos uno nuevo.", // needs-native-review
  confirmTitle: (title) => `Confirme su lugar en ${title}`, // needs-native-review
  confirmNote: "¿Ya está lleno? Quedará en la lista de espera y le escribiremos cuando se libere un lugar.", // needs-native-review
  confirmPlace: "Confirmar mi lugar", // needs-native-review
  nothingToGive: "No hay nada que devolver", // needs-native-review
  placeGivenBack: "Lugar devuelto", // needs-native-review
  placeGoesOn: "Pasa a quien lleva más tiempo esperando.", // needs-native-review
  inTitle: "¡Ya tiene su lugar!", // needs-native-review
  seeYou: (title, when) => stop(`Nos vemos en ${title}, el ${when}`), // needs-native-review
  filledUp: (title) => `${title} se llenó, así que usted está en la lista de espera. Le escribiremos en cuanto se libere un lugar.`, // needs-native-review
  priced: "Este encuentro tiene un precio por lugar. Cree una cuenta para asistir.", // needs-native-review
  pricedMember: "Este encuentro tiene un precio por lugar. Abra el encuentro para verlo y tomar su lugar.", // needs-native-review
  pricedTitle: "Este encuentro tiene un precio", // needs-native-review
  seeGathering: "Ver el encuentro", // needs-native-review
  alreadyBegun: "Ya comenzó", // needs-native-review
  pickAnother: "Elija otro encuentro en el calendario.", // needs-native-review
  saveSeatTitle: (title) => `Guarde un lugar en ${title}`, // needs-native-review
  saveSeat: "Guárdenme un lugar", // needs-native-review
  hostSees: "La persona anfitriona ve su respuesta y su nombre.", // needs-native-review
  about: (title, when) => stop(`Sobre ${title}, el ${when}`), // needs-native-review
  youWrote: (answer) => `Usted escribió: ${answer}`, // needs-native-review
  yourAnswer: "Su respuesta", // es.po: "Your answer"
  yes: "Sí", // needs-native-review
  no: "No", // needs-native-review
  thanks: "¡Gracias!", // needs-native-review
  voteSetTitle: (title) => `El horario de ${title} ya está fijado`, // needs-native-review
  voteSet: "El horario ya está fijado.", // needs-native-review
  tally: (label, count, leading) =>
    count === 1
      ? leading
        ? `${label}: 1 persona puede asistir, va adelante.`
        : `${label}: 1 persona puede asistir.`
      : leading
        ? `${label}: ${count} personas pueden asistir, va adelante.`
        : `${label}: ${count} personas pueden asistir.`, // needs-native-review
  votePickTitle: "Elija los horarios a los que puede asistir", // needs-native-review
  voteIntro: (title) => `${title}. El horario con más elecciones pasa a ser el horario del encuentro.`, // needs-native-review
  voteYourPicks: (list) => `Sus elecciones: ${list}.`, // needs-native-review
  voteNoPicks: "Usted todavía no ha elegido ninguno.", // needs-native-review
  voteTakeBack: (label) => `Quitar ${label}`, // needs-native-review
  voteCanMake: (label) => `Puedo asistir: ${label}`, // needs-native-review
  voteSaved: "Elección guardada", // needs-native-review
  signInToAnswer: "Inicie sesión para responder a este encuentro.", // needs-native-review
  noticeConfirmFirst: "Primero le enviamos un correo para confirmar.", // needs-native-review
  noticeNotificationsInAccount: "Las notificaciones que llegan por correo se eligen en su cuenta.", // needs-native-review
  noticeStartedAgain: "El correo de la aldea puede volver a llegarle.", // needs-native-review
  noticeStoppedAll: "Listo. Solo seguirán llegando los correos que usted pide, como un enlace de contraseña.", // needs-native-review
  noticeStartFirst: "Usted nos pidió detener todo correo. Pulse Empezar de nuevo primero.", // needs-native-review
  noticePaused: (days) => `En pausa por ${days} días. Vuelve a empezar solo.`, // needs-native-review
  noticeResumed: "Su correo volvió a empezar.", // needs-native-review
  noticeLettersSent: "Le enviamos un correo. Pulse el botón que trae y sus cartas empiezan.", // needs-native-review
  theVillage: "la aldea", // needs-native-review
  unsubscribeEveryLabel: "Todos los correos", // needs-native-review
  unsubscribeHoldNothing: "Listo. No guardamos nada de esta dirección.", // needs-native-review
  unsubscribeDone: (kind, v) => {
    switch (kind) {
      case "all":
        return `Listo. ${upper(v)} solo le enviará los correos que usted pida, como un enlace de contraseña.`; // needs-native-review
      case "events":
        return `Listo. Usted no recibirá recordatorios de encuentros de ${v}.`; // needs-native-review
      case "paths":
        return `Listo. Usted no recibirá correos del camino de ${v}.`; // needs-native-review
      case "letters":
        return `Listo. Usted no recibirá cartas de ${v}.`; // needs-native-review
      case "notices":
        return `Listo. Usted no recibirá notificaciones por correo de ${v}.`; // needs-native-review
    }
  },
  kindLabel: { events: "Recordatorios de encuentros", paths: "Correos del camino", letters: "Cartas", notices: "Sus notificaciones por correo" }, // es.po's own
  guestRefusal: {
    not_found: "Este encuentro no está en el calendario. Elija otro allí.", // needs-native-review
    not_a_gathering: "Esto no es un encuentro. Elija uno del calendario.", // needs-native-review
    comms_closed: "Todavía no se admiten invitados aquí. Pida a un miembro que le invite.", // needs-native-review
    calendar_closed: "Este calendario es para miembros. Pida a un miembro que le invite.", // needs-native-review
    rsvp_closed: "Las respuestas están cerradas por ahora. Vuelva a mirar pronto.", // needs-native-review
    not_public: "Este encuentro es para miembros. Pida a un miembro que le invite.", // needs-native-review
    not_open: "Este encuentro no admite respuestas. Elija otro en el calendario.", // needs-native-review
    started: "Este encuentro ya comenzó. Elija otro en el calendario.", // needs-native-review
    priced: "Este encuentro tiene un precio por lugar. Cree una cuenta para asistir.", // needs-native-review
    guests_off: "Este encuentro es para miembros. Pida a un miembro que le invite.", // needs-native-review
  },
};

/** One typed pair: a language with a missing sentence is a type error. */
export const PAGE_WORDS: Record<MailLanguage, PageWords> = { en: EN, es: ES };

/** The locale a page's dates are written in. */
export const localeOf = (lang: MailLanguage | null | undefined): string => (lang === "es" ? "es" : "en-US");

/** The words for a language; English for anything but Spanish. */
export const pageWords = (lang: MailLanguage | null | undefined): PageWords => (lang === "es" ? ES : EN);

/**
 * When an evening meets, in the page's language, the way the emails write it: the English is `gatheringWhen`'s as it always was, the Spanish
 * is the same facts in Spanish (shared/comms/mergeFields.ts writes both from numbers and word tables, so it never depends on the machine's ICU).
 * An all-day gathering is the day alone.
 */
export function whenIn(lang: MailLanguage | null | undefined, startsAt: Date, villageZone: string, readerZone: string | null, allDay = false): string {
  const locale = localeOf(lang);
  if (allDay) return locale === "es" ? gatheringDay(startsAt, villageZone, "es") : (gatheringWhen(startsAt, villageZone, readerZone).when.split(" at ")[0] ?? "");
  return gatheringWhen(startsAt, villageZone, readerZone, locale).when;
}
