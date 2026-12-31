/**
 * WHAT THE TRACK SAYS: who acts next on an application, and what happens next, one table a language (23 Dec 2026). `trackOf`
 * and `memberTrackOf` (shared/applicantOnboarding.ts) choose the line; the words are here.
 *
 * ON THE SERVER ONLY. The page draws the two lines as they are served, so a member's browser never downloads forty sentences
 * to read one of them. The server says them in the reader's language (`readerLocale`), as it does the investor page's words
 * (server/lib/investorPageWords.ts). The board and every letter to the team stay English, which is the default.
 *
 * A name in a sentence is a role, a circle or a welcomer, as the village wrote it. `talk` is which conversation, by its place.
 */
import { START_RULE_WORDS } from "./startDay";

export type TrackLang = "en" | "es";
export type Talk = "first" | "next" | "final";

const WRITE_UP = "write the notes and the scorecard";
const talkEn = (t: Talk) => `${t} conversation`;

const EN = {
  // ── Who ──
  /** The power that places people in roles, said the same way everywhere it stands for a role nobody named. */
  placers: "the holders of the power to place people in roles",
  applicant: "The applicant",
  applicantAnd: (who: string) => `The applicant, and ${who}`,
  nobody: "Nobody. The decision is made.",
  owners: "The follow-up owners",
  ownersBeside: (role: string) => `${role} and the other follow-up owners`,
  andTalks: (who: string) => `${who}, and the conversation roles`,
  accepters: "The people who accept this proposal",
  /** The circle, at the start of a sentence and inside one. */
  circle: (name: string | null) => (name ? `The ${name}` : "The anchor circle"),
  circleIn: (name: string | null) => (name ? `the ${name}` : "the anchor circle"),
  // ── The conversation in play, by whose turn it is ──
  unheld: (t: Talk, role: string | null) =>
    `Nobody holds ${role ?? "the role this conversation is with"} right now, so nobody can hold the ${talkEn(t)}. Seat somebody in it, or move the application on, done offline, from its card.`,
  /** `through`: the role that can write to the applicant from here, when it is not the reader's own. */
  writes: (t: Talk, through: string | null) =>
    `The applicant is waiting for times to talk, because the ${talkEn(t)} has no booking link. ${through ? `Give your times to ${through}, who can write to them,` : "Write to them with times from their card at the Gate,"} or add your booking link in your profile settings so they can pick one. Then hold it, and ${WRITE_UP}.`,
  opens: (t: Talk) => `Nothing is booked before this role's review opens. The ${talkEn(t)} follows then: hold it, and ${WRITE_UP}.`,
  ahead: (t: Talk) => `The ${talkEn(t)} is booked. Hold it, then ${WRITE_UP}.`,
  held: (t: Talk) => `The time booked for the ${talkEn(t)} has passed. Write the notes and the scorecard, or set a new time if you have not talked yet.`,
  books: (t: Talk) =>
    `The applicant books the ${talkEn(t)}${t === "first" ? ", which is part of our review" : t === "final" ? ", a chance for them to connect with the source of this village" : ""}. Hold it, then ${WRITE_UP}.`,
  // ── What happens next, stage by stage ──
  welcome: "Welcome them on their start day and be their buddy for the first week, unless the adoption named another buddy. Their first-week steps are on their profile.",
  theyStart: (weekday: string, day: string, rule: string, buddy: string | null) => `They start ${weekday} ${day}: ${rule}.${buddy ? ` Their buddy is ${buddy}.` : ""}`,
  startRule: START_RULE_WORDS,
  nothingLeft: "Nothing is left to do here.",
  notShortlisted: "Not shortlisted. Send the decline with its letter, or reopen by talking it through with the team.",
  review: "Read the application, then invite the applicant to the conversations or send the not-invited letter.",
  firstReply: "Send the applicant a first reply.",
  /** Before the role's review opens: what is theirs to do, and that it is not due. */
  notOpenYet: (next: string) => `This role's review has not opened yet, and nothing is booked before it does. ${next}`,
  shortlistInvited: "Shortlist this application, or say it is not shortlisted. Shortlisting begins References and proposal.",
  shortlist: "Shortlist this application, or say it is not shortlisted. Shortlisting opens the first conversation to book.",
  readyForFinal: "The references are followed up and the conversations written up. When the applicant is ready, move the application to the final conversation. They keep refining their proposal.",
  finalNoRole: "No role is named for the final call. A founder names it in the village's settings.",
  askReferences: (andBook: boolean) => `Ask the applicant for references. The letter goes in their language. They refine their proposal ${andBook ? "and book the next conversation meanwhile" : "meanwhile"}.`,
  addReferences: (andBook: boolean) => `The applicant adds their references${andBook ? ", refines their proposal and books the next conversation" : " and refines their proposal"}, from their status page.`,
  followUp: "Each owner follows up with their reference and writes notes.",
  booksMeanwhile: "The applicant books the next conversation meanwhile.",
  goesAlongside: "The next conversation goes on alongside.",
  sendToCircle: (circle: string, welcomer: string | null, deciders: string) =>
    `The final conversation is written up. The applicant refines their proposal, then sends it to ${circle}. ${welcomer ?? "Ops"} or ${deciders} may send it on from here. It is fixed from that moment.`,
  holdFinal: `Hold the final conversation, a chance for the applicant to connect with the source of this village, then ${WRITE_UP}. The applicant keeps refining their proposal.`,
  offline: "The steps before were done offline. Accept or decline the proposal on its page; the decision letter goes as always.",
  offerWaits: (circle: string) => `The applicant answers our counter-offer on their page. ${circle} reads their answers next.`,
  consented: "The circle consented. Accept the proposal, and the letter with their next steps goes to them.",
  objected: "Somebody in the circle objected. Read why on the proposal's page, then counter the proposal or talk it through before you decide.",
  lapsed: "The circle's two business days passed with no answer. Accept the proposal, counter it, or talk it through with the circle first.",
  noOtherHolders: "There is nobody else in the circle to ask. Accept the proposal, counter it or decline it.",
  circleReads: (circle: string) =>
    `${circle} accepts the proposal as it is, or counters it. Counter until both sides agree, then accept it. A placer presses accept or counter on the circle's behalf.`,
  // ── A member's first role ──
  memberAdds: "The member adds their references on their application's page.",
  memberAsk: "Ask the member for references. This is their first long-term role.",
  memberDecide: "Read the follow-up notes, then accept or decline the proposal on this page.",
};

export type TrackSays = typeof EN;

const TALK_ES: Record<Talk, string> = { first: "la primera conversación", next: "la siguiente conversación", final: "la conversación final" };
const TALK_ES_AT_START: Record<Talk, string> = { first: "La primera conversación", next: "La siguiente conversación", final: "La conversación final" };
const WRITE_UP_ES = "escriba las notas y la ficha de evaluación";

/** "Welcome Steward o Steward Circle", and "u Operations": Spanish says "u" before an "o" sound, and "e" before an "i", as its own list joiner knows. */
export const oneOfEs = (names: readonly string[]): string => new Intl.ListFormat("es", { type: "disjunction" }).format(names);

/** needs-native-review: 23 Dec 2026, the whole table; usted, plain Costa Rican Spanish. */
const ES: TrackSays = {
  placers: "quienes tienen el poder de asignar personas a roles",
  applicant: "La persona solicitante",
  applicantAnd: (who) => new Intl.ListFormat("es", { type: "conjunction" }).format(["La persona solicitante", who]),
  nobody: "Nadie. La decisión está tomada.",
  owners: "Quienes dan seguimiento a las referencias",
  ownersBeside: (role) => `${role} y las demás personas que dan seguimiento`,
  andTalks: (who) => `${who}, y los roles de las conversaciones`,
  accepters: "Quienes aceptan esta propuesta",
  circle: (name) => name ?? "El círculo ancla",
  circleIn: (name) => name ?? "el círculo ancla",
  unheld: (t, role) =>
    `Nadie ocupa ${role ?? "el rol con el que es esta conversación"} en este momento, así que nadie puede tener ${TALK_ES[t]}. Asigne a alguien a ese rol, o avance la propuesta, hecho fuera de línea, desde su tarjeta.`,
  writes: (t, through) =>
    `La persona solicitante espera horarios para conversar, porque ${TALK_ES[t]} no tiene enlace para reservar. ${through ? `Dé sus horarios a ${through}, que puede escribirle,` : "Escríbale con horarios desde su tarjeta en el Portal,"} o agregue su enlace de reservas en los ajustes de su perfil para que elija uno. Después converse con la persona y ${WRITE_UP_ES}.`,
  opens: (t) => `No se reserva nada antes de que abra la revisión de este rol. Entonces sigue ${TALK_ES[t]}: converse con la persona y ${WRITE_UP_ES}.`,
  ahead: (t) => `${TALK_ES_AT_START[t]} ya está reservada. Converse con la persona y luego ${WRITE_UP_ES}.`,
  held: (t) => `Ya pasó la hora reservada para ${TALK_ES[t]}. Escriba las notas y la ficha de evaluación, o fije otra hora si todavía no han conversado.`,
  books: (t) =>
    `La persona solicitante reserva ${TALK_ES[t]}${t === "first" ? ", que es parte de nuestra revisión" : t === "final" ? ", una oportunidad para conectar con el origen de esta aldea" : ""}. Converse con ella y luego ${WRITE_UP_ES}.`,
  welcome: "Dele la bienvenida el día en que empieza y acompáñele durante la primera semana, salvo que al aceptar la propuesta se haya elegido a otra persona para hacerlo. Los pasos de esa semana están en su perfil.",
  theyStart: (weekday, day, rule, buddy) => `Empieza el ${weekday} ${day}: ${rule}.${buddy ? ` Le acompaña ${buddy}.` : ""}`,
  startRule: {
    next_season: (allHands) => `el primer ${allHands} desde que empieza la próxima temporada`,
    start_now: () => "el día en que se aceptó la propuesta, porque Ops eligió empezar ya",
    no_season: (allHands) => `el primer ${allHands} después de la aceptación, porque no hay una próxima temporada fijada`,
  },
  nothingLeft: "No queda nada por hacer aquí.",
  notShortlisted: "No quedó en la preselección. Envíe la respuesta negativa con su carta, o vuelva a abrirla después de conversarlo con el equipo.",
  review: "Lea la propuesta y luego invite a la persona a las conversaciones, o envíe la carta de no invitación.",
  firstReply: "Envíe una primera respuesta a la persona solicitante.",
  notOpenYet: (next) => `La revisión de este rol todavía no ha abierto, y no se reserva nada antes de que abra. ${next}`,
  shortlistInvited: "Preseleccione esta propuesta, o indique que no queda en la preselección. Al preseleccionarla empieza Referencias y propuesta.",
  shortlist: "Preseleccione esta propuesta, o indique que no queda en la preselección. Al preseleccionarla se puede reservar la primera conversación.",
  readyForFinal: "Las referencias tienen seguimiento y las conversaciones están escritas. Cuando la persona solicitante esté lista, avance su propuesta a la conversación final. Mientras tanto, la persona la sigue afinando.",
  finalNoRole: "Ningún rol está nombrado para la decisión final. Una persona fundadora lo nombra en los ajustes de la aldea.",
  askReferences: (andBook) => `Pida referencias a la persona solicitante. La carta va en su idioma. Mientras tanto afina su propuesta${andBook ? " y reserva la siguiente conversación" : ""}.`,
  addReferences: (andBook) => `La persona solicitante agrega sus referencias${andBook ? ", afina su propuesta y reserva la siguiente conversación" : " y afina su propuesta"}, desde su página de estado.`,
  followUp: "Cada persona da seguimiento a la referencia que tomó y escribe sus notas.",
  booksMeanwhile: "Mientras tanto, la persona solicitante reserva la siguiente conversación.",
  goesAlongside: "La siguiente conversación avanza al mismo tiempo.",
  sendToCircle: (circle, welcomer, deciders) =>
    `La conversación final ya está escrita. La persona solicitante afina su propuesta y luego la envía a ${circle}. ${oneOfEs([welcomer ?? "Ops", deciders])} también pueden enviarla desde aquí. Desde ese momento queda fija.`.replace(" a el círculo", " al círculo"),
  holdFinal: `Tenga la conversación final, una oportunidad para que la persona solicitante conecte con el origen de esta aldea, y luego ${WRITE_UP_ES}. La persona sigue afinando su propuesta.`,
  offline: "Los pasos anteriores se hicieron fuera de línea. Acepte o decline la propuesta en su página; la carta de la decisión sale como siempre.",
  offerWaits: (circle) => `La persona solicitante responde a nuestra contraoferta en su página. Después, ${circle.replace(/^El círculo ancla$/, "el círculo ancla")} lee sus respuestas.`,
  consented: "El círculo dio su consentimiento. Acepte la propuesta, y sale la carta con los próximos pasos de la persona.",
  objected: "Alguien del círculo objetó. Lea por qué en la página de la propuesta, y luego haga una contraoferta o converse el tema antes de decidir.",
  lapsed: "Pasaron los dos días hábiles del círculo sin respuesta. Acepte la propuesta, haga una contraoferta, o converse antes con el círculo.",
  noOtherHolders: "No hay nadie más en el círculo a quien preguntar. Acepte la propuesta, haga una contraoferta o declínela.",
  circleReads: (circle) =>
    `${circle} acepta la propuesta tal como está, o hace una contraoferta. Se responde con contraofertas hasta que ambas partes estén de acuerdo, y entonces se acepta. Quien asigna personas a roles presiona aceptar o contraofertar en nombre del círculo.`,
  memberAdds: "El miembro agrega sus referencias en la página de su propuesta.",
  memberAsk: "Pida referencias al miembro. Este es su primer rol de largo plazo.",
  memberDecide: "Lea las notas de seguimiento, y luego acepte o decline la propuesta en esta página.",
};

export const TRACK_SAYS: Record<TrackLang, TrackSays> = { en: EN, es: ES };
