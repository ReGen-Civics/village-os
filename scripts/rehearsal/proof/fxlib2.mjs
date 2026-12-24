// shared/applyLimits.ts
var VOICE_BOX_FLOOR = 7500;
var voiceBox = (old) => Math.max(old * 3, VOICE_BOX_FLOOR);
var TAKE_MAX_SECONDS = 5 * 60;
var TAKES_MAX = 6;
var CLIPS_PER_ANSWER = TAKES_MAX;
var CLIP_MAX_BYTES = 12 * 1024 * 1024;
var FILES_MAX = 6;
var FILE_MAX_BYTES = 30 * 1024 * 1024;
var PROPOSAL_JSON_MAX_BYTES = 9 * 1024 * 1024;
var UPLOAD_ENVELOPE_BYTES = PROPOSAL_JSON_MAX_BYTES + 1024 * 1024;
var OPEN_UPLOAD_DISK_RESERVE_BYTES = 512 * 1024 * 1024;
var HOST_BODY_UPLOAD_MS = 5 * 6e4;
var PART_KEPT_MS = 6 * 60 * 6e4;
var APPLY_TEXT = {
  /** "Why you, and why now" (was 4000 in 1.3.30, 1200 before). */
  why: 8e3,
  /** "Start a conversation": a few lines on why (the lead, 20 Nov 2026), the two-minute way in. */
  conversationWhy: 1500,
  /** What they bring to one role (was 600). */
  roleNote: 1800,
  /** Their aim in this role (was 300; voice). */
  aim: voiceBox(300),
  /** Human Design or Gene Keys (was 300; voice). */
  selfKnowledge: voiceBox(300),
  /** Where they are based (was 120; voice). */
  based: voiceBox(120),
  /** Languages they work in (was 160; voice). */
  languages: voiceBox(160),
  /** Their story with us (was 400; voice). */
  story: voiceBox(400),
  /** A reference's name (was 80), how they know them (was 160; voice), a way to reach them (was 120). */
  referenceName: 240,
  referenceHow: voiceBox(160),
  referenceContact: 360,
  /** A link's label (was 80) and address (was 500), a file's name (was 120). */
  linkLabel: 240,
  linkUrl: 1500,
  fileName: 360,
  /** A value item: what it brings (was 160; voice), how we will know it is done (was 200; voice), its other lines (was 300). */
  goalTitle: voiceBox(160),
  goalDoneWhen: voiceBox(200),
  goalText: 900,
  /** The role card's lines: an outcome (was 200), a target (was 120), how it serves (was 200), the terms note (was 600). */
  cardMoveText: 600,
  cardTarget: 360,
  cardHow: 600,
  cardTermsNote: 1800,
  /** A note on one of the terms (was 300; voice, a clip beside each). */
  termNote: voiceBox(300),
  /** A decider's wording for a term in a counter-offer (was 600). */
  offerWord: 1800,
  /** Why this price (was 600). */
  priceWhy: 1800,
  /** A suggestion for the role card (was 600; voice). */
  suggestion: voiceBox(600),
  /** A member's own words on a seat application (was 4000 in 1.3.30): never shorter than `why`, which it carries. */
  memberWords: 12e3,
  /** A member application's aim and goal lines (were 300), and its terms note (was 600). */
  memberAim: 900,
  memberGoal: 900,
  memberTermsNote: 1800,
  /** References given on the status page: name (was 80), contact (was 120), how (was 300), why an ally (was 400). */
  statusRefName: 240,
  statusRefContact: 360,
  statusRefHow: 900,
  statusRefAlly: 1200,
  /**
   * "What we heard, in your words", across every take: sized for six 7-minute takes of talking (6 x 7 x 1,050 =
   * 44,100), rounded up (was 24,000 for three takes, and 12,000 before that). Six 5-minute takes (28 Nov 2026) are
   * 31,500, and the box keeps its room: the applicant can type in it too, and a shorter cap would refuse words.
   */
  heard: 45e3,
  /** The words a transcription service sends back for one take: a 5-minute take is about 5,250, and never under the why's 8,000 (was 6000). */
  transcribed: 9e3,
  /** An AI transcript kept with a sent recording (was 6000). */
  written: 18e3,
  /** The words kept with one clip: at least the longest answer it writes into, and a 5-minute clip's 5,250 (was 4000). */
  clipWords: 12e3,
  /** What of the heard words goes to the AI guide for "Draft my answers" (was 8000). */
  draftInput: 24e3,
  /**
   * Each answer on the quest proposal (/propose-quest), all of them boxes you can speak into: none had a limit on the
   * page before, and the server's summary of a proposal reads 8,000 of the first (server/lib/publicForms.ts).
   */
  questProse: 8e3,
  /** One "get to know us" way, as the village writes it and the applicant's tick keeps it (was 160). */
  knowUsText: 480
};
var APPLY_COUNTS = {
  /** The "get to know us" ways a village lists and an applicant ticks (was 8). */
  knowUs: 24,
  /** Value items for one role (was 8). */
  goalsPerRole: 24,
  /**
   * References on the form: 6, doubled from 3 by the lead (19 Nov 2026). The background-check rule asks for none of
   * a count: a check runs when every reference is left blank (shared/proposalAbout.ts `checkNeeded`), so one to six
   * references stands in for it, and the copy says "up to six" and "leave them all blank". When any are given, at
   * least `referencesMin`.
   */
  references: 6,
  /**
   * The fewest references a person gives when they give any (the lead, 19 Nov 2026: "at least 2, we prefer 3"), on
   * the form, the status page and a member's own application alike. None at all stays the background-check path.
   */
  referencesMin: 2,
  /** How many the village prefers, said beside the minimum. */
  referencesPreferred: 3,
  /** Links to their work (was 5). */
  links: 15,
  /** Suggestions for the role card, across the roles (was 30). */
  suggestions: 90,
  /** Outcomes a role card names (was 3) and season goals it serves (was 3). */
  cardMoves: 9,
  cardServes: 9,
  /** Revisions of one counter-offer (was 50). */
  offerRevisions: 150,
  /** References given on the status page, or on a member's own application page: 10, doubled from 5 by the lead (19 Nov 2026). */
  statusReferences: 10,
  /** A member application's goals (was 9) and usual times (was 6). */
  memberGoals: 27,
  memberWindows: 18
};
var VILLAGE_WORDS = {
  note: 3600,
  knowUsLines: APPLY_COUNTS.knowUs,
  knowUsText: APPLY_TEXT.knowUsText,
  lines: 36,
  lineEach: 900
};
var VILLAGE_LINE_KEYS = {
  "org.founding_know_us": { lines: VILLAGE_WORDS.knowUsLines, each: VILLAGE_WORDS.knowUsText },
  "org.founding_first_conversations": { lines: VILLAGE_WORDS.lines, each: VILLAGE_WORDS.lineEach }
};

// shared/startDay.ts
var START_RULE_WORDS = {
  next_season: (w) => `the first ${w} on or after the next season begins`,
  start_now: () => "the day they were adopted, because Ops chose to start now",
  no_season: (w) => `the first ${w} after acceptance, because no next season is set`
};

// shared/trackSays.ts
var WRITE_UP = "write the notes and the scorecard";
var talkEn = (t) => `${t} conversation`;
var EN = {
  // ── Who ──
  or: "or",
  /** The power that places people in roles, said the same way everywhere it stands for a role nobody named. */
  placers: "the holders of the power to place people in roles",
  applicant: "The applicant",
  applicantAnd: (who) => `The applicant, and ${who}`,
  nobody: "Nobody. The decision is made.",
  owners: "The follow-up owners",
  ownersBeside: (role) => `${role} and the other follow-up owners`,
  andTalks: (who) => `${who}, and the conversation roles`,
  accepters: "The people who accept this proposal",
  /** The circle, at the start of a sentence and inside one. */
  circle: (name) => name ? `The ${name}` : "The anchor circle",
  circleIn: (name) => name ? `the ${name}` : "the anchor circle",
  // ── The conversation in play, by whose turn it is ──
  unheld: (t, role) => `Nobody holds ${role ?? "the role this conversation is with"} right now, so nobody can hold the ${talkEn(t)}. Seat somebody in it, or move the application on, done offline, from its card.`,
  /** `through`: the role that can write to the applicant from here, when it is not the reader's own. */
  writes: (t, through) => `The applicant is waiting for times to talk, because the ${talkEn(t)} has no booking link. ${through ? `Give your times to ${through}, who can write to them,` : "Write to them with times from their card at the Gate,"} or add your booking link in your profile settings so they can pick one. Then hold it, and ${WRITE_UP}.`,
  opens: (t) => `Nothing is booked before this role's review opens. The ${talkEn(t)} follows then: hold it, and ${WRITE_UP}.`,
  ahead: (t) => `The ${talkEn(t)} is booked. Hold it, then ${WRITE_UP}.`,
  held: (t) => `The time booked for the ${talkEn(t)} has passed. Write the notes and the scorecard, or set a new time if you have not talked yet.`,
  books: (t) => `The applicant books the ${talkEn(t)}${t === "first" ? ", which is part of our review" : t === "final" ? ", a chance for them to connect with the source of this village" : ""}. Hold it, then ${WRITE_UP}.`,
  // ── What happens next, stage by stage ──
  welcome: "Welcome them on their start day and be their buddy for the first week, unless the adoption named another buddy. Their first-week steps are on their profile.",
  theyStart: (weekday, day, rule, buddy) => `They start ${weekday} ${day}: ${rule}.${buddy ? ` Their buddy is ${buddy}.` : ""}`,
  startRule: START_RULE_WORDS,
  nothingLeft: "Nothing is left to do here.",
  notShortlisted: "Not shortlisted. Send the decline with its letter, or reopen by talking it through with the team.",
  review: "Read the application, then invite the applicant to the conversations or send the not-invited letter.",
  firstReply: "Send the applicant a first reply.",
  /** Before the role's review opens: what is theirs to do, and that it is not due. */
  notOpenYet: (next) => `This role's review has not opened yet, and nothing is booked before it does. ${next}`,
  shortlistInvited: "Shortlist this application, or say it is not shortlisted. Shortlisting begins References and proposal.",
  shortlist: "Shortlist this application, or say it is not shortlisted. Shortlisting opens the first conversation to book.",
  readyForFinal: "The references are followed up and the conversations written up. When the applicant is ready, move the application to the final conversation. They keep refining their proposal.",
  finalNoRole: "No role is named for the final call. A founder names it in the village's settings.",
  askReferences: (andBook) => `Ask the applicant for references. The letter goes in their language. They refine their proposal ${andBook ? "and book the next conversation meanwhile" : "meanwhile"}.`,
  addReferences: (andBook) => `The applicant adds their references${andBook ? ", refines their proposal and books the next conversation" : " and refines their proposal"}, from their status page.`,
  followUp: "Each owner follows up with their reference and writes notes.",
  booksMeanwhile: "The applicant books the next conversation meanwhile.",
  goesAlongside: "The next conversation goes on alongside.",
  sendToCircle: (circle, welcomer, deciders) => `The final conversation is written up. The applicant refines their proposal, then sends it to ${circle}. ${welcomer ?? "Ops"} or ${deciders} may send it on from here. It is fixed from that moment.`,
  holdFinal: `Hold the final conversation, a chance for the applicant to connect with the source of this village, then ${WRITE_UP}. The applicant keeps refining their proposal.`,
  offline: "The steps before were done offline. Accept or decline the proposal on its page; the decision letter goes as always.",
  offerWaits: (circle) => `The applicant answers our counter-offer on their page. ${circle} reads their answers next.`,
  consented: "The circle consented. Accept the proposal, and the letter with their next steps goes to them.",
  objected: "Somebody in the circle objected. Read why on the proposal's page, then counter the proposal or talk it through before you decide.",
  lapsed: "The circle's two business days passed with no answer. Accept the proposal, counter it, or talk it through with the circle first.",
  noOtherHolders: "There is nobody else in the circle to ask. Accept the proposal, counter it or decline it.",
  circleReads: (circle) => `${circle} accepts the proposal as it is, or counters it. Counter until both sides agree, then accept it. A placer presses accept or counter on the circle's behalf.`,
  // ── A member's first role ──
  memberAdds: "The member adds their references on their application's page.",
  memberAsk: "Ask the member for references. This is their first long-term role.",
  memberDecide: "Read the follow-up notes, then accept or decline the proposal on this page."
};
var TALK_ES = { first: "la primera conversaci\xF3n", next: "la siguiente conversaci\xF3n", final: "la conversaci\xF3n final" };
var TALK_ES_AT_START = { first: "La primera conversaci\xF3n", next: "La siguiente conversaci\xF3n", final: "La conversaci\xF3n final" };
var WRITE_UP_ES = "escriba las notas y la ficha de evaluaci\xF3n";
var ES = {
  or: "o",
  placers: "quienes tienen el poder de asignar personas a roles",
  applicant: "La persona solicitante",
  applicantAnd: (who) => `La persona solicitante y ${who}`,
  nobody: "Nadie. La decisi\xF3n est\xE1 tomada.",
  owners: "Quienes dan seguimiento a las referencias",
  ownersBeside: (role) => `${role} y las dem\xE1s personas que dan seguimiento`,
  andTalks: (who) => `${who}, y los roles de las conversaciones`,
  accepters: "Quienes aceptan esta propuesta",
  circle: (name) => name ?? "El c\xEDrculo ancla",
  circleIn: (name) => name ?? "el c\xEDrculo ancla",
  unheld: (t, role) => `Nadie ocupa ${role ?? "el rol con el que es esta conversaci\xF3n"} en este momento, as\xED que nadie puede tener ${TALK_ES[t]}. Asigne a alguien a ese rol, o avance la solicitud, hecho fuera de l\xEDnea, desde su tarjeta.`,
  writes: (t, through) => `La persona solicitante espera horarios para conversar, porque ${TALK_ES[t]} no tiene enlace para reservar. ${through ? `D\xE9 sus horarios a ${through}, que puede escribirle,` : "Escr\xEDbale con horarios desde su tarjeta en el Portal,"} o agregue su enlace de reservas en los ajustes de su perfil para que elija uno. Despu\xE9s converse con la persona y ${WRITE_UP_ES}.`,
  opens: (t) => `No se reserva nada antes de que abra la revisi\xF3n de este rol. Entonces sigue ${TALK_ES[t]}: converse con la persona y ${WRITE_UP_ES}.`,
  ahead: (t) => `${TALK_ES_AT_START[t]} ya est\xE1 reservada. Converse con la persona y luego ${WRITE_UP_ES}.`,
  held: (t) => `Ya pas\xF3 la hora reservada para ${TALK_ES[t]}. Escriba las notas y la ficha de evaluaci\xF3n, o fije otra hora si todav\xEDa no han conversado.`,
  books: (t) => `La persona solicitante reserva ${TALK_ES[t]}${t === "first" ? ", que es parte de nuestra revisi\xF3n" : t === "final" ? ", una oportunidad para conectar con el origen de esta aldea" : ""}. Converse con ella y luego ${WRITE_UP_ES}.`,
  welcome: "Dele la bienvenida el d\xEDa en que empieza y acomp\xE1\xF1ele durante la primera semana, salvo que al aceptar la propuesta se haya elegido a otra persona para hacerlo. Los pasos de esa semana est\xE1n en su perfil.",
  theyStart: (weekday, day, rule, buddy) => `Empieza el ${weekday} ${day}: ${rule}.${buddy ? ` Le acompa\xF1a ${buddy}.` : ""}`,
  startRule: {
    next_season: (allHands) => `el primer ${allHands} desde que empieza la pr\xF3xima temporada`,
    start_now: () => "el d\xEDa en que se acept\xF3 la propuesta, porque Ops eligi\xF3 empezar ya",
    no_season: (allHands) => `el primer ${allHands} despu\xE9s de la aceptaci\xF3n, porque no hay una pr\xF3xima temporada fijada`
  },
  nothingLeft: "No queda nada por hacer aqu\xED.",
  notShortlisted: "No qued\xF3 en la preselecci\xF3n. Env\xEDe la respuesta negativa con su carta, o vuelva a abrirla despu\xE9s de conversarlo con el equipo.",
  review: "Lea la solicitud y luego invite a la persona a las conversaciones, o env\xEDe la carta de no invitaci\xF3n.",
  firstReply: "Env\xEDe una primera respuesta a la persona solicitante.",
  notOpenYet: (next) => `La revisi\xF3n de este rol todav\xEDa no ha abierto, y no se reserva nada antes de que abra. ${next}`,
  shortlistInvited: "Preseleccione esta solicitud, o indique que no queda en la preselecci\xF3n. Al preseleccionarla empieza Referencias y propuesta.",
  shortlist: "Preseleccione esta solicitud, o indique que no queda en la preselecci\xF3n. Al preseleccionarla se puede reservar la primera conversaci\xF3n.",
  readyForFinal: "Las referencias tienen seguimiento y las conversaciones est\xE1n escritas. Cuando la persona solicitante est\xE9 lista, avance la solicitud a la conversaci\xF3n final. Mientras tanto sigue afinando su propuesta.",
  finalNoRole: "Ning\xFAn rol est\xE1 nombrado para la decisi\xF3n final. Una persona fundadora lo nombra en los ajustes de la aldea.",
  askReferences: (andBook) => `Pida referencias a la persona solicitante. La carta va en su idioma. Mientras tanto afina su propuesta${andBook ? " y reserva la siguiente conversaci\xF3n" : ""}.`,
  addReferences: (andBook) => `La persona solicitante agrega sus referencias${andBook ? ", afina su propuesta y reserva la siguiente conversaci\xF3n" : " y afina su propuesta"}, desde su p\xE1gina de estado.`,
  followUp: "Cada persona da seguimiento a la referencia que tom\xF3 y escribe sus notas.",
  booksMeanwhile: "Mientras tanto, la persona solicitante reserva la siguiente conversaci\xF3n.",
  goesAlongside: "La siguiente conversaci\xF3n avanza al mismo tiempo.",
  sendToCircle: (circle, welcomer, deciders) => `La conversaci\xF3n final ya est\xE1 escrita. La persona solicitante afina su propuesta y luego la env\xEDa a ${circle}. ${welcomer ?? "Ops"} o ${deciders} tambi\xE9n pueden enviarla desde aqu\xED. Desde ese momento queda fija.`.replace(" a el c\xEDrculo", " al c\xEDrculo"),
  holdFinal: `Tenga la conversaci\xF3n final, una oportunidad para que la persona solicitante conecte con el origen de esta aldea, y luego ${WRITE_UP_ES}. La persona sigue afinando su propuesta.`,
  offline: "Los pasos anteriores se hicieron fuera de l\xEDnea. Acepte o decline la propuesta en su p\xE1gina; la carta de la decisi\xF3n sale como siempre.",
  offerWaits: (circle) => `La persona solicitante responde a nuestra contraoferta en su p\xE1gina. Despu\xE9s, ${circle.replace(/^El círculo ancla$/, "el c\xEDrculo ancla")} lee sus respuestas.`,
  consented: "El c\xEDrculo dio su consentimiento. Acepte la propuesta, y sale la carta con los pr\xF3ximos pasos de la persona.",
  objected: "Alguien del c\xEDrculo objet\xF3. Lea por qu\xE9 en la p\xE1gina de la propuesta, y luego haga una contraoferta o converse el tema antes de decidir.",
  lapsed: "Pasaron los dos d\xEDas h\xE1biles del c\xEDrculo sin respuesta. Acepte la propuesta, haga una contraoferta, o converse antes con el c\xEDrculo.",
  noOtherHolders: "No hay nadie m\xE1s en el c\xEDrculo a quien preguntar. Acepte la propuesta, haga una contraoferta o decl\xEDnela.",
  circleReads: (circle) => `${circle} acepta la propuesta tal como est\xE1, o hace una contraoferta. Se responde con contraofertas hasta que ambas partes est\xE9n de acuerdo, y entonces se acepta. Quien asigna personas a roles presiona aceptar o contraofertar en nombre del c\xEDrculo.`,
  memberAdds: "El miembro agrega sus referencias en la p\xE1gina de su solicitud.",
  memberAsk: "Pida referencias al miembro. Este es su primer rol de largo plazo.",
  memberDecide: "Lea las notas de seguimiento, y luego acepte o decline la propuesta en esta p\xE1gina."
};
var TRACK_SAYS = { en: EN, es: ES };

// shared/applicantOnboarding.ts
var ONBOARDING_REFERENCES_MAX = APPLY_COUNTS.statusReferences;
var ONBOARDING_REFERENCES_MIN = APPLY_COUNTS.referencesMin;
var REF_NAME_MAX = APPLY_TEXT.statusRefName;
var REF_CONTACT_MAX = APPLY_TEXT.statusRefContact;
var REF_HOW_MAX = APPLY_TEXT.statusRefHow;
var REF_ALLY_MAX = APPLY_TEXT.statusRefAlly;
var TRACK = ["received", "review", "references", "final_interview", "agreement", "start"];
var TRACK_WORDS = {
  received: "Received",
  review: "Our review",
  references: "References and proposal",
  final_interview: "Final conversation",
  agreement: "Agreement",
  start: "Start"
};
function mayGoToCircle(f) {
  if (f.decided || (f.sentToCircle ?? false) || f.jumpedTo === "agreement") return false;
  const finals = f.interviews.filter((i) => i.final);
  if (finals.length) return finals.every((i) => done(i.state));
  if (f.finalExpected) return false;
  const talks = f.interviews.filter((i) => !i.final);
  return f.shortlist === "yes" && talks.length > 0 && talks.every((i) => done(i.state));
}
var done = (s) => s === "scored" || s === "skipped";
function trackStates(f) {
  const talks = f.interviews.filter((i) => !i.final);
  const finals = f.interviews.filter((i) => i.final);
  const firstTalkDone = talks.length === 0 || done(talks[0].state);
  const talksDone = talks.every((i) => done(i.state));
  const followedUp = f.refsGiven && f.references.every((r) => r.followedUp);
  const finalDone = finals.length > 0 && finals.every((i) => done(i.state));
  const no = f.shortlist === "no" || f.reviewStage === "not_invited";
  const yes = f.shortlist === "yes";
  const reviewDone = yes && (firstTalkDone || f.refsAsked);
  const movedToFinal = finals.some((i) => i.state !== "waiting");
  const readyForFinal = reviewDone && talksDone && followedUp;
  const sent = f.sentToCircle ?? finalDone;
  const straight = sent && !f.interviews.length && !f.refsAsked;
  const state = {
    received: "done",
    review: reviewDone || movedToFinal || sent ? "done" : "now",
    references: no || straight ? "skipped" : movedToFinal || sent ? "done" : reviewDone ? "now" : "later",
    final_interview: no ? "skipped" : sent ? finals.length ? "done" : "skipped" : movedToFinal ? "now" : "later",
    agreement: no ? "skipped" : f.decided === "adopted" ? "done" : sent ? "now" : "later",
    start: f.decided === "adopted" ? "done" : "later"
  };
  if (f.jumpedTo && !no) {
    const to = TRACK.indexOf(f.jumpedTo);
    if (to > TRACK.indexOf(TRACK.find((k) => state[k] === "now") ?? "agreement") || !TRACK.some((k) => state[k] === "now")) {
      TRACK.forEach((k, i) => {
        if (i < to && (state[k] === "now" || state[k] === "later")) state[k] = "done";
      });
      if (state[f.jumpedTo] !== "done") state[f.jumpedTo] = "now";
    }
  }
  if (f.decided) {
    const endedAt = TRACK.find((k) => state[k] === "now") ?? "agreement";
    for (const k of TRACK) if (state[k] === "now" || state[k] === "later") state[k] = "skipped";
    if (f.decided === "adopted") {
      state.agreement = "done";
      state.start = "done";
      return { state, now: "start" };
    }
    state[endedAt] = "done";
    return { state, now: endedAt };
  }
  return { state, now: TRACK.find((k) => state[k] === "now") ?? "agreement" };
}
function readyForFinalOf(f) {
  const talks = f.interviews.filter((i) => !i.final);
  const followedUp = f.refsGiven && f.references.every((r) => r.followedUp);
  return f.shortlist === "yes" && talks.every((i) => done(i.state)) && followedUp && !f.interviews.some((i) => i.final && i.state !== "waiting");
}
function talkNext(S, which, turn, role, welcome) {
  if (turn === "writes") return S.writes(which, welcome && welcome !== role ? welcome : null);
  return turn === "unheld" ? S.unheld(which, role) : S[turn](which);
}
var TURN_WAITS = { unheld: "team", opens: "day", books: "applicant", writes: "team", ahead: "day", held: "team" };
function trackOf(f, roles, lang = "en") {
  const S = TRACK_SAYS[lang];
  const placing = roles.placing?.trim() || S.placers;
  const deciders = roles.finalCall ?? placing;
  const { state, now } = trackStates(f);
  const stages = TRACK.map((key) => ({ key, label: TRACK_WORDS[key], state: state[key] }));
  const talks = f.interviews.filter((i) => !i.final);
  const finals = f.interviews.filter((i) => i.final);
  const no = f.shortlist === "no" || f.reviewStage === "not_invited";
  const anchor = S.circle(roles.anchorCircle ?? null);
  const at = (who, next, primary, waits = "team") => ({ stages, now, who, next, primary, waits, turn: null, talk: null });
  const talking = (which, talk, primary, holder, known) => {
    const turn = talk?.turn ?? null;
    const who = turn === "books" ? S.applicant : turn === "unheld" ? placing : holder;
    return { ...at(who, turn ? talkNext(S, which, turn, talk?.role ?? null, roles.welcome) : known, primary, turn ? TURN_WAITS[turn] : "team"), turn, talk: turn === "unheld" ? placing : talk?.role ?? null };
  };
  if (f.decided === "adopted")
    return at(roles.welcome ?? placing, S.welcome, "welcome");
  if (f.decided) return at(S.nobody, S.nothingLeft, "none");
  switch (now) {
    case "review": {
      if (no) return at(deciders, S.notShortlisted, "decide");
      const ours = (who, next, primary) => f.opensAt ? at(who, S.notOpenYet(next), primary, "day") : at(who, next, primary);
      if (f.reviewStage === "review") return ours(placing, S.review, "review");
      if (f.reviewStage === null && !f.firstReplied) return ours(roles.welcome ?? placing, S.firstReply, "first_reply");
      const first = talks[0];
      const talkFirst = f.shortlist !== null || f.reviewStage === "invited" && first?.state === "open";
      if (!talkFirst)
        return ours(
          placing,
          f.reviewStage === "invited" ? S.shortlistInvited : S.shortlist,
          "shortlist"
        );
      return talking("first", first, "conversation", first?.role || placing, S.books("first"));
    }
    case "references": {
      if (readyForFinalOf(f)) {
        const blocked = !roles.finalCall && !finals.some((i) => i.state === "waiting");
        return at(deciders, blocked ? `${S.readyForFinal} ${S.finalNoRole}` : S.readyForFinal, "add_final");
      }
      const talk = talks.find((i) => i.state === "open");
      const turn = talk?.turn ?? null;
      const beside = turn && turn !== "books" ? ` ${talkNext(S, "next", turn, talk?.role ?? null, roles.welcome)}` : "";
      const owed = turn !== null && TURN_WAITS[turn] === "team";
      const withTalk = (t) => ({ ...t, turn, talk: turn === "unheld" ? placing : talk?.role ?? null });
      if (!f.refsAsked)
        return withTalk(at(placing, `${S.askReferences(!!talk && !beside)}${beside}`, "ask_references"));
      if (!f.refsGiven)
        return withTalk(
          at(
            owed ? S.applicantAnd(turn === "unheld" ? placing : talk?.role ?? placing) : S.applicant,
            `${S.addReferences(!!talk && !beside)}${beside}`,
            "wait_applicant",
            owed ? "team" : "applicant"
          )
        );
      if (talk && f.references.every((r) => r.followedUp)) return talking("next", talk, "conversation", talk.role ?? placing, S.books("next"));
      const owners = roles.followup ? S.ownersBeside(roles.followup) : S.owners;
      return withTalk(
        at(
          talk ? S.andTalks(owners) : owners,
          `${S.followUp}${!talk ? "" : beside || ` ${turn === "books" ? S.booksMeanwhile : S.goesAlongside}`}`,
          "follow_up"
        )
      );
    }
    case "final_interview": {
      if (mayGoToCircle(f))
        return at(
          S.applicant,
          S.sendToCircle(S.circleIn(roles.anchorCircle ?? null), roles.welcome, deciders),
          "send_to_circle",
          "applicant"
        );
      const final = finals.find((i) => i.state === "open");
      return talking("final", final, "final_conversation", deciders, S.holdFinal);
    }
    case "agreement":
    default:
      if (f.jumpedTo === "agreement" && !(f.sentToCircle ?? false)) return at(deciders, S.offline, "decide");
      if (f.offerWaits) return at(S.applicant, S.offerWaits(anchor), "wait_applicant", "applicant");
      switch (f.round ?? "open") {
        case "consented":
          return at(placing, S.consented, "decide");
        case "objected":
          return at(placing, S.objected, "decide");
        case "lapsed":
          return at(placing, S.lapsed, "decide");
        case "no-other-holders":
          return at(placing, S.noOtherHolders, "decide");
        default:
          return at(anchor, S.circleReads(anchor), "decide", "circle");
      }
  }
}
var ONBOARDING_WORDS = {
  heading: "Where this proposal stands",
  intro: "One stage at a time. People decide every step: nothing here ranks, scores or judges the applicant.",
  whoActs: "Who acts next",
  whatNext: "What happens next",
  stateWords: { done: "Done", now: "Now", later: "Later", skipped: "Skipped" },
  primary: {
    review: "Go to our review",
    first_reply: "Send the first reply",
    shortlist: "Shortlist",
    conversation: "Go to the conversation",
    ask_references: "Ask for references",
    wait_applicant: "Waiting on the applicant",
    follow_up: "Go to the follow-ups",
    add_final: "Move to the final conversation",
    final_conversation: "Go to the final conversation",
    send_to_circle: "Send it to the anchor circle",
    decide: "Go to the decision",
    welcome: "Welcome them",
    none: "Nothing to do"
  },
  /** Said above "Send the first reply", before the press: what it does and who is told (the route's letter, `first_reply`). */
  firstReplyTells: "Emails the applicant that the role that welcomes people has their proposal and will write to book a time. The shortlist opens next.",
  notShortlist: "Not shortlisted",
  shortlisted: "Shortlisted.",
  notShortlisted: "Not shortlisted. The decision stays with the people who decide: decline with its letter when you are ready.",
  shortlistDone: "This proposal already has a shortlist answer.",
  reopened: "Reopened. The shortlist waits for its answer again.",
  reopenNeedsNo: "Only a shortlist answered no can be reopened.",
  reopenShortlist: "Reopen the shortlist",
  shortlistWaitsReview: "Our review comes first: invite the applicant to the conversations before the shortlist.",
  referencesHeading: "References and follow-ups",
  referencesKicker: "Who vouches for them",
  referencesShort: "Private to the team, and deleted with the proposal.",
  whoReads: "Who reads these",
  referencesPrivate: "Personal details of people who never signed up. Only the people who hold this proposal's conversations, the people who place roles and each reference's owner read them. No AI reads them. They are deleted with the proposal.",
  sendToCircle: {
    ask: "Send it to the anchor circle now? The proposal is fixed from that moment.",
    yes: "Send it",
    keep: "Not yet",
    sent: "Sent. The anchor circle has it now.",
    failed: "That did not go through. Try again."
  },
  startNow: {
    button: "Start them the day they are accepted",
    ask: "Start them the day they are accepted, not on the next season's first all-hands day? Ops decides this.",
    yes: "Start now",
    keep: "Not now",
    chosen: "Ops chose to start now: their roles start the day they are accepted."
  },
  startNowDone: "Start now is already chosen.",
  referencesAsked: "References were asked for. The applicant adds them from their status page.",
  referencesAskedNow: "Asked. The letter went to the applicant in their language.",
  referencesAskedAlready: "References were already asked for.",
  referencesNeedShortlist: "Shortlist the proposal before asking for references.",
  referencesFirstRoleOnly: "References are asked of a member only for their first long-term role, and this member already holds a role.",
  referencesNone: "No references yet.",
  owner: "Follows up",
  ownerDefault: (role) => `${role} (the default)`,
  ownerNobody: "Nobody yet",
  ownerPick: "Pick who follows up",
  ownerRole: "A role",
  ownerMember: "A member",
  ownerSaved: "Saved. They have been told.",
  ownerGive: "Give it to them",
  notes: "Follow-up notes",
  notesSave: "Save my notes",
  notesSaved: "Saved.",
  followedUp: "Followed up",
  notFollowedUp: "Not followed up yet",
  notYours: "Only this reference's follow-up owner writes its notes.",
  claimTaken: "Somebody else is following this one up.",
  claim: "I'll follow up",
  claimed: "It's yours. Add your notes and mark it done.",
  referencesPage: "Open the references page",
  howKnown: "How they know the applicant",
  ally: "Why they might be an ally or partner",
  contact: "How to reach them",
  gatheredHeading: "Gathered for the final call",
  gatheredKicker: "Before the final conversation",
  gatheredShort: (role) => `Everything ${role} reads, as written.`,
  gatheredMore: "What this holds",
  decideBelow: "Accept or decline the proposal below.",
  gatheredIntro: (role) => `Everything ${role} reads before the final conversation and the decision: each reference's follow-up notes and each conversation's scorecard. Nothing is totalled or ranked.`,
  gatheredHidden: "This view is for the role that makes the final call and the people who decide.",
  scorecardsHidden: "Scorecards open to you once you have added your own.",
  finalAdded: "The final conversation is open. The applicant books it now, and keeps refining their proposal until they send it to the anchor circle.",
  finalExists: "The final conversation is already open or done.",
  finalTalksFirst: "Write up the conversations before it first. Then move the proposal to the final conversation.",
  finalAtReferences: "The final conversation comes once References and proposal is done: the proposal shortlisted, its conversations written up, and each reference given and followed up.",
  finalNoRole: "No role is named for the final call. A founder names it in the village's settings.",
  notAllowed: "This is for the people who review this proposal.",
  notFound: "That proposal is not here.",
  decided: "This proposal has been decided.",
  listHeading: "Proposals by stage",
  listIntro: "Every open proposal, by stage and then by the day it arrived. Nothing here is ranked.",
  listEmpty: "No proposal is waiting.",
  arrivedOn: (day) => `Arrived ${day}`
};

// shared/pieceSuggestions.ts
var SUGGESTION_LIMITS = {
  /** Characters in one suggestion. */
  text: APPLY_TEXT.suggestion,
  /** Suggestions in one application, across its roles. */
  total: APPLY_COUNTS.suggestions
};
var SUGGESTION_WORDS = {
  kind: {
    change: "I'd change this",
    missing: "Something's missing",
    deliver: "I'd deliver this as\u2026"
  },
  tooLong: `A suggestion can be up to ${SUGGESTION_LIMITS.text} characters.`,
  tooMany: `An application can carry up to ${SUGGESTION_LIMITS.total} suggestions.`
};

// shared/voiceNotes.ts
var VOICE_NOTES_MAX = TAKES_MAX;
var VOICE_NOTE_MAX_SECONDS = TAKE_MAX_SECONDS;
var VOICE_TRANSCRIPT_MAX = APPLY_TEXT.heard;
var VOICE_CLIPS_PER_ANSWER = CLIPS_PER_ANSWER;
var VOICE_CLIP_WORDS_MAX = APPLY_TEXT.clipWords;
var VOICE_WRITTEN_MAX = APPLY_TEXT.written;
var VOICE_WORDS = {
  inviteTitle: "We love hearing your voice.",
  inviteBody: "If you like, talk to us for a few minutes: who you are, why this role, and what you would bring. We turn what you say into answers you can edit.",
  record: "Record",
  recordAnother: "Record another",
  stop: "Stop recording",
  skip: "Skip, I'll type",
  reopen: "Talk to us instead",
  heardLabel: "What we heard, in your words",
  heardHint: "Your browser's speech service turns what you say into text as you talk: Google's in Chrome, Apple's in Safari. Fix anything it got wrong.",
  consent: "Keep my voice recordings with my proposal. The people who decide it and the village's admins will listen to them.",
  kept: "Only the people who decide your proposal and the village's admins hear them. We delete them with your proposal, and at the latest 90 days after we decide.",
  notKept: "Without the tick, your recordings are not sent. They stay on this page until you close it.",
  /** Where the village's server writes the take down (#2044): no browser speech service is used while recording. */
  heardHintServer: "When you stop, the village's server has an AI service write down what you said. Fix anything it got wrong.",
  /**
   * Before the tick comes off (Rye, 30 Nov 2026: "This should be checked automatically and give a warning if they try
   * to uncheck it. With it off we don't get anything especially if dictation isn't working.").
   */
  keepWarn: "Without your recordings, the people deciding hear nothing you said, and nothing you said here is sent, not even the words written down. If the words didn't come through, your answers may arrive empty.",
  keepThem: "Keep them",
  uncheckAnyway: "Uncheck anyway",
  // Clips beside answers.
  clipRecord: "Record this answer",
  clipStop: "Stop",
  clipAnother: "Record another clip",
  clipRemove: "Remove clip",
  clipLabel: "Your voice for this answer",
  clipsFull: (max) => `You've recorded ${max} clips, the most one proposal holds. Remove one to record another.`,
  clipsFullHere: `This answer has ${VOICE_CLIPS_PER_ANSWER} clips, the most one answer holds. Remove one to record another.`,
  tooManyClips: (max) => `Send up to ${max} clips beside your answers.`,
  tooManyClipsHere: `Send up to ${VOICE_CLIPS_PER_ANSWER} clips beside one answer.`,
  clipTooLong: (seconds) => seconds % 60 === 0 ? `Keep each clip under ${seconds / 60} minutes.` : `Keep each clip under ${seconds} seconds.`,
  noTranscribe: "This phone can't write down your words while it records. Your recording is fine; use the mic on each answer for the text.",
  micBlocked: "The microphone is blocked for this site. Allow it in your browser settings, or type your answers.",
  noMic: "No microphone was found on this device. Typing works just as well.",
  nearEnd: "About 30 seconds left in this recording.",
  // When a recording ends or plays other than as planned (an applicant, 17 Nov 2026): what happened, and what to do.
  noEngine: "This browser doesn't write down your words as you speak. Your recording is kept, and you can type what you said in the box under it.",
  /** Where the village's server writes the take down and the browser shows no live words (none, or a silent one). */
  liveNone: "Live words aren't available in this browser. Keep talking: the village's server writes your words down when you stop.",
  /** The live words were stopped because the recording read as silent while they ran: the take came first. */
  liveStopped: "Live words stopped so your recording comes through clearly. Keep talking: your words appear when you stop.",
  /** The take reads as digital silence: the microphone itself gives nothing. Said while they record, so they can fix it. */
  deadMic: "We hear no sound from your microphone. Check that it is on and is the one your browser uses.",
  reachedLimit: `That's ${VOICE_NOTE_MAX_SECONDS / 60} minutes, the most for one recording. Your words are kept. Record again to add more.`,
  cutShort: "The recording stopped before you pressed Stop, perhaps because another app needed the microphone. What you said until then is kept below: play it back, and record another if anything is missing.",
  emptyTake: "No sound reached the recording, so there is nothing to keep. Check that your microphone is on, then record again.",
  cantPlay: "This browser can't play the recording back here. It is still kept, and it goes with your proposal when you tick below. You can save a copy to this device.",
  saveCopy: "Save a copy",
  heardNothing: "Your browser didn't write any words down this time. Type a few lines about what you said, or leave this empty: your recording is enough.",
  // Refusals, each with what to do.
  tooMany: `Send up to ${VOICE_NOTES_MAX} recordings.`,
  tooBig: "One recording is too large. Record a shorter one.",
  tooLong: `Keep each recording under ${VOICE_NOTE_MAX_SECONDS / 60} minutes.`,
  wrongType: "We couldn't read one of your recordings. Record it again.",
  needConsent: "Tick that we may keep your voice note, or remove the recordings.",
  transcriptTooLong: `Keep what we heard under ${VOICE_TRANSCRIPT_MAX} characters.`,
  clipWordsTooLong: `Keep the words with each clip under ${VOICE_CLIP_WORDS_MAX} characters.`,
  // The deciders' page.
  heardHeading: "Their voice",
  heardNote: "Only the people who decide this proposal and the village's admins hear it. It is deleted with the proposal, and at the latest 90 days after the decision.",
  listen: "Listen",
  transcriptFold: "What the browser heard (their words, not checked)",
  unplayable: "This recording didn't play. Try again in a moment."
};

// shared/commitmentRange.ts
var COMMITMENT_TARGET_MAX = 1e3;
var PRICE_WHY_MAX = APPLY_TEXT.priceWhy;
var RANGE_WORDS = {
  min: "The least commitment one person may propose is a whole percent from 1 to 100.",
  target: `The commitment a role needs in all is a whole percent from 1 to ${COMMITMENT_TARGET_MAX}.`,
  askAmount: "Write the monthly amount you would ask as a whole number, like 6500.",
  askWhy: `Keep why this price to ${PRICE_WHY_MAX} characters.`,
  askPeriod: "Choose a price for each month, moon or year.",
  askBoth: "Choose a price or to negotiate on the first call, one of the two.",
  askShape: "Choose a price, or to negotiate on the first call.",
  askNoPrice: "This role lists no price yet, so choose to negotiate on the first call."
};

// shared/lunarTable.json
var lunarTable_default = { generatedBy: "scripts/gen-lunar-table.mjs, astronomy-engine", unit: "minutes since 1970-01-01T00:00:00Z, rounded to the minute", fromYear: 2020, toYear: 2050, newMoons: [26331703, 26374533, 26417369, 26460147, 26502820, 26545362, 26587774, 26630082, 26672341, 26714612, 26756948, 26799377, 26841901, 26884506, 26927182, 26969912, 27012661, 27055373, 27097997, 27140511, 27182932, 27225306, 27267675, 27310064, 27352474, 27394907, 27437375, 27479905, 27522509, 27565171, 27607853, 27650516, 27693138, 27735715, 27778249, 27820738, 27863177, 27905574, 27947946, 27990324, 28032733, 28075194, 28117718, 28160313, 28202979, 28245700, 28288436, 28331128, 28373733, 28416238, 28458660, 28501021, 28543341, 28585642, 28627958, 28670338, 28712834, 28755476, 28798250, 28841088, 28883902, 28926627, 28969237, 29011725, 29054098, 29096372, 29138583, 29180792, 29223072, 29265487, 29308075, 29350826, 29393688, 29436584, 29479433, 29522162, 29564724, 29607112, 29649362, 29691535, 29733704, 29775937, 29818287, 29860791, 29903463, 29946293, 29989225, 30032157, 30074970, 30117592, 30160019, 30202301, 30244503, 30286686, 30328902, 30371197, 30413617, 30456205, 30498973, 30541873, 30584798, 30627632, 30670308, 30712817, 30755188, 30797462, 30839684, 30881904, 30924177, 30966558, 31009087, 31051765, 31094552, 31137380, 31180181, 31222903, 31265511, 31307992, 31350356, 31392645, 31434915, 31477225, 31519613, 31562090, 31604648, 31647275, 31689963, 31732693, 31775422, 31818095, 31860672, 31903148, 31945555, 31987937, 32030327, 32072733, 32115151, 32157589, 32200070, 32242618, 32285238, 32327905, 32370581, 32413233, 32455847, 32498421, 32540950, 32583426, 32625847, 32668225, 32710585, 32752960, 32795376, 32837853, 32880402, 32923032, 32965737, 33008487, 33051226, 33093893, 33136458, 33178920, 33221304, 33263632, 33305927, 33348217, 33390548, 33432973, 33475540, 33518260, 33561089, 33603940, 33646727, 33689402, 33731951, 33774375, 33816686, 33858913, 33901106, 33943336, 33985673, 34028174, 34070853, 34113677, 34156575, 34199464, 34242263, 34284910, 34327378, 34369684, 34411881, 34454040, 34496232, 34538520, 34580947, 34623539, 34666298, 34709192, 34752138, 34795020, 34837737, 34880254, 34922597, 34964830, 35007017, 35049216, 35091472, 35133830, 35176335, 35219015, 35261855, 35304775, 35347657, 35390408, 35432995, 35475431, 35517752, 35560002, 35602226, 35644475, 35686804, 35729259, 35771862, 35814593, 35857396, 35900204, 35942960, 35985625, 36028173, 36070601, 36112933, 36155218, 36197513, 36239867, 36282302, 36324817, 36367398, 36410040, 36452735, 36495459, 36538162, 36580795, 36623331, 36665783, 36708189, 36750586, 36792992, 36835406, 36877825, 36920267, 36962761, 37005328, 37047964, 37090635, 37133307, 37175954, 37218566, 37261136, 37303654, 37346108, 37388503, 37430860, 37473210, 37515587, 37558016, 37600517, 37643103, 37685777, 37728522, 37771291, 37814017, 37856647, 37899162, 37941579, 37983923, 38026220, 38068495, 38110789, 38153152, 38195642, 38238291, 38281084, 38323949, 38366790, 38409534, 38452148, 38494630, 38536987, 38579242, 38621435, 38663631, 38705903, 38748318, 38790913, 38833678, 38876557, 38919469, 38962325, 39005053, 39047606, 39089982, 39132220, 39174385, 39216551, 39258786, 39301144, 39343657, 39386338, 39429174, 39472106, 39515032, 39557835, 39600447, 39642867, 39685145, 39727349, 39769540, 39811768, 39854077, 39896509, 39939102, 39981865, 40024750, 40067656, 40110472, 40153137, 40195643, 40238019, 40280306, 40322546, 40364786, 40407077, 40449470, 40491999, 40534664, 40577426, 40620225, 40663e3, 40705708, 40748316, 40790810, 40833197, 40875512, 40917808, 40960139, 41002539, 41045013, 41087552, 41130148, 41172800, 41215499, 41258210, 41300885, 41343479, 41385985, 41428426, 41470839, 41513251, 41555665, 41598076, 41640492, 41682940, 41725451, 41768041, 41810691, 41853368, 41896039, 41938685, 41981295, 42023856, 42066352, 42108777, 42151144, 42193481, 42235826, 42278211, 42320662, 42363197, 42405828, 42448550, 42491329, 42534102, 42576798], fullMoons: [26311402, 26353894, 26396268, 26438556, 26480806, 26523073, 26565405, 26607839, 26650403, 26693106, 26735930, 26778810, 26821649, 26864357, 26906898, 26949289, 26991572, 27033794, 27076e3, 27118237, 27160563, 27203035, 27245697, 27288538, 27331476, 27374389, 27417177, 27459798, 27502256, 27544575, 27586792, 27628958, 27671136, 27713400, 27755816, 27798423, 27841209, 27884109, 27927029, 27969881, 28012595, 28055135, 28097502, 28139739, 28181912, 28224096, 28266358, 28308745, 28351277, 28393954, 28436755, 28479631, 28522501, 28565270, 28607874, 28650308, 28692618, 28734866, 28777115, 28819407, 28861769, 28904222, 28946788, 28989474, 29032255, 29075063, 29117817, 29160464, 29202997, 29245436, 29287809, 29330148, 29372480, 29414835, 29457243, 29499730, 29542299, 29584933, 29627604, 29670286, 29712957, 29755596, 29798179, 29840690, 29883132, 29925534, 29967929, 30010338, 30052764, 30095204, 30137668, 30180180, 30222765, 30265426, 30308129, 30350824, 30393468, 30436046, 30478569, 30521044, 30563464, 30605827, 30648147, 30690469, 30732849, 30775331, 30817930, 30860628, 30903386, 30946158, 30988901, 31031569, 31074124, 31116551, 31158867, 31201117, 31243358, 31285643, 31328016, 31370512, 31413150, 31455928, 31498804, 31541687, 31584475, 31627100, 31669557, 31711881, 31754120, 31796321, 31838532, 31880805, 31923198, 31965767, 32008531, 32051441, 32094386, 32137247, 32179950, 32222482, 32264860, 32307119, 32349302, 32391466, 32433681, 32476018, 32518533, 32561239, 32604094, 32647013, 32689904, 32732687, 32775310, 32817758, 32860053, 32902252, 32944427, 32986651, 33028979, 33071443, 33114050, 33156788, 33199625, 33242498, 33285318, 33328003, 33370520, 33412889, 33455168, 33497421, 33539699, 33582033, 33624443, 33666948, 33709565, 33752291, 33795079, 33837856, 33880555, 33923145, 33965635, 34008050, 34050417, 34092763, 34135113, 34177495, 34219937, 34262454, 34305043, 34347681, 34390346, 34433018, 34475677, 34518301, 34560864, 34603356, 34645789, 34688194, 34730597, 34773009, 34815430, 34857863, 34900330, 34942863, 34985480, 35028169, 35070886, 35113576, 35156205, 35198769, 35241276, 35283725, 35326109, 35368434, 35410734, 35453065, 35495480, 35538016, 35580670, 35623412, 35666197, 35708976, 35751699, 35794320, 35836810, 35879170, 35921436, 35963664, 36005911, 36048229, 36090657, 36133225, 36175942, 36218788, 36261691, 36304546, 36347260, 36389795, 36432173, 36474440, 36516648, 36558844, 36601077, 36643404, 36685884, 36728557, 36771410, 36814358, 36857275, 36900060, 36942672, 36985118, 37027427, 37069640, 37111806, 37153990, 37196263, 37238690, 37281307, 37324096, 37366992, 37409902, 37452740, 37495441, 37537973, 37580339, 37622581, 37664765, 37706964, 37749243, 37791644, 37834183, 37876854, 37919638, 37962490, 38005336, 38048089, 38090689, 38133130, 38175454, 38217723, 38259995, 38302309, 38344686, 38387143, 38429697, 38472358, 38515107, 38557884, 38600618, 38643261, 38685805, 38728265, 38770667, 38813036, 38855393, 38897762, 38940171, 38982642, 39025182, 39067780, 39110417, 39153077, 39195743, 39238394, 39281005, 39323551, 39366027, 39408454, 39450861, 39493266, 39535673, 39578083, 39620513, 39662993, 39705556, 39748211, 39790928, 39833652, 39876332, 39918944, 39961490, 40003972, 40046385, 40088727, 40131021, 40173316, 40215670, 40258135, 40300731, 40343440, 40386222, 40429025, 40471796, 40514482, 40557040, 40599457, 40641756, 40683985, 40726205, 40768474, 40810839, 40853335, 40895983, 40938779, 40981676, 41024578, 41067375, 41109999, 41152445, 41194753, 41236978, 41279168, 41321374, 41363648, 41406047, 41448625, 41491400, 41534320, 41577270, 41620128, 41662824, 41705345, 41747714, 41789967, 41832150, 41874320, 41916545, 41958894, 42001418, 42044128, 42086979, 42129888, 42172764, 42215532, 42258146, 42300591, 42342891, 42385101, 42427291, 42469532, 42511876, 42554350, 42596956], seasons: [[2020, 26411270, 26544824, 26679691, 26809083], [2021, 26937217, 27070772, 27205641, 27335039], [2022, 27463173, 27596714, 27731584, 27860988], [2023, 27989124, 28122657, 28257530, 28386928], [2024, 28515066, 28648611, 28783484, 28912880], [2025, 29041021, 29174562, 29309420, 29438823], [2026, 29566966, 29700505, 29835366, 29964770], [2027, 30092905, 30226451, 30361321, 30490722], [2028, 30618857, 30752402, 30887265, 31016660], [2029, 31144802, 31278348, 31413218, 31542614], [2030, 31670752, 31804291, 31939167, 32068570], [2031, 32196701, 32330237, 32465115, 32594516], [2032, 32722642, 32856189, 32991071, 33120476], [2033, 33248603, 33382141, 33517012, 33646425], [2034, 33774557, 33908084, 34042960, 34172374], [2035, 34300503, 34434033, 34568919, 34698331], [2036, 34826463, 34959992, 35094864, 35224273], [2037, 35352410, 35485942, 35620813, 35750228], [2038, 35878360, 36011889, 36146762, 36276182], [2039, 36404312, 36537837, 36672710, 36802121], [2040, 36930251, 37063786, 37198665, 37328073], [2041, 37456207, 37589736, 37724607, 37854018], [2042, 37982153, 38115676, 38250552, 38379964], [2043, 38508088, 38641618, 38776507, 38905921], [2044, 39034040, 39167571, 39302448, 39431864], [2045, 39559987, 39693514, 39828393, 39957815], [2046, 40085938, 40219455, 40354342, 40483768], [2047, 40611893, 40745403, 40880288, 41009708], [2048, 41137834, 41271354, 41406241, 41535662], [2049, 41663789, 41797307, 41932183, 42061612], [2050, 42189739, 42323253, 42458128, 42587558]] };

// shared/lunar.ts
var SYNODIC_MONTH_DAYS = 29.53058867;
var SYNODIC_MONTH_MS = SYNODIC_MONTH_DAYS * 24 * 60 * 60 * 1e3;
var REFERENCE_NEW_MOON_MS = Date.UTC(2e3, 0, 6, 18, 14, 0);
var MINUTE = 6e4;
var NEW_MOONS_MS = lunarTable_default.newMoons.map((m) => m * MINUTE);
var FULL_MOONS_MS = lunarTable_default.fullMoons.map((m) => m * MINUTE);
var SEASONS_BY_YEAR = new Map(
  lunarTable_default.seasons.map((row) => [
    row[0],
    {
      year: row[0],
      marEquinox: new Date(row[1] * MINUTE),
      junSolstice: new Date(row[2] * MINUTE),
      sepEquinox: new Date(row[3] * MINUTE),
      decSolstice: new Date(row[4] * MINUTE)
    }
  ])
);
var LUNAR_TABLE_YEARS = { from: lunarTable_default.fromYear, to: lunarTable_default.toYear };
function civilParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short"
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
    weekday: Math.max(0, weekdays.indexOf(get("weekday")))
  };
}
function zonedTimeToUtc(year, month, day, hour, minute, timeZone) {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  const offsetAt = (ms2) => {
    const c = civilParts(new Date(ms2), timeZone);
    return Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute) - ms2;
  };
  let guess = asUtc - offsetAt(asUtc);
  const second = asUtc - offsetAt(guess);
  if (second !== guess) guess = second;
  return new Date(guess);
}

// shared/businessDays.ts
var DAY_MS = 864e5;
function isBusinessWeekday(weekday) {
  return weekday >= 1 && weekday <= 5;
}
function addBusinessDays(from, n, timeZone) {
  const whole = Math.max(0, Math.floor(n));
  const p = civilParts(from, timeZone);
  let y = p.year;
  let m = p.month;
  let d = p.day;
  let hour = p.hour;
  let minute = p.minute;
  let rest = from.getTime() - zonedTimeToUtc(y, m, d, hour, minute, timeZone).getTime();
  if (rest < 0 || rest >= 6e4) rest = 0;
  const step = () => {
    const next = new Date(Date.UTC(y, m - 1, d) + DAY_MS);
    y = next.getUTCFullYear();
    m = next.getUTCMonth() + 1;
    d = next.getUTCDate();
    return next.getUTCDay();
  };
  let weekday = p.weekday;
  if (!isBusinessWeekday(weekday)) {
    while (!isBusinessWeekday(weekday)) weekday = step();
    hour = 0;
    minute = 0;
    rest = 0;
  }
  let left = whole;
  while (left > 0) {
    weekday = step();
    if (isBusinessWeekday(weekday)) left -= 1;
  }
  return new Date(zonedTimeToUtc(y, m, d, hour, minute, timeZone).getTime() + rest);
}
function isWithinBusinessDays(start, end, n, timeZone) {
  if (end.getTime() < start.getTime()) return false;
  return end.getTime() <= addBusinessDays(start, n, timeZone).getTime();
}

// shared/applicationReview.ts
var STALE_DAYS = 10;
var REVIEW_WORDS = {
  turnTitle: (applicant, minutes) => `${applicant ?? "An applicant"} is waiting to talk with you for ${minutes} minutes`,
  turnBody: "There is nothing to do until a time is set, and their proposal's page says who sets it. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.",
  // The conversation has no booking link, so the applicant was told this role writes with times (shared/applicantOnboarding.ts
  // `talkTurnOf`). The bell said "book it from the applicant's ask" then, and each waited for the other.
  timesTitle: (applicant, minutes) => `${applicant ?? "An applicant"} is waiting for times from you, for a ${minutes} minute conversation`,
  timesBody: "There is no booking link for it, so they were told you will write with times. Add your booking link in your profile settings and they can pick one, or give your times to the role that welcomes people. After you talk, write your scorecard alone, against the role's criteria, before you read anyone else's.",
  firstReplyDue: (roleNames) => `A first reply is due for a proposal for ${roleNames.join(", ")}`,
  firstReplyReminder: (roleNames) => `A first reply is due tomorrow for ${roleNames.join(", ")}`,
  stale: (roleNames) => `A proposal for ${roleNames.join(", ")} has not moved in ${STALE_DAYS} days`,
  interviewsDone: (roleNames) => `Every conversation is written up for ${roleNames.join(", ")}`,
  consentWaitsForInterviews: "The circle will be asked once the conversations are written up.",
  agentsSkipped: (names) => `${names.join(", ")} ${names.length === 1 ? "is" : "are"} held by an AI agent and not asked: consent is a human act.`,
  splitAsked: "Recorded. You book each conversation at times you choose, in order.",
  splitTooLate: "The conversations have started, so they stay as booked.",
  arrived: (roleNames) => `A proposal arrived for ${roleNames.join(", ")}`,
  // Lane C3 (the lead, 9 Dec 2026, Q81): in the app only, no email.
  rolesAdded: (applicant, roleNames) => `${applicant ?? "An applicant"} now applies for ${roleNames.join(", ")}`,
  rolesAddedBody: "They changed the roles on their application. Its conversations and the circle's asks now follow the roles it names.",
  rolesRemoved: (applicant, roleNames) => `${applicant ?? "An applicant"} no longer applies for ${roleNames.join(", ")}`,
  rolesRemovedBody: "They changed the roles on their application. A conversation already booked or held stays on the record; an open ask for your circle is closed.",
  notYourTurn: "That conversation has not opened yet. It opens when the one before it is written up.",
  alreadyScored: "That scorecard is already in.",
  notAnInterviewer: "Only a holder of the role this conversation is with can write this scorecard.",
  own: "Nobody scores their own proposal.",
  recused: "You stepped out of this one.",
  notFound: "That proposal is not here.",
  gone: "That proposal has been decided, so scores can no longer be added.",
  mayNotRead: "Scorecards open to you once you have added your own.",
  interviewsNotDone: "The conversations are not all written up yet.",
  recusalRecorded: "Recorded. You will not be asked again for this proposal.",
  alignWords: "Aligning is the village's way of signing.",
  reviewDue: (roleNames) => `An application for ${roleNames.join(", ")} waits for our review: invite them to the conversations, or send the not-invited letter`,
  reviewReminder: (roleNames) => `Our review is due tomorrow for an application for ${roleNames.join(", ")}`
};
var PANEL_WORDS = {
  heading: "Conversations and scorecards",
  intro: "Each role the applicant talks with writes a scorecard alone, against the criteria, before reading anyone else's. Scorecards are never shown to the applicant and never reach a ballot.",
  yourTurn: (minutes) => `It is your turn: a ${minutes} minute conversation. Write your scorecard when you have talked.`,
  hidden: REVIEW_WORDS.mayNotRead,
  levelLabel: "Level",
  evidenceLabel: "One line of what you heard",
  submit: "Add my scorecard",
  submitted: "Your scorecard is in.",
  gutLabel: "Your gut: yes, no or not sure",
  gutNoteLabel: "One line (optional)",
  gutRead: "Gut",
  recuse: "Step out of this proposal",
  recuseAsk: "Stepping out is recorded. You will not be asked about this proposal again.",
  recuseYes: "Yes, step out",
  recuseNo: "Stay",
  reasonLabel: "Why (optional, one line)",
  waiting: "Waiting",
  open: "Open now",
  scored: "Written up",
  skipped: "Skipped",
  final: "Final approval",
  minutes: (n) => `${n} minutes`,
  adoptThisMoon: "Adopt for the moon running now",
  toTheVillage: "Take it to the village's vote",
  toTheVillageLine: "Nobody can adopt this at the door. It becomes a proposal the village can vote on.",
  statusHeading: "Where your proposal is",
  statusNext: "Whose move",
  statusBy: (day) => `By ${day}`,
  statusMissing: "That link does not match a proposal. Check the link in your email.",
  bookingLabel: "How the conversations are booked",
  statusPrivate: "This page shows steps only. What the people who talk with you write down stays with them."
};

// shared/callBooked.ts
var BOOKED_MAX_DAYS = 90;
var BOOKED_WORDS = {
  en: {
    action: "I've booked it",
    ask: "When is your call?",
    hint: "The date and time you picked, in your own time zone.",
    save: "Save",
    cancel: "Cancel",
    change: "Change",
    saving: "Saving",
    booked: (local, village, zone) => village ? `Booked: ${local} your time (${village} ${zone})` : `Booked: ${local} ${zone}`,
    preview: (village, zone) => `That's ${village} ${zone}.`,
    errors: {
      when: "Pick the date and time of your call.",
      past: "That time has passed. Pick the time of your call.",
      far: `Pick a time within the next ${BOOKED_MAX_DAYS} days.`,
      closed: "This conversation isn't open for booking now.",
      failed: "That didn't save. Try again in a moment."
    },
    state: "Booked"
  },
  es: {
    action: "Ya reserv\xE9",
    // needs-native-review: "I've booked it", 27 Nov 2026
    ask: "\xBFCu\xE1ndo es su llamada?",
    // needs-native-review: "I've booked it", 27 Nov 2026
    hint: "La fecha y la hora que eligi\xF3, en su propia zona horaria.",
    // needs-native-review: "I've booked it", 27 Nov 2026
    save: "Guardar",
    cancel: "Cancelar",
    change: "Cambiar",
    saving: "Guardando",
    booked: (local, village, zone) => village ? `Reservada: ${local} su hora (${village} ${zone})` : `Reservada: ${local} ${zone}`,
    // needs-native-review: "I've booked it", 27 Nov 2026
    preview: (village, zone) => `Eso es ${village} ${zone}.`,
    // needs-native-review: "I've booked it", 27 Nov 2026
    errors: {
      when: "Elija la fecha y la hora de su llamada.",
      // needs-native-review: "I've booked it", 27 Nov 2026
      past: "Esa hora ya pas\xF3. Elija la hora de su llamada.",
      // needs-native-review: "I've booked it", 27 Nov 2026
      far: `Elija una hora dentro de los pr\xF3ximos ${BOOKED_MAX_DAYS} d\xEDas.`,
      // needs-native-review: "I've booked it", 27 Nov 2026
      closed: "Esta conversaci\xF3n no est\xE1 abierta para reservar ahora.",
      // needs-native-review: "I've booked it", 27 Nov 2026
      failed: "No se guard\xF3. Int\xE9ntelo de nuevo en un momento."
      // needs-native-review: "I've booked it", 27 Nov 2026
    },
    state: "Reservada"
    // needs-native-review: "I've booked it", 27 Nov 2026
  }
};

// shared/applicantWords.ts
var APPLICANT_LANGUAGES = ["en", "es"];
var theCircle = (anchor) => !anchor ? "the circle" : /^the\s/i.test(anchor) ? anchor : `the ${anchor}`;
var cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
var enList = (items) => {
  const clean = items.map((s) => s.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "";
  return `${clean.slice(0, -1).join(", ")} and ${clean[clean.length - 1]}`;
};
var esList = (items) => {
  const clean = items.map((s) => s.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "";
  const last = clean[clean.length - 1];
  const y = /^(i|hi)(?![aeou])/i.test(last) ? "e" : "y";
  return `${clean.slice(0, -1).join(", ")} ${y} ${last}`;
};
var dayIn = (locale) => (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? "").trim());
  if (!m) return String(iso ?? "");
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};
var OPEN_AI_DRAFTS_EN = "An AI may help draft our replies to you; a person always reads and sends them, and no AI takes part in choosing.";
var en = {
  hello: (n) => n ? `Hi ${n},` : "Hi,",
  list: enList,
  aRole: "a role",
  keepStatusLink: "Your status page link is in the first email we sent you, so you can follow it any time.",
  statusLinkLine: (link) => `Your status page, to follow it any time: ${link}`,
  replyPromise: (moons) => moons === null ? "We're filling our founding team first, so it may be a while before we reply. We'll write to you as soon as we're ready to talk." : moons === 1 ? "You'll hear from us within one moon cycle." : `You'll hear from us within ${moons} moon cycles.`,
  noteIntro: "A note from us:",
  reviewWindow: (day) => `We review proposals 1 to 2 weeks after ${day}, when proposals close.`,
  lateApplication: (day) => `Proposals for this role closed on ${day}. We'll still read yours, and write to you.`,
  day: dayIn("en-GB"),
  confirm: {
    subject: (v) => `Confirm your proposal to ${v}`,
    proposed: (roles, v, when) => `You proposed to hold ${roles} in ${v} ${when ? `for ${when}` : "next season"}.`,
    nextSeason: "next season",
    thisMoon: (from, to) => `this moon, from ${from} to ${to}`,
    whenOpens: (many) => many ? "when they open" : "when it opens",
    ask: "Confirm it's you, and your proposal goes to the village:",
    validFor: (h) => `The link works for ${h} hours. If this wasn't you, leave it, and nothing happens.`,
    aiDrafts: OPEN_AI_DRAFTS_EN
  },
  statusEmail: {
    subject: "Where your proposal is",
    text: (link, promise) => `Your proposal is with the village. Follow where it is, who acts next and by when:

${link}

${promise} Keep this link to yourself: it is how we know it is you.`
  },
  update: {
    confirmedTitle: (v) => `Your proposal is with ${v}`,
    confirmed: (roles, promise) => `Your proposal to hold ${roles} is with us. ${promise}`,
    firstReplyTitle: "We've picked up your proposal",
    firstReply: (roles) => `The role that welcomes new people has your proposal to hold ${roles}. They'll write to you so you can book a time that suits you.`,
    conversationTitle: "Let's talk",
    conversation: (roles, withRole, _minutes, bookingUrl) => `Next up for your proposal to hold ${roles}: a conversation${withRole ? ` with ${withRole}` : ""}. ${bookingUrl ? `Book a time with ${withRole ?? "them"}: ${bookingUrl}` : "We'll write to you with times."}`,
    consentTitle: "Your proposal is with the circle",
    consent: (roles) => `Your conversations are written up, and your proposal to hold ${roles} is now with the circle. Watch your email or your page for what comes next.`,
    termsTitle: "We've suggested some changes",
    terms: (roles) => `We changed some of the terms we suggest for your proposal to hold ${roles}. Open your page to read them and tell us what you think.`,
    adoptedTitle: (v) => `${v} said yes to your proposal`,
    adopted: (v, roles, next) => `${v} said yes to your proposal to hold ${roles}. ${next}`,
    declinedTitle: (v) => `Your proposal to ${v}`,
    declined: (roles) => `Thank you for proposing to hold ${roles}. We can't say yes this time. We encourage you to explore quests, look at other open roles, or propose again next season.`,
    invitedTitle: "We would love to talk with you",
    invited: (roles) => `We read your proposal to hold ${roles} with care, and we would love to invite you for the next step to meet the team. The details are in your email.`,
    notInvitedTitle: (v) => `Thank you for proposing to ${v}`,
    notInvited: (roles) => `Thank you for proposing to hold ${roles}. We have found someone more closely matched to this role. We encourage you to explore quests, and we'd love to stay in touch.`,
    referencesTitle: "Next up: your references",
    references: (roles) => `You're on our shortlist for ${roles}, and next up are your references. Add people connected with this work, ideally people who could become allies or partners of the village. For each one we need their email, plus a WhatsApp number, a US phone number or a Signal number. Add them on your page, and let them know we'll be in touch.`,
    withdrawnTitle: "You withdrew your proposal",
    withdrawn: (roles) => `Your proposal to hold ${roles} is withdrawn. Nothing more is needed from you, and thank you for thinking of us.`
  },
  invite: {
    subject: (v) => `An invitation to talk with ${v}`,
    headline: (roles) => `Thank you for proposing to hold ${roles}. We read your proposal with care, and we'd love to meet you.`,
    conversationsIntro: "Your conversations, in order:",
    conversation: (role) => `- A conversation with ${role}`,
    finalConversation: (role) => `- A final conversation with ${role}`,
    total: (minutes) => `About ${minutes} minutes in all, or longer if needed.`,
    booking: "You book each conversation at times you choose, in the order above.",
    bookFirst: (role, url) => `Book your first conversation, with ${role}: ${url}`,
    writeFirst: (role) => `We'll write to you with times for your first conversation, with ${role}.`,
    laterOpen: "Each one opens once the one before it is written up. You'll get its link then.",
    after: "After the last conversation, the circle decides by consent, and we write to you with its answer."
  },
  shape: {
    seePage: "See your page",
    next: "Next step:",
    who: "Who acts next:",
    receivedReview: "We read your proposal. If we invite you to the conversations, the invitation brings your first one to book.",
    refineAnyTime: (anchor) => `You can refine your proposal on your page at any step, until it goes to ${theCircle(anchor)} for review.`,
    receivedBook: (role, link) => `Book your first conversation, with ${role}: ${link}`,
    receivedWrite: (role) => `We'll write to you with times for your first conversation, with ${role}.`,
    receivedWho: (role) => role ? `${role}. They read your proposal and write to you.` : "The team. They read your proposal and write to you.",
    youBook: (role) => `You book the time. Then ${role} meets with you.`,
    theyWrite: (role) => `${role}. They write to you with times, and then you meet.`,
    inviteAfter: (anchor) => `Along the way you add your references and keep refining your proposal. Then ${theCircle(anchor)} reviews it.`,
    adoptWho: "You. Make your profile, and it shows what to align with before you start.",
    closedNext: "Nothing more to do. If you'd like to stay close:",
    closedAgain: "- Make a proposal again whenever a role calls to you.",
    closedWho: "You, if you choose to make a proposal again."
  },
  notInvited: {
    subject: (v) => `Thank you for your proposal to ${v}`,
    thanks: (roles, v) => `Thank you for proposing to hold ${roles} at ${v}, and for the time and heart you put into it. We read every word.`,
    matched: "We're not inviting you to the conversations for this role this time. This isn't a no to you: we had more strong proposals than places, and we chose the people most closely matched to what this role needs right now.",
    stayClose: "We'd truly love to stay connected:",
    meet: (gathering, v, url) => `- Come and meet us. ${gathering ? `Join ${gathering} or one of our events` : "Come to one of our events"}, and get to know the people building ${v}${url ? `: ${url}` : "."}`,
    roles: (next, url) => `- Keep an eye on new roles. Roles open every season; ${next ? `${next.name ? `${next.name} begins` : "the next begins"} ${next.day}, and ` : ""}you're very welcome to propose again: ${url}`,
    ventures: (v, url) => `- Explore our ventures. If you'd like to bring your own gifts to ${v} in your own way, a venture may be an even better fit: ${url}`,
    closing: "Thank you again for wanting to build this with us. We hope to see you on the land soon."
  },
  closed: {
    subject: (v) => `Your proposal to ${v}`,
    thanks: (roles, v) => `Thank you for proposing to hold ${roles} in ${v}.`,
    closed: "We weren't able to answer your proposal in time, so we've closed it. Thank you for your time and your care.",
    quest: (url) => `- Take a quest: ${url}`,
    page: (link) => `Your proposal's page: ${link}`,
    signed: (team) => `With care,
The ${team} team`
  },
  adopt: {
    subject: (v, anchor) => anchor ? `${cap(theCircle(anchor))} accepted your proposal` : `${v} said yes to your proposal`,
    headline: (v, roles, forWhen, anchor) => `${anchor ? `${cap(theCircle(anchor))} accepted` : `${v} said yes to`} your proposal to hold ${roles}${forWhen ? ` ${forWhen}` : ""}.`,
    forThisMoon: "this moon",
    forNextSeason: "next season",
    inviteIntro: "Here is your invitation. Use the button to create your profile, or open this link:",
    inviteWorks: (days, when) => `It works once and lasts ${days} days. ${when}`,
    signIn: (when) => `Sign in with this address to see your roles. ${when}`,
    moonRuns: (from, to) => `Your roles run from ${from} to the next new moon, ${to}.`,
    seasonStarts: (season, startsOn) => `Your roles start when ${season || "next season"} begins, on ${startsOn}.`,
    firstDay: "the season's first day",
    nextSeasonName: "next season",
    nextAfterProfile: "Then check your profile. Your tasks appear there once your role starts, and it is where we run our sessions and track our work together.",
    button: "Create your profile",
    startDay: (day) => `You start on ${day}.`,
    startSooner: (role) => role ? `If ${role} asks you to start sooner, they'll write to you.` : "If the team asks you to start sooner, they'll write to you.",
    startToday: (day) => `Your roles start today, ${day}.`,
    allHands: (when) => `That day, join us for our all-hands meeting, ${when}.`,
    allHandsNext: (when) => `Join us for our next all-hands meeting, ${when}.`,
    seasonRunsTo: (to) => `Your roles run until ${to}.`,
    moonEndsFirst: (to) => `Your roles this moon run until ${to}, before that meeting. In their last week you can ask to carry on into the next moon.`,
    allHandsLink: (link) => `The video call: ${link}`,
    buddy: (name, role) => `Your buddy is ${name}${role ? ` (${role})` : ""}. They'll help you through your first week.`,
    allHandsTitle: "All-hands meeting",
    signFirst: () => "Before you take the role, align with the Love Letter, the village's membership agreement. Aligning with it makes you a member, with a voice in the village's decisions:",
    headlineReviewed: (v, roles, anchor) => `${cap(theCircle(anchor ?? null))} accepted your proposal: we'd love you to hold ${roles} in ${v}. Welcome.`,
    headlineReviewedPlain: (v, roles) => `The circle has consented: we would love you to hold ${roles} in ${v}. Welcome.`,
    firstCycle: "We begin with a first cycle together, and at its end either side may choose to end it there."
  },
  declined: {
    subject: (v) => `Thank you for your proposal to ${v}`,
    thanks: (roles, v) => `Thank you for proposing to hold ${roles} at ${v}, and for the time and heart you put into it.`,
    notThisTime: "We're not offering you this role this time. This isn't a no to you: we chose the person most closely matched to what this role needs right now.",
    stayClose: "We're glad you found us. If you'd like to stay close, here are three ways in:",
    quest: (url) => `Take a quest: ${url}`,
    roles: (url) => `Look at other open roles: ${url}`,
    again: "Or propose again next season. We would be glad to read it.",
    againOwn: "You're welcome to propose again next season. We would be glad to read it."
  },
  page: {
    declinedHeading: "Thank you for proposing",
    declinedLine: "We can't say yes this time, and we're glad you found us. If you'd like to stay close:",
    quests: "Take a quest",
    roles: "Look at other open roles",
    again: "Or propose again next season.",
    noteHeading: "A note for you"
  },
  status: {
    heading: "Where your proposal is",
    headingApplication: "Where your proposal is",
    kicker: "Your proposal",
    missing: "That link does not match a proposal. Check the link in your email.",
    unread: { heading: "We couldn't open your proposal just now", line: "It is safe with us. Try again in a moment.", again: "Try again" },
    locked: { line: "This page opens with the link we emailed you, or when you are signed in.", signIn: "Sign in" },
    linkAgain: {
      lede: "Lost the link, or did it stop working? Type the address you proposed with and we'll send it again.",
      label: "Your email",
      button: "Send me my link again",
      sent: "If that address has a proposal with us, its link is on its way. Look in your inbox in a few minutes.",
      tooMany: "That's a lot of tries for now. Try again in an hour.",
      failed: "That did not go through. Check your connection and try again.",
      wrongAddress: "That address doesn't look right. Check it and try again.",
      subject: "The link to your proposal's page",
      text: "Here is the link to your proposal's page, as you asked. It shows where your proposal stands and what comes next."
    },
    nextLabel: "What happens next",
    by: (day) => `By ${day}`,
    step: {
      confirmed: "Received",
      first_reply: "First reply",
      review: "Our review",
      invited: "Invitation",
      not_invited: "Our answer",
      interview: "Conversation",
      scores_in: "Conversations done",
      consent: "The circle's consent",
      decided: "Decision",
      first_cycle: "First cycle",
      cleared: "Cleared"
    },
    received: "Received",
    firstReply: "First reply",
    review: "Our review",
    invitation: "Invitation",
    firstCycle: "First cycle",
    conversationWith: (role, minutes) => `Conversation with ${role} (${minutes} minutes)`,
    consent: "The circle's consent",
    decision: "Decision",
    stateDone: "done",
    stateNow: "now",
    stateLater: "later",
    move: {
      firstReply: "Our move: the role that welcomes people writes to you so you can book a time to talk.",
      interview: (role, minutes) => `Our move: ${role} talks with you for ${minutes} minutes, then adds a note.`,
      interviewWaiting: "Our move: the next conversation opens once the last one is written up. You book it at a time you choose.",
      consent: "Our move: the circle weighs your proposal and consents, or says what is missing.",
      adopted: "Your move: make your account. The link to make it is in your email.",
      adoptedAccount: "Sign in to see your roles.",
      withdrawn: "Nothing more is needed. You withdrew this proposal.",
      declined: "Nothing more is needed from you. We have answered.",
      review: "Our move: we read your proposal with care, then invite you to the conversations or write to thank you.",
      decision: "Our move: the circle weighs everything and decides by consent. We write to you with its answer.",
      notInvited: "Nothing more is needed from you. We have written to you.",
      closed: "Nothing more is needed from you. This proposal is closed."
    },
    closed: {
      step: "Closed",
      heading: "This proposal is closed",
      line: "We weren't able to answer it in time. Thank you for your time and interest. You're welcome to explore:",
      quests: "Explore quests",
      roles: "See the open roles"
    },
    newInvitation: {
      heading: "Need a new invitation?",
      line: "Your invitation to join the team has expired. Ask for a new one, and the team that sends invitations will write to you.",
      ask: "Send me a new invitation",
      asked: "Thank you. We've let the team know, and they'll write to you.",
      failed: "That didn't go through. Please try again."
    },
    notInvited: {
      heading: "Thank you for proposing",
      line: "We can't say yes this time. Thank you for your time and the care you put into it. We'd love you to stay close:",
      program: (name) => name,
      quests: "Take a quest",
      events: "Come to an event",
      roles: "See the roles",
      nextSeason: (name, day) => `Our roles open again each season. ${name ? `${name} begins` : "The next season begins"} ${day}, and you're welcome to make a proposal again.`
    },
    booking: {
      label: "How the conversations are booked",
      order: (roles) => roles.length <= 1 ? `After the invitation, you book the conversation${roles[0] ? ` with ${roles[0]}` : ""} at a time you choose.` : `After the invitation, you book each conversation at times you choose, in this order: ${roles[0]} first, then ${roles.slice(1).join(", then ")}. Each one opens once the one before it is written up.`,
      // The role only (the lead, 27 Nov 2026): "Book with Ops".
      bookNow: (role) => `Book with ${role}`,
      writeNow: (role) => `We'll write to you with times for your conversation with ${role}.`
    },
    six: {
      names: { received: "Received", review: "Our review", references: "References and proposal", final_interview: "Final conversation", agreement: "Agreement", start: "Start" },
      move: {
        received: "We have your proposal. Our review is next.",
        review: "We're reading your proposal. If we shortlist it, you'll book your first conversation right here.",
        reviewBook: (role) => `You're on our shortlist. Book your conversation with ${role} below.`,
        reviewInvited: (role) => `Book your first conversation with ${role} below. It's part of our review.`,
        references: "Here's what to do at this step. Each one has its own button below.",
        referencesTalk: () => "Here's what to do at this step. Each one has its own button below.",
        referencesFixed: "Here's what to do at this step. Each one has its own button below.",
        referencesFixedTalk: () => "Here's what to do at this step. Each one has its own button below.",
        referencesInTalk: (role) => `Your references are in. Next, book your conversation with ${role} below.`,
        referencesInFollow: (role) => `Your references are in. ${role ?? "The team"} is about to reach out to them.`,
        referencesInMove: (role) => `Your references are in. ${role ?? "The team"} moves you to your final conversation next.`,
        final: (role) => role ? `Book your final conversation with ${role}. It's a chance to connect with the source of this village. Bring your proposal as best you can, and keep refining it as you go.` : "Your final conversation opens here soon. It's a chance to connect with the source of this village. Keep refining your proposal as you go.",
        toCircle: (anchor) => `Your final conversation is written up. Change your application if you need to, then send it to ${theCircle(anchor)}. It's fixed once you send it.`,
        // The lead's words, 30 Nov 2026; the days from `org.agreement_step_days`.
        agreementWaiting: (anchor, days) => `Your proposal is with ${theCircle(anchor)}. Each person in it says whether they consent within two business days; the whole step usually takes up to ${days === 1 ? "1 day" : `${days} days`}.`,
        agreement: (anchor) => `${cap(theCircle(anchor))} sent a counter-offer. Answer each change below, and we'll go back and forth until we agree.`,
        agreementAnswered: (anchor) => `We have your answers. ${cap(theCircle(anchor))} reads them next, and we'll write to you by email.`,
        start: "Welcome! You start on the terms we agreed. Your tasks show up on your profile."
      },
      tasks: {
        heading: "What to do at this step",
        add: "Add your references",
        references: "Your references",
        proposal: "Your proposal",
        conversation: (role) => role ? `Your conversation with ${role}` : "Your next conversation",
        todo: "To do",
        sent: "Done",
        open: "You can update it",
        fixed: "Fixed",
        book: "To book",
        notYet: "Opens when it's ready",
        edit: "Edit your references",
        // The one door to change the application (the lead, 9 Dec 2026, Q78: "Refine your proposal" goes).
        refine: "Change your application",
        done: "Done",
        sendLabel: (anchor) => `Send it to ${theCircle(anchor)}`,
        sendRow: (anchor) => `Your proposal goes to ${theCircle(anchor)}`,
        sendState: "When you're ready",
        sendAsk: (anchor) => `Send your proposal to ${theCircle(anchor)} now? It's fixed from that moment.`,
        sendYes: "Send it",
        sendKeep: "Not yet",
        sendFailed: "That didn't go through. Try again in a moment.",
        terms: "The counter-offer",
        answer: "Answer the counter-offer",
        changeAnswers: "Change your answers"
      },
      refine: {
        eyebrow: "Your proposal",
        heading: "As you sent it",
        line: "Make it as solid as you can. You can keep updating it, after your final conversation too, until it goes to the circle for review. We keep each earlier version.",
        why: "Why you, and why now",
        aim: "Your aim in this role, in a line",
        save: "Save my proposal",
        saved: "Saved. We keep your earlier version too.",
        frozen: "Your proposal is fixed now that it's with the circle for review. Any change goes through the circle's answer.",
        failed: "That did not save. Try again.",
        versions: (n) => n === 1 ? "1 earlier version kept." : `${n} earlier versions kept.`
      },
      average: {
        reply: (d) => d === 1 ? "Our review usually takes about a day." : `Our review usually takes about ${d} days.`,
        stage: (d) => d === 1 ? "This step usually takes about a day." : `This step usually takes about ${d} days.`
      }
    },
    references: {
      none: "You gave no references, so we run a background check. You agreed to it when you proposed. We cover its cost, and we contact no one before our first conversation with you.",
      some: (n) => `You gave ${n} ${n === 1 ? "reference" : "references"}. We contact references only after our first conversation, and only with your OK.`
    },
    referenceForm: {
      step: "References",
      heading: "Your references",
      line: "You're on our shortlist. Add people who know your work, ideally people who could become allies or partners of the village.",
      lineFirstRole: "This is your first long-term role with us, so we ask for references. Add the people connected with this work who know you, ideally people who could also become allies or partners of the village.",
      privacy: "Only the people who review your proposal, and the person who follows up with each reference, read these details. No AI reads them. They are deleted with your proposal.",
      name: "Their name",
      contact: "How to reach them",
      contactHint: "An email address or a phone number.",
      email: "Their email",
      whatsapp: "WhatsApp number",
      usPhone: "US phone number",
      signal: "Signal number or username (like name.01)",
      channelsHint: "We need their email, plus at least one of these three so we can reach them.",
      tellThem: "Please let your references know we'll be in touch.",
      editLine: "Want to change them? Send the list again and it replaces the one you gave. You can do this until we reach out.",
      reached: (n, done2) => done2 ? `Reference ${n}: reached` : `Reference ${n}: not reached yet`,
      how: "How they know you",
      ally: "Why they might be an ally or partner (optional)",
      allyHint: "What they might bring to the village, or how they might work with us.",
      howMany: "Give at least two references. We prefer three.",
      add: "Add another reference",
      remove: (n) => `Remove reference ${n}`,
      row: (n) => `Reference ${n}`,
      send: "Send my references",
      sent: "Thank you. We have your references.",
      given: (n) => `You gave ${n} ${n === 1 ? "reference" : "references"}. Thank you!`,
      failed: "That did not send. Try again.",
      errors: {
        none: "Give at least two references.",
        too_few: "Give at least two references. We prefer three.",
        too_many: "Add up to ten references.",
        needs_all: "Give each reference a name and how they know you. Or clear the row.",
        email: "Give each reference's email address.",
        channel: "Give each reference a WhatsApp number, a US phone number or a Signal number, as well as their email.",
        contact: "One of those numbers doesn't look right. Check it and try again.",
        twice: "You added the same reference twice.",
        too_long: "One of the answers is too long. Keep it shorter."
      }
    },
    private: "This page shows steps only. What the people who talk with you write down stays with them.",
    terms: {
      eyebrow: "Terms",
      heading: "We changed some of the terms",
      line: "Here is our new wording beside what you answered. Settings we did not change stay as you accepted them.",
      ours: "Our wording now",
      yours: "What you answered",
      accept: "I accept",
      talk: "Let's talk",
      notAnswered: "You did not answer this one.",
      talkAbout: "What would you like to talk about?",
      waiting: "We are waiting for your answer.",
      send: "Send my answers",
      saved: "Thank you. We have your answers.",
      failed: "That did not save. Try again.",
      commitment: "Commitment"
    },
    closedLink: "This proposal is closed, and its details were removed. You're welcome to make a proposal again any time.",
    adoptedLine: {
      account: "The circle said yes. We'd love you on the team. Sign in to see your roles.",
      invite: "The circle said yes. We'd love you on the team. Your invitation to make your account is in your email.",
      plain: "The circle said yes. We'd love you on the team.",
      signIn: "Sign in to see your roles"
    },
    objections: {
      heading: "What the circle raised",
      line: "Their reasons, in their words. Nobody is named."
    },
    withdraw: {
      step: "Withdrawn",
      button: "Withdraw my proposal",
      ask: "Withdraw it? This closes your proposal, and you can make a proposal again any time.",
      yes: "Yes, withdraw it",
      keep: "Keep it",
      failed: "That didn't go through. Try again."
    },
    erase: {
      button: "Erase my details",
      ask: "Erase your details? Your name, address, references, files and recordings go now, and this proposal closes. This can't be undone, and this link stops working.",
      yes: "Yes, erase them",
      keep: "Keep them",
      failed: "That didn't go through. Try again.",
      backups: (days) => `Backups keep an earlier copy for up to ${days} days, then that goes too.`
    },
    wait: {
      heading: "While you wait",
      line: "The village is open to you. Here are three ways to look around:",
      quests: "Take a quest",
      map: "See the living map",
      events: "Come to an event"
    }
  }
};
var es = {
  hello: (n) => n ? `Hola ${n},` : "Hola,",
  list: esList,
  aRole: "un rol",
  keepStatusLink: "El enlace a la p\xE1gina del estado de su propuesta est\xE1 en el primer correo que le enviamos, para que pueda seguirla cuando quiera.",
  statusLinkLine: (link) => `La p\xE1gina del estado de su propuesta, para seguirla cuando quiera: ${link}`,
  // needs-native-review
  replyPromise: (moons) => moons === null ? "Primero estamos completando nuestro equipo fundador, as\xED que puede pasar un tiempo antes de que respondamos. Le escribiremos en cuanto estemos listos para conversar." : moons === 1 ? "Tendr\xE1 noticias nuestras dentro de un ciclo lunar." : `Tendr\xE1 noticias nuestras dentro de ${moons} ciclos lunares.`,
  // needs-native-review: new words, 24 Nov 2026
  noteIntro: "Una nota de parte nuestra:",
  reviewWindow: (day) => `Revisamos las propuestas de 1 a 2 semanas despu\xE9s del ${day}, cuando cierran las propuestas.`,
  // needs-native-review: the review window, 27 Nov 2026
  lateApplication: (day) => `Las propuestas para este rol cerraron el ${day}. Igual leeremos la suya, y le escribiremos.`,
  // needs-native-review: QA round 5
  day: dayIn("es"),
  confirm: {
    subject: (v) => `Confirme su propuesta a ${v}`,
    proposed: (roles, v, when) => `Usted propuso ocupar ${roles} en ${v} ${when ? `para ${when}` : "la pr\xF3xima temporada"}.`,
    // check: "ocupar" for "hold a role"
    nextSeason: "la pr\xF3xima temporada",
    thisMoon: (from, to) => `esta luna, del ${from} al ${to}`,
    // needs-native-review
    whenOpens: (many) => many ? "cuando se abran" : "cuando se abra",
    ask: "Confirme que es usted, y su propuesta llega a la aldea:",
    // check: "aldea" for village
    validFor: (h) => `El enlace funciona durante ${h} horas. Si no fue usted, ign\xF3relo y no pasar\xE1 nada.`,
    aiDrafts: "Una IA puede ayudarnos a redactar nuestras respuestas; siempre las lee y las env\xEDa una persona, y ninguna IA participa en la elecci\xF3n."
    // check
  },
  statusEmail: {
    subject: "D\xF3nde est\xE1 su propuesta",
    text: (link, promise) => `Su propuesta est\xE1 con la aldea. Siga d\xF3nde est\xE1, qui\xE9n act\xFAa ahora y para cu\xE1ndo:

${link}

${promise} Guarde este enlace para usted: es la forma en que sabemos que es usted.`
  },
  update: {
    confirmedTitle: (v) => `Su propuesta est\xE1 con ${v}`,
    confirmed: (roles, promise) => `Su propuesta para ocupar ${roles} ya est\xE1 con nosotros. ${promise}`,
    firstReplyTitle: "Recibimos su propuesta",
    firstReply: (roles) => `El rol que da la bienvenida a las personas ha recibido su propuesta para ocupar ${roles} y le escribir\xE1 para que reserve un momento que le convenga.`,
    // needs-native-review: new words, 12 Nov 2026
    conversationTitle: "Conversemos",
    conversation: (roles, withRole, _minutes, bookingUrl) => `Lo que sigue en su propuesta para ocupar ${roles}: una conversaci\xF3n${withRole ? ` con ${withRole}` : ""}. ${bookingUrl ? `Reserve un horario con ${withRole ?? "esa persona"}: ${bookingUrl}` : "Le escribiremos con horarios."}`,
    // needs-native-review: the voice pass, 27 Nov 2026
    consentTitle: "Su propuesta est\xE1 con el c\xEDrculo",
    // check: "círculo" is the village's term for circle
    consent: (roles) => `Sus conversaciones ya est\xE1n escritas, y su propuesta para ocupar ${roles} ahora est\xE1 con el c\xEDrculo. Revise su correo o su p\xE1gina para lo que sigue.`,
    // needs-native-review: the voice pass, 27 Nov 2026
    termsTitle: "Le sugerimos algunos cambios",
    terms: (roles) => `Cambiamos algunas de las condiciones que sugerimos para su propuesta de ocupar ${roles}. Abra su p\xE1gina para leerlas y cu\xE9ntenos qu\xE9 piensa.`,
    adoptedTitle: (v) => `${v} acept\xF3 su propuesta`,
    // needs-native-review: new words, 16 Nov 2026
    adopted: (v, roles, next) => `${v} acept\xF3 su propuesta para ocupar ${roles}. ${next}`,
    // needs-native-review: new words, 16 Nov 2026
    declinedTitle: (v) => `Su propuesta a ${v}`,
    declined: (roles) => `Gracias por proponerse para ocupar ${roles}. Esta vez no podemos decir que s\xED. Le animamos a explorar misiones, ver otros roles abiertos o volver a proponer la pr\xF3xima temporada.`,
    // check: "misión" for quest; needs-native-review: new words, 12 Nov 2026
    invitedTitle: "Nos encantar\xEDa conversar con usted",
    invited: (roles) => `Le\xEDmos con cuidado su propuesta para ocupar ${roles}, y nos encantar\xEDa invitarle al siguiente paso para conocer al equipo. Los detalles est\xE1n en su correo.`,
    // check: "propuesta" for application; needs-native-review: new words, 12 Nov 2026
    notInvitedTitle: (v) => `Gracias por su propuesta a ${v}`,
    notInvited: (roles) => `Gracias por su propuesta para ocupar ${roles}. Encontramos a alguien que encaja m\xE1s de cerca con este rol. Le animamos a explorar misiones, y nos encantar\xEDa seguir en contacto.`,
    // needs-native-review: new words, 16 Nov 2026
    referencesTitle: "Lo que sigue: sus referencias",
    // needs-native-review: the voice pass, 27 Nov 2026
    references: (roles) => `Est\xE1 en nuestra lista corta para ${roles}, y lo que sigue son sus referencias. Agregue a personas vinculadas con este trabajo, idealmente personas que podr\xEDan ser aliadas o socias de la aldea. De cada una necesitamos su correo, y adem\xE1s un n\xFAmero de WhatsApp, un tel\xE9fono de EE. UU. o un n\xFAmero de Signal. Agr\xE9guelas en su p\xE1gina, y av\xEDseles que nos pondremos en contacto.`,
    // needs-native-review: the voice pass, 27 Nov 2026
    withdrawnTitle: "Retir\xF3 su propuesta",
    // needs-native-review: the withdrawal receipt, 30 Nov 2026
    withdrawn: (roles) => `Su propuesta para ocupar ${roles} qued\xF3 retirada. No hace falta nada m\xE1s de su parte, y gracias por pensar en nosotros.`
    // needs-native-review: the withdrawal receipt, 30 Nov 2026
  },
  // needs-native-review: the invitation and the not-invited letter
  invite: {
    subject: (v) => `Una invitaci\xF3n a conversar con ${v}`,
    headline: (roles) => `Gracias por su propuesta para ocupar ${roles}. Le\xEDmos su propuesta con cuidado, y nos encantar\xEDa invitarle a reservar horarios para las conversaciones.`,
    // needs-native-review: new words, 12 Nov 2026
    conversationsIntro: "Sus conversaciones, en orden:",
    conversation: (role) => `- Una conversaci\xF3n con ${role}`,
    finalConversation: (role) => `- Una conversaci\xF3n final con ${role}`,
    total: (minutes) => `Unos ${minutes} minutos en total, o m\xE1s si hace falta.`,
    // needs-native-review: the voice pass, 27 Nov 2026
    booking: "Usted reserva cada conversaci\xF3n en los horarios que elija, en el orden de arriba.",
    // needs-native-review: new words, 12 Nov 2026
    bookFirst: (role, url) => `Reserve su primera conversaci\xF3n, con ${role}: ${url}`,
    // needs-native-review: the voice pass, 27 Nov 2026
    writeFirst: (role) => `Le escribiremos con horarios para su primera conversaci\xF3n, con ${role}.`,
    // needs-native-review: new words, 12 Nov 2026
    laterOpen: "Cada una se abre cuando la anterior est\xE9 escrita. Entonces le llega su enlace.",
    // needs-native-review: the voice pass, 27 Nov 2026
    after: "Despu\xE9s de la \xFAltima conversaci\xF3n, el c\xEDrculo decide por consentimiento, y le escribimos con su respuesta."
  },
  // needs-native-review: every letter in one shape, the voice pass, 27 Nov 2026
  shape: {
    seePage: "Ver su p\xE1gina",
    // needs-native-review: the letter frame's button, 27 Nov 2026
    next: "Siguiente paso:",
    who: "Qui\xE9n act\xFAa ahora:",
    receivedReview: "Leemos su propuesta. Si le invitamos a las conversaciones, la invitaci\xF3n trae la primera para reservar.",
    refineAnyTime: (anchor) => `Puede mejorar su propuesta en su p\xE1gina en cualquier paso, hasta que pase ${anchor ? `al ${anchor}` : "al c\xEDrculo"} para su revisi\xF3n.`,
    // needs-native-review: names the anchor circle, 27 Nov 2026
    receivedBook: (role, link) => `Reserve su primera conversaci\xF3n, con ${role}: ${link}`,
    receivedWrite: (role) => `Le escribiremos con horarios para su primera conversaci\xF3n, con ${role}.`,
    receivedWho: (role) => role ? `${role}. Lee su propuesta y le escribe.` : "El equipo. Lee su propuesta y le escribe.",
    youBook: (role) => `Usted reserva el horario. Luego ${role} se re\xFAne con usted.`,
    theyWrite: (role) => `${role}. Le escribe con horarios, y luego se re\xFAnen.`,
    // needs-native-review: rehearsal, 10 Dec 2026
    inviteAfter: (anchor) => `En el camino agrega sus referencias y sigue mejorando su propuesta. Luego ${anchor ? `el ${anchor}` : "el c\xEDrculo"} la revisa.`,
    // needs-native-review: names the anchor circle, 27 Nov 2026
    adoptWho: "Usted. Cree su perfil, y le muestra con qu\xE9 alinearse antes de empezar.",
    closedNext: "No necesita hacer nada m\xE1s. Si quiere seguir cerca:",
    closedAgain: "- Haga una propuesta de nuevo cuando un rol le llame.",
    closedWho: "Usted, si decide hacer una propuesta de nuevo."
  },
  // needs-native-review: the not-invited letter rewritten with the lead, usted, 11 Dec 2026
  notInvited: {
    subject: (v) => `Gracias por su propuesta a ${v}`,
    thanks: (roles, v) => `Gracias por proponerse para ocupar ${roles} en ${v}, y por el tiempo y el coraz\xF3n que puso en ello. Le\xEDmos cada palabra.`,
    matched: "Esta vez no le invitamos a las conversaciones para este rol. No es un no a usted: recibimos m\xE1s propuestas fuertes que lugares, y elegimos a las personas que encajan m\xE1s de cerca con lo que este rol necesita ahora.",
    stayClose: "De verdad nos encantar\xEDa seguir en contacto:",
    meet: (gathering, v, url) => `- Venga a conocernos. ${gathering ? `Acomp\xE1\xF1enos en ${gathering} o en uno de nuestros eventos` : "Acomp\xE1\xF1enos en uno de nuestros eventos"}, y conozca a las personas que construyen ${v}${url ? `: ${url}` : "."}`,
    roles: (next, url) => `- Est\xE9 atento a los nuevos roles. Los roles se abren cada temporada; ${next ? `${next.name ? `${next.name} empieza` : "la pr\xF3xima empieza"} el ${next.day}, y ` : ""}ser\xE1 muy bienvenido si vuelve a proponerse: ${url}`,
    ventures: (v, url) => `- Explore nuestros emprendimientos. Si quiere traer sus propios dones a ${v} a su manera, un emprendimiento puede encajar a\xFAn mejor: ${url}`,
    closing: "Gracias de nuevo por querer construir esto con nosotros. Esperamos verle pronto en la tierra."
  },
  // needs-native-review: the closed letter, new words, 15 Nov 2026
  closed: {
    subject: (v) => `Su propuesta a ${v}`,
    thanks: (roles, v) => `Gracias por su propuesta para ocupar ${roles} en ${v}.`,
    closed: "No pudimos responder a su propuesta a tiempo, as\xED que la cerramos. Gracias por su tiempo y su cuidado.",
    quest: (url) => `- Tome una misi\xF3n: ${url}`,
    page: (link) => `La p\xE1gina de su propuesta: ${link}`,
    signed: (team) => `Con cari\xF1o,
El equipo de ${team}`
  },
  adopt: {
    subject: (v, anchor) => `${anchor ? `El ${anchor}` : v} acept\xF3 su propuesta`,
    // needs-native-review: new words, 16 Nov 2026
    headline: (v, roles, forWhen, anchor) => `${anchor ? `El ${anchor}` : v} acept\xF3 su propuesta para ocupar ${roles}${forWhen ? ` ${forWhen}` : ""}.`,
    // needs-native-review: new words, 16 Nov 2026
    forThisMoon: "esta luna",
    forNextSeason: "la pr\xF3xima temporada",
    inviteIntro: "Aqu\xED est\xE1 su invitaci\xF3n. Use el bot\xF3n para crear su perfil, o abra este enlace:",
    inviteWorks: (days, when) => `Funciona una sola vez y dura ${days} d\xEDas. ${when}`,
    signIn: (when) => `Inicie sesi\xF3n con este correo para ver sus roles. ${when}`,
    moonRuns: (from, to) => `Sus roles van del ${from} hasta la pr\xF3xima luna nueva, el ${to}.`,
    seasonStarts: (season, startsOn) => `Sus roles comienzan cuando empieza ${season || "la pr\xF3xima temporada"}, el ${startsOn}.`,
    firstDay: "el primer d\xEDa de la temporada",
    nextSeasonName: "la pr\xF3xima temporada",
    nextAfterProfile: "Despu\xE9s revise su perfil. All\xED aparecen sus tareas cuando empiece su rol, y es donde hacemos nuestras sesiones y seguimos nuestro trabajo juntos.",
    button: "Cree su perfil",
    startDay: (day) => `Usted empieza el ${day}.`,
    // needs-native-review: the start day, 27 Nov 2026
    startSooner: (role) => role ? `Si ${role} le pide empezar antes, le escribir\xE1.` : "Si el equipo le pide empezar antes, le escribir\xE1.",
    startToday: (day) => `Sus roles empiezan hoy, ${day}.`,
    // needs-native-review: start now, 28 Nov 2026
    allHands: (when) => `Ese d\xEDa, acomp\xE1\xF1enos en nuestra reuni\xF3n general, ${when}.`,
    allHandsNext: (when) => `Acomp\xE1\xF1enos en nuestra pr\xF3xima reuni\xF3n general, ${when}.`,
    // needs-native-review: start now, 28 Nov 2026
    seasonRunsTo: (to) => `Sus roles duran hasta el ${to}.`,
    // needs-native-review: a season role started now, 28 Nov 2026
    moonEndsFirst: (to) => `Sus roles de esta luna duran hasta el ${to}, antes de esa reuni\xF3n. En su \xFAltima semana puede pedir continuar en la pr\xF3xima luna.`,
    // needs-native-review: a moon role started now, 28 Nov 2026
    allHandsLink: (link) => `La videollamada: ${link}`,
    buddy: (name, role) => `Su acompa\xF1ante de inicio es ${name}${role ? ` (${role})` : ""}. Le ayudar\xE1 en su primera semana.`,
    allHandsTitle: "Reuni\xF3n general",
    signFirst: () => "Antes de ocupar su rol, alin\xE9ese con la Carta de Amor, el acuerdo de membres\xEDa de la aldea. Alinearse con ella le hace miembro, con voz en las decisiones de la aldea:",
    // check: "Love Letter" name, "alinearse", "membresía"; needs-native-review: new words, 16 Nov 2026
    headlineReviewed: (v, roles, anchor) => `${anchor ? `El ${anchor}` : "El c\xEDrculo"} acept\xF3 su propuesta: nos encantar\xEDa que ocupe ${roles} en ${v}. Bienvenida, bienvenido.`,
    // needs-native-review: the voice pass, 27 Nov 2026
    headlineReviewedPlain: (v, roles) => `El c\xEDrculo dio su consentimiento: nos encantar\xEDa que ocupe ${roles} en ${v}. Bienvenida, bienvenido.`,
    // check: the welcome, said to anyone
    firstCycle: "Empezamos con un primer ciclo juntos, y al terminar, cualquiera de las dos partes puede decidir cerrarlo ah\xED."
  },
  declined: {
    subject: (v) => `Gracias por su propuesta a ${v}`,
    // needs-native-review: the declined letter softened, 11 Dec 2026
    thanks: (roles, v) => `Gracias por proponerse para ocupar ${roles} en ${v}, y por el tiempo y el coraz\xF3n que puso en ello.`,
    // needs-native-review: 11 Dec 2026
    notThisTime: "Esta vez no le ofrecemos este rol. No es un no a usted: elegimos a la persona que encaja m\xE1s de cerca con lo que este rol necesita ahora.",
    // needs-native-review: 11 Dec 2026
    stayClose: "Nos alegra que nos haya encontrado. Si quiere seguir cerca, aqu\xED hay tres maneras de entrar:",
    quest: (url) => `Tome una misi\xF3n: ${url}`,
    roles: (url) => `Mire otros roles abiertos: ${url}`,
    again: "O vuelva a proponer la pr\xF3xima temporada. Nos dar\xE1 gusto leerle.",
    againOwn: "Puede volver a proponer la pr\xF3xima temporada. Nos dar\xE1 gusto leerle."
    // needs-native-review: new words, 16 Nov 2026
  },
  page: {
    declinedHeading: "Gracias por proponerse",
    declinedLine: "Esta vez no podemos decir que s\xED, y nos alegra que nos haya encontrado. Si quiere seguir cerca:",
    quests: "Tome una misi\xF3n",
    roles: "Mire otros roles abiertos",
    again: "O vuelva a proponer la pr\xF3xima temporada.",
    noteHeading: "Una nota para usted"
  },
  // needs-native-review: the whole status block below
  status: {
    heading: "D\xF3nde est\xE1 su propuesta",
    headingApplication: "D\xF3nde est\xE1 su propuesta",
    kicker: "Su propuesta",
    missing: "Ese enlace no corresponde a ninguna propuesta. Revise el enlace de su correo.",
    // needs-native-review: the page could not be read, and how it opens, 23 Dec 2026
    unread: { heading: "No pudimos abrir su propuesta en este momento", line: "Est\xE1 a salvo con nosotros. Int\xE9ntelo de nuevo en un momento.", again: "Intentar de nuevo" },
    locked: { line: "Esta p\xE1gina se abre con el enlace que le enviamos por correo, o al iniciar sesi\xF3n.", signIn: "Iniciar sesi\xF3n" },
    // needs-native-review: "send me my link again", 30 Nov 2026
    linkAgain: {
      lede: "\xBFPerdi\xF3 el enlace, o dej\xF3 de funcionar? Escriba el correo con el que hizo su propuesta y se lo enviamos de nuevo.",
      label: "Su correo",
      button: "Env\xEDenme mi enlace de nuevo",
      sent: "Si ese correo tiene una propuesta con nosotros, su enlace ya va en camino. Revise su bandeja de entrada en unos minutos.",
      tooMany: "Son muchos intentos por ahora. Int\xE9ntelo de nuevo en una hora.",
      failed: "No se pudo enviar. Revise su conexi\xF3n e int\xE9ntelo de nuevo.",
      // needs-native-review: 23 Dec 2026
      wrongAddress: "Ese correo no parece correcto. Rev\xEDselo e int\xE9ntelo de nuevo.",
      // needs-native-review: 23 Dec 2026
      subject: "El enlace a la p\xE1gina de su propuesta",
      text: "Aqu\xED est\xE1 el enlace a la p\xE1gina de su propuesta, como lo pidi\xF3. Muestra en qu\xE9 punto est\xE1 su propuesta y qu\xE9 sigue."
    },
    nextLabel: "Lo que sigue",
    by: (day) => `Para el ${day}`,
    step: {
      confirmed: "Recibida",
      first_reply: "Primera respuesta",
      review: "Nuestra revisi\xF3n",
      invited: "Invitaci\xF3n",
      not_invited: "Nuestra respuesta",
      interview: "Conversaci\xF3n",
      scores_in: "Conversaciones terminadas",
      consent: "El consentimiento del c\xEDrculo",
      decided: "Decisi\xF3n",
      first_cycle: "Primer ciclo",
      cleared: "Resuelta"
    },
    received: "Recibida",
    firstReply: "Primera respuesta",
    review: "Nuestra revisi\xF3n",
    invitation: "Invitaci\xF3n",
    firstCycle: "Primer ciclo",
    conversationWith: (role, minutes) => `Conversaci\xF3n con ${role} (${minutes} minutos)`,
    consent: "El consentimiento del c\xEDrculo",
    decision: "Decisi\xF3n",
    stateDone: "hecho",
    stateNow: "ahora",
    stateLater: "despu\xE9s",
    move: {
      firstReply: "Nos toca a nosotros: el rol que da la bienvenida a las personas le escribe para que reserve un momento para conversar.",
      // needs-native-review: new words, 12 Nov 2026
      interview: (role, minutes) => `Nos toca a nosotros: ${role} conversa con usted unos ${minutes} minutos y luego deja una nota.`,
      interviewWaiting: "Nos toca a nosotros: la siguiente conversaci\xF3n se abre cuando la anterior est\xE9 escrita. Usted la reserva en el horario que elija.",
      // needs-native-review: new words, 12 Nov 2026
      consent: "Nos toca a nosotros: el c\xEDrculo valora su propuesta y da su consentimiento, o dice qu\xE9 falta.",
      adopted: "Le toca a usted: crear su cuenta. El enlace para hacerlo est\xE1 en su correo.",
      adoptedAccount: "Inicie sesi\xF3n para ver sus roles.",
      // needs-native-review: QA round 5
      withdrawn: "No hace falta nada m\xE1s. Usted retir\xF3 esta propuesta.",
      declined: "No hace falta nada m\xE1s de su parte. Ya respondimos.",
      review: "Nos toca a nosotros: leemos su propuesta con cuidado, y luego le invitamos a las conversaciones o le escribimos para darle las gracias.",
      decision: "Nos toca a nosotros: el c\xEDrculo lo considera todo y decide por consentimiento. Le escribimos con su respuesta.",
      notInvited: "No hace falta nada m\xE1s de su parte. Ya le escribimos.",
      closed: "No hace falta nada m\xE1s de su parte. Esta propuesta est\xE1 cerrada."
      // needs-native-review: new words, 15 Nov 2026
    },
    // needs-native-review: the closed card and the new-invitation door, new words, 15 Nov 2026
    closed: {
      step: "Cerrada",
      heading: "Esta propuesta est\xE1 cerrada",
      line: "No pudimos responderla a tiempo. Gracias por su tiempo y su inter\xE9s. Le invitamos a explorar:",
      quests: "Explorar misiones",
      roles: "Ver los roles abiertos"
    },
    newInvitation: {
      heading: "\xBFNecesita una nueva invitaci\xF3n?",
      line: "Su invitaci\xF3n para unirse al equipo venci\xF3. Pida una nueva, y el equipo que env\xEDa las invitaciones le escribir\xE1.",
      ask: "Env\xEDame una nueva invitaci\xF3n",
      asked: "Gracias. Ya avisamos al equipo, y le escribir\xE1n.",
      failed: "No se pudo enviar. Int\xE9ntelo de nuevo."
    },
    notInvited: {
      heading: "Gracias por su propuesta",
      line: "Esta vez no podemos decir que s\xED. Gracias por su tiempo y por el cuidado que puso. Nos encantar\xEDa que siga cerca:",
      // needs-native-review: ruling 12, 27 Nov 2026
      program: (name) => name,
      quests: "Tome una misi\xF3n",
      events: "Venga a un evento",
      roles: "Ver los roles",
      // needs-native-review: ruling 12, 27 Nov 2026
      nextSeason: (name, day) => `Nuestros roles se abren de nuevo cada temporada. ${name ? `${name} empieza` : "La pr\xF3xima temporada empieza"} el ${day}, y puede hacer una propuesta de nuevo.`
      // needs-native-review: ruling 12, 27 Nov 2026
    },
    booking: {
      label: "C\xF3mo se agendan las conversaciones",
      // needs-native-review: new words, 12 Nov 2026
      order: (roles) => roles.length <= 1 ? `Despu\xE9s de la invitaci\xF3n, usted reserva la conversaci\xF3n${roles[0] ? ` con ${roles[0]}` : ""} en el horario que elija.` : `Despu\xE9s de la invitaci\xF3n, usted reserva cada conversaci\xF3n en los horarios que elija, en este orden: primero ${roles[0]}, luego ${roles.slice(1).join(", luego ")}. Cada una se abre cuando la anterior est\xE9 escrita.`,
      bookNow: (role) => `Reserve con ${role}`,
      // needs-native-review: the role only, 27 Nov 2026
      writeNow: (role) => `Le escribiremos con horarios para su conversaci\xF3n con ${role}.`
    },
    // needs-native-review: the six stages, 27 Nov 2026
    six: {
      names: { received: "Recibida", review: "Nuestra revisi\xF3n", references: "Referencias y propuesta", final_interview: "Conversaci\xF3n final", agreement: "Acuerdo", start: "Inicio" },
      move: {
        received: "Tenemos su propuesta. Ahora sigue nuestra revisi\xF3n.",
        review: "Estamos leyendo su propuesta. Si la preseleccionamos, aqu\xED mismo reserva su primera conversaci\xF3n.",
        reviewBook: (role) => `Su propuesta est\xE1 preseleccionada. Reserve abajo su conversaci\xF3n con ${role}.`,
        reviewInvited: (role) => `Reserve abajo su primera conversaci\xF3n con ${role}. Es parte de nuestra revisi\xF3n.`,
        references: "Esto es lo que toca en este paso. Cada cosa tiene su bot\xF3n abajo.",
        referencesTalk: () => "Esto es lo que toca en este paso. Cada cosa tiene su bot\xF3n abajo.",
        referencesFixed: "Esto es lo que toca en este paso. Cada cosa tiene su bot\xF3n abajo.",
        referencesFixedTalk: () => "Esto es lo que toca en este paso. Cada cosa tiene su bot\xF3n abajo.",
        referencesInTalk: (role) => `Sus referencias ya llegaron. Ahora reserve abajo su conversaci\xF3n con ${role}.`,
        referencesInFollow: (role) => `Sus referencias ya llegaron. ${role ?? "El equipo"} est\xE1 por contactarlas.`,
        referencesInMove: (role) => `Sus referencias ya llegaron. ${role ?? "El equipo"} le pasa ahora a su conversaci\xF3n final.`,
        final: (role) => role ? `Reserve su conversaci\xF3n final con ${role}. Es una oportunidad para conectar con la fuente de esta aldea. Traiga su propuesta lo mejor que pueda, y siga mejor\xE1ndola.` : "Su conversaci\xF3n final se abre aqu\xED pronto. Es una oportunidad para conectar con la fuente de esta aldea. Siga mejorando su propuesta.",
        toCircle: (anchor) => `Su conversaci\xF3n final est\xE1 escrita. Cambie su solicitud si lo necesita y luego env\xEDela a ${anchor ?? "el c\xEDrculo"}. Queda fija una vez que la env\xEDe.`,
        // needs-native-review: Q78, 9 Dec 2026
        agreementWaiting: (anchor, days) => `Su propuesta est\xE1 con ${anchor ? /^(el|la)\s/i.test(anchor) ? anchor : `el ${anchor}` : "el c\xEDrculo"}. Cada persona en \xE9l dice si da su consentimiento en un plazo de dos d\xEDas h\xE1biles; todo el paso suele tomar hasta ${days === 1 ? "1 d\xEDa" : `${days} d\xEDas`}.`,
        // needs-native-review: the lead's words, 30 Nov 2026
        agreement: (anchor) => `${anchor ?? "El c\xEDrculo"} le envi\xF3 una contraoferta. Responda cada cambio abajo, y seguimos hasta llegar a un acuerdo.`,
        agreementAnswered: (anchor) => `Ya tenemos sus respuestas. ${anchor ? /^(el|la)\s/i.test(anchor) ? cap(anchor) : `El ${anchor}` : "El c\xEDrculo"} las lee ahora, y le escribiremos por correo.`,
        // needs-native-review: 23 Dec 2026
        start: "\xA1Le damos la bienvenida! Usted empieza con los t\xE9rminos acordados. Sus tareas aparecen en su perfil."
      },
      tasks: {
        heading: "Qu\xE9 hacer en este paso",
        add: "Agregar sus referencias",
        references: "Sus referencias",
        proposal: "Su propuesta",
        conversation: (role) => role ? `Su conversaci\xF3n con ${role}` : "Su siguiente conversaci\xF3n",
        todo: "Por hacer",
        sent: "Hecho",
        open: "Puede actualizarla",
        fixed: "Fija",
        book: "Por reservar",
        notYet: "Se abre cuando est\xE9 lista",
        edit: "Editar sus referencias",
        refine: "Cambiar su solicitud",
        done: "Hecho",
        sendLabel: (anchor) => `Enviarla a ${anchor ?? "el c\xEDrculo"}`,
        // needs-native-review: ruling 7, 27 Nov 2026
        sendRow: (anchor) => `Su propuesta va ${anchor ? `al ${anchor}` : "al c\xEDrculo"}`,
        // needs-native-review: ruling 7, 27 Nov 2026
        sendState: "Cuando est\xE9 lista",
        // needs-native-review: ruling 7, 27 Nov 2026
        sendAsk: (anchor) => `\xBFEnv\xEDa su propuesta a ${anchor ?? "el c\xEDrculo"} ahora? Queda fija desde ese momento.`,
        // needs-native-review: ruling 7, 27 Nov 2026
        sendYes: "Enviarla",
        // needs-native-review: ruling 7, 27 Nov 2026
        sendKeep: "Todav\xEDa no",
        // needs-native-review: ruling 7, 27 Nov 2026
        sendFailed: "No se envi\xF3. Int\xE9ntelo de nuevo en un momento.",
        // needs-native-review: ruling 7, 27 Nov 2026
        terms: "La contraoferta",
        // needs-native-review: QA round 4, 27 Nov 2026
        answer: "Responder la contraoferta",
        // needs-native-review: QA round 4, 27 Nov 2026
        changeAnswers: "Cambiar sus respuestas"
        // needs-native-review: 23 Dec 2026
      },
      refine: {
        eyebrow: "Su propuesta",
        heading: "Tal como la envi\xF3",
        // needs-native-review: Q78, 9 Dec 2026
        line: "D\xE9jela lo m\xE1s firme que pueda. Puede seguir actualiz\xE1ndola, tambi\xE9n despu\xE9s de su conversaci\xF3n final, hasta que pase al c\xEDrculo para su revisi\xF3n. Guardamos cada versi\xF3n anterior.",
        why: "Por qu\xE9 usted, y por qu\xE9 ahora",
        aim: "Su objetivo en este rol, en una l\xEDnea",
        save: "Guardar mi propuesta",
        saved: "Guardada. Tambi\xE9n guardamos su versi\xF3n anterior.",
        frozen: "Su propuesta qued\xF3 fija porque ya est\xE1 con el c\xEDrculo para su revisi\xF3n. Cualquier cambio pasa por la respuesta del c\xEDrculo.",
        failed: "No se pudo guardar. Int\xE9ntelo de nuevo.",
        versions: (n) => n === 1 ? "Se guarda 1 versi\xF3n anterior." : `Se guardan ${n} versiones anteriores.`
      },
      // needs-native-review: the village's averages, 27 Nov 2026
      average: {
        reply: (d) => d === 1 ? "Nuestra revisi\xF3n suele tomar alrededor de un d\xEDa." : `Nuestra revisi\xF3n suele tomar alrededor de ${d} d\xEDas.`,
        stage: (d) => d === 1 ? "Este paso suele tomar alrededor de un d\xEDa." : `Este paso suele tomar alrededor de ${d} d\xEDas.`
        // needs-native-review: QA round 5
      }
    },
    references: {
      none: "No dio referencias, as\xED que haremos una verificaci\xF3n de antecedentes. Usted acept\xF3 cuando envi\xF3 su propuesta. Nosotros cubrimos su costo y no contactamos a nadie antes de nuestra primera conversaci\xF3n con usted.",
      some: (n) => `Dio ${n} ${n === 1 ? "referencia" : "referencias"}. Contactamos a las referencias solo despu\xE9s de nuestra primera conversaci\xF3n, y solo con su visto bueno.`
    },
    // needs-native-review: the reference form, new words, 19 Nov 2026
    referenceForm: {
      step: "Referencias",
      heading: "Sus referencias",
      line: "Est\xE1 en nuestra lista corta. Agregue a las personas vinculadas con este trabajo que le conocen, idealmente personas que tambi\xE9n podr\xEDan ser aliadas o socias de la aldea.",
      lineFirstRole: "Este es su primer rol de largo plazo con nosotros, as\xED que pedimos referencias. Agregue a las personas vinculadas con este trabajo que le conocen, idealmente personas que tambi\xE9n podr\xEDan ser aliadas o socias de la aldea.",
      privacy: "Solo las personas que revisan su propuesta, y quien da seguimiento a cada referencia, leen estos datos. Ninguna IA los lee. Se borran con su propuesta.",
      name: "Su nombre",
      contact: "C\xF3mo contactarla",
      contactHint: "Un correo electr\xF3nico o un n\xFAmero de tel\xE9fono.",
      email: "Su correo",
      whatsapp: "N\xFAmero de WhatsApp",
      usPhone: "Tel\xE9fono de EE. UU.",
      signal: "N\xFAmero o usuario de Signal (como nombre.01)",
      // needs-native-review: QA round 4, 27 Nov 2026
      channelsHint: "Necesitamos su correo, y adem\xE1s al menos uno de estos tres para contactarla.",
      tellThem: "Por favor, avise a sus referencias que nos pondremos en contacto.",
      editLine: "\xBFQuiere cambiarlas? Env\xEDe la lista de nuevo y reemplaza la que dio. Puede hacerlo hasta que las contactemos.",
      reached: (n, done2) => done2 ? `Referencia ${n}: contactada` : `Referencia ${n}: a\xFAn sin contactar`,
      how: "C\xF3mo le conoce",
      ally: "Por qu\xE9 podr\xEDa ser aliada o socia (opcional)",
      allyHint: "Lo que podr\xEDa aportar a la aldea, o c\xF3mo podr\xEDa trabajar con nosotros.",
      howMany: "D\xE9 al menos dos referencias. Preferimos tres.",
      add: "Agregar otra referencia",
      remove: (n) => `Quitar la referencia ${n}`,
      row: (n) => `Referencia ${n}`,
      send: "Enviar mis referencias",
      sent: "Gracias. Ya tenemos sus referencias.",
      given: (n) => `Dio ${n} ${n === 1 ? "referencia" : "referencias"}. \xA1Gracias!`,
      failed: "No se envi\xF3. Int\xE9ntelo de nuevo.",
      errors: {
        none: "D\xE9 al menos dos referencias.",
        too_few: "D\xE9 al menos dos referencias. Preferimos tres.",
        too_many: "Agregue hasta diez referencias.",
        needs_all: "D\xE9 a cada referencia un nombre y c\xF3mo le conoce. O vac\xEDe la fila.",
        email: "D\xE9 el correo de cada referencia.",
        channel: "D\xE9 a cada referencia un n\xFAmero de WhatsApp, un tel\xE9fono de EE. UU. o un n\xFAmero de Signal, adem\xE1s de su correo.",
        contact: "Uno de esos n\xFAmeros no parece correcto. Rev\xEDselo e int\xE9ntelo de nuevo.",
        twice: "Agreg\xF3 la misma referencia dos veces.",
        too_long: "Una de las respuestas es demasiado larga. H\xE1gala m\xE1s corta."
      }
    },
    private: "Esta p\xE1gina muestra solo los pasos. Lo que anotan las personas que conversan con usted se queda con ellas.",
    // needs-native-review: the withdraw button, 27 Nov 2026
    terms: {
      eyebrow: "T\xE9rminos",
      // needs-native-review: QA round 5
      heading: "Cambiamos algunos de los t\xE9rminos",
      // needs-native-review: QA round 5
      line: "Aqu\xED est\xE1 nuestra nueva redacci\xF3n junto a lo que usted respondi\xF3. Lo que no cambiamos queda como usted lo acept\xF3.",
      // needs-native-review: QA round 5
      ours: "Nuestra redacci\xF3n ahora",
      // needs-native-review: QA round 5
      yours: "Lo que usted respondi\xF3",
      // needs-native-review: QA round 5
      accept: "Acepto",
      // needs-native-review: QA round 5
      talk: "Conversemos",
      // needs-native-review: QA round 5
      notAnswered: "Usted no respondi\xF3 este punto.",
      // needs-native-review: QA round 5
      talkAbout: "\xBFDe qu\xE9 le gustar\xEDa conversar?",
      // needs-native-review: QA round 5
      waiting: "Esperamos su respuesta.",
      // needs-native-review: QA round 5
      send: "Enviar mis respuestas",
      // needs-native-review: QA round 5
      saved: "Gracias. Tenemos sus respuestas.",
      // needs-native-review: QA round 5
      failed: "No se guard\xF3. Int\xE9ntelo de nuevo.",
      // needs-native-review: QA round 5
      commitment: "Dedicaci\xF3n"
      // needs-native-review: QA round 5
    },
    closedLink: "Esta propuesta est\xE1 cerrada, y sus datos se eliminaron. Puede hacer una propuesta de nuevo cuando quiera.",
    // needs-native-review: QA round 5
    adoptedLine: {
      account: "El c\xEDrculo dijo que s\xED. Nos encantar\xEDa tenerle en el equipo. Inicie sesi\xF3n para ver sus roles.",
      // needs-native-review: QA round 5
      invite: "El c\xEDrculo dijo que s\xED. Nos encantar\xEDa tenerle en el equipo. Su invitaci\xF3n para crear su cuenta est\xE1 en su correo.",
      // needs-native-review: QA round 5
      plain: "El c\xEDrculo dijo que s\xED. Nos encantar\xEDa tenerle en el equipo.",
      // needs-native-review: QA round 5
      signIn: "Inicie sesi\xF3n para ver sus roles"
      // needs-native-review: QA round 5
    },
    objections: {
      heading: "Lo que plante\xF3 el c\xEDrculo",
      // needs-native-review: the objections' reasons, 27 Nov 2026
      line: "Sus razones, en sus palabras. No se nombra a nadie."
      // needs-native-review: the objections' reasons, 27 Nov 2026
    },
    withdraw: {
      step: "Retirada",
      // needs-native-review: QA round 4, 27 Nov 2026
      button: "Retirar mi propuesta",
      ask: "\xBFLa retira? Esto cierra su propuesta, y puede hacer una propuesta de nuevo cuando quiera.",
      yes: "S\xED, retirarla",
      keep: "Mantenerla",
      failed: "No se pudo. Int\xE9ntelo de nuevo."
    },
    // needs-native-review: "erase my details", 30 Nov 2026
    erase: {
      button: "Borrar mis datos",
      ask: "\xBFBorra sus datos? Su nombre, correo, referencias, archivos y grabaciones se eliminan ahora, y esta propuesta se cierra. No se puede deshacer, y este enlace deja de funcionar.",
      yes: "S\xED, b\xF3rrelos",
      keep: "Conservarlos",
      failed: "No se pudo completar. Int\xE9ntelo de nuevo.",
      // needs-native-review: the backup sentence, 14 Dec 2026
      backups: (days) => `Las copias de seguridad guardan una copia anterior hasta ${days} d\xEDas, y despu\xE9s tambi\xE9n se borra.`
    },
    wait: {
      heading: "Mientras espera",
      line: "La aldea est\xE1 abierta para usted. Aqu\xED hay tres formas de conocerla:",
      quests: "Tome una misi\xF3n",
      map: "Mire el mapa vivo",
      events: "Venga a un evento"
    }
  }
};
var LANGUAGES = { en, es };
var STATUS_LINK_STARTS = APPLICANT_LANGUAGES.flatMap((l) => [LANGUAGES[l].keepStatusLink.slice(0, 21), LANGUAGES[l].statusLinkLine("").slice(0, 21)]);

// shared/roleSigns.ts
var ms = (s) => {
  if (s === null || s === void 0) return null;
  const t = s instanceof Date ? s.getTime() : new Date(s).getTime();
  return Number.isNaN(t) ? null : t;
};
var inWindow = (s, w) => {
  const t = ms(s);
  return t !== null && t >= w.from.getTime() && t < w.to.getTime();
};
var DAY_MS2 = 864e5;
var ANSWER_DAYS = 2;
var NEWCOMER_DAYS = 7;
function listOf(v) {
  if (Array.isArray(v)) return v.filter((s) => typeof s === "string" && s.trim());
  if (typeof v !== "string" || !v.trim()) return [];
  try {
    const parsed = JSON.parse(v);
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === "string" && !!s.trim()) : [];
  } catch {
    return [];
  }
}
function answeredInTime(rows, w) {
  let n = 0;
  let of = 0;
  for (const r of rows) {
    if (!inWindow(r.created_at, w)) continue;
    const created = new Date(ms(r.created_at));
    const decided = ms(r.decided_at);
    if (decided !== null && isWithinBusinessDays(created, new Date(decided), ANSWER_DAYS, w.timeZone)) {
      n += 1;
      of += 1;
      continue;
    }
    const stillOpen = decided === null && isWithinBusinessDays(created, w.to, ANSWER_DAYS, w.timeZone);
    if (!stillOpen) of += 1;
  }
  return { n, of };
}
var DEFS = [
  {
    key: "applications-answered",
    label: "Role applications answered within 2 business days",
    countedFrom: "Counted from when each role application was filed and when it was decided.",
    window: "cycle",
    reads: ["seat_applications"],
    count(rows, w) {
      const live = rows.seat_applications.filter((r) => r.status !== "withdrawn");
      return { ...answeredInTime(live, w), source: "seat_applications.created_at, seat_applications.decided_at" };
    }
  },
  {
    key: "season-plans-filed",
    label: "Season plans filed",
    countedFrom: "Counted from the season plans members have filed, against every member.",
    window: "state",
    reads: ["season_plans", "users", "season_id"],
    count(rows, w) {
      const members = new Set(rows.users.map((u) => u.id));
      const filed = new Set(
        rows.season_plans.filter((p) => p.season_id === rows.season_id && members.has(p.user_id)).filter((p) => {
          const t = ms(p.filed_at);
          return t !== null && t < w.to.getTime();
        }).map((p) => p.user_id)
      );
      return { n: filed.size, of: members.size, source: "season_plans.filed_at, users.id" };
    }
  },
  {
    key: "newcomers-active",
    label: "Newcomers active within 7 days",
    countedFrom: "Counted from each newcomer's join date to their first quest claim or first role.",
    window: "cycle",
    reads: ["users", "quest_claims", "org_role_assignments"],
    count(rows, w) {
      const firstAct = /* @__PURE__ */ new Map();
      const note = (id, s) => {
        const t = ms(s);
        if (!id || t === null) return;
        const was = firstAct.get(id);
        if (was === void 0 || t < was) firstAct.set(id, t);
      };
      for (const c of rows.quest_claims) note(c.user_id, c.claimed_at);
      for (const a of rows.org_role_assignments) note(a.user_id, a.started_at);
      let n = 0;
      let of = 0;
      for (const u of rows.users) {
        if (!inWindow(u.joined_at, w)) continue;
        const joined = ms(u.joined_at);
        const deadline = joined + NEWCOMER_DAYS * DAY_MS2;
        const act = firstAct.get(u.id);
        const active = act !== void 0 && act >= joined && act <= deadline;
        if (active) {
          n += 1;
          of += 1;
        } else if (deadline <= w.to.getTime()) {
          of += 1;
        }
      }
      return { n, of, source: "users.joined_at, quest_claims.claimed_at, org_role_assignments.started_at" };
    }
  },
  {
    key: "community-quests-finished",
    label: "Community quests finished",
    countedFrom: "Counted from quest claims the village consented to as done.",
    window: "cycle",
    reads: ["quest_claims"],
    count(rows, w) {
      const n = rows.quest_claims.filter((c) => c.status === "consented" && inWindow(c.consented_at, w)).length;
      return { n, source: "quest_claims.status, quest_claims.consented_at" };
    }
  },
  {
    key: "roles-with-card-and-term",
    label: "Roles with a full card and a term",
    countedFrom: "Counted from each active role's aim, domain and accountabilities, and a term on its holding.",
    window: "state",
    reads: ["org_roles", "org_role_assignments"],
    count(rows, w) {
      const now = w.to.getTime();
      const termed = new Set(
        rows.org_role_assignments.filter((a) => {
          const ended = ms(a.ended_at);
          return (ended === null || ended > now) && ms(a.term_ends_at) !== null;
        }).map((a) => a.org_role_id)
      );
      const active = rows.org_roles.filter((r) => r.active === true || r.active === 1);
      const n = active.filter(
        (r) => !!r.aim?.trim() && !!r.domain?.trim() && listOf(r.accountabilities).length > 0 && termed.has(r.id)
      ).length;
      return {
        n,
        of: active.length,
        source: "org_roles.aim, org_roles.domain, org_roles.accountabilities, org_role_assignments.term_ends_at"
      };
    }
  },
  {
    key: "org-drafts-decided",
    label: "Org chart drafts decided within 2 business days",
    countedFrom: "Counted from when each org chart draft was opened and when it was published.",
    window: "cycle",
    reads: ["org_drafts"],
    count(rows, w) {
      const decidable = rows.org_drafts.filter((d) => d.status !== "withdrawn").map((d) => ({ created_at: d.created_at, decided_at: d.published_at }));
      return { ...answeredInTime(decidable, w), source: "org_drafts.created_at, org_drafts.published_at" };
    }
  },
  {
    key: "circle-met",
    label: "Times the circle met",
    countedFrom: "Counted from live sessions that two or more people joined.",
    window: "cycle",
    reads: ["live_sessions", "live_session_people"],
    count(rows, w) {
      const people = /* @__PURE__ */ new Map();
      for (const p of rows.live_session_people) {
        const set = people.get(p.session_id) ?? /* @__PURE__ */ new Set();
        set.add(p.member_no);
        people.set(p.session_id, set);
      }
      const n = rows.live_sessions.filter(
        (s) => inWindow(s.created_at, w) && (rows.circle_id === void 0 || s.circle_id === rows.circle_id) && (people.get(s.id)?.size ?? 0) >= 2
      ).length;
      return { n, source: "live_sessions.created_at, live_session_people.member_no" };
    }
  },
  {
    key: "decisions-recorded",
    label: "Decisions recorded",
    countedFrom: "Counted from decisions a live session agreed by consent.",
    window: "cycle",
    reads: ["live_session_entries"],
    count(rows, w) {
      const n = rows.live_session_entries.filter((e) => e.kind === "decision" && e.status === "done" && inWindow(e.created_at, w)).length;
      return { n, source: "live_session_entries.kind, live_session_entries.status, live_session_entries.created_at" };
    }
  }
];
var SIGNS = Object.fromEntries(DEFS.map((d) => [d.key, d]));

// shared/termsWords.ts
var TERM_KEYS = ["term", "clocks", "rhythm", "allowance", "bonus", "goals", "scoreboard", "ending"];
var TERM_LABELS = {
  term: "Term",
  clocks: "Clocks",
  rhythm: "Rhythm",
  allowance: "Allowance",
  bonus: "Bonus",
  goals: "Goals",
  scoreboard: "Scoreboard",
  ending: "Ending"
};
var TERM_NOTE_MAX = APPLY_TEXT.termNote;

// shared/seatSettings.ts
var PAY_SHAPE_LIMITS = { shares: 5, labelChars: 40 };
var LIMITS = {
  gatherings: 6,
  /** The most measures a stored scoreboard is READ with. A new write holds 2 to 4 (`MEASURES_NEW`). */
  scoreMeasures: 8,
  noteChars: 300,
  wordsChars: 200,
  labelChars: 60,
  measureChars: 120,
  noticeDays: 365,
  lengthMoons: 13,
  questsPerMoon: 12,
  /** Whole minor units. A ceiling far above any stipend, to refuse typos. */
  amountMinor: 1e12
};
var MEASURES_NEW = { min: 2, max: 4 };
var MEASURES_NEW_MESSAGE = `Name ${MEASURES_NEW.min} to ${MEASURES_NEW.max} measures of how we'll know it's working.`;
var PAYMENT_DETAIL_MESSAGE = "This looks like a bank or card number. Payment details are never stored in a role's terms.";
var SETTINGS_WORDS = {
  notAKey: (key) => `"${key}" is not one of this group's settings.`,
  voiceNever: "Voice is never a term of a role. Every member's say comes from the village's own rules.",
  commitmentUnderClocks: "Commitment is set under Clocks, as commitmentPct, in steps of 10.",
  deferredPay: "Deferred pay is written as a pay kind with a note.",
  tokensNotTerms: "Terms record money in a currency. Tokens are paid through the village's own rules.",
  needsWords: "This needs a few words.",
  notWords: "This needs to be words.",
  tooLong: (max) => `Keep this to ${max} characters.`,
  paymentDetails: PAYMENT_DETAIL_MESSAGE,
  ranksPeople: "A scoreboard measures the work. It never ranks people.",
  wholeOnly: "Whole numbers only.",
  outOfRange: (min, max) => `This runs from ${min} to ${max}.`,
  badDate: "A date reads year, month, day.",
  pickOne: "Pick one.",
  notOffered: "Pick one of the offered choices.",
  yesOrNo: "This is a yes or a no.",
  badCurrency: "A currency is a three letter code.",
  unknownCurrency: (code) => `${code} is not a currency code the platform knows. It is kept as written.`,
  notAGroup: "This group's settings did not arrive as a set of fields.",
  endAndLength: "An end date and a length in moons cannot both be set. Keep one.",
  commitmentSteps: "Commitment runs from 0 to 100 in steps of 10.",
  gatheringsList: "Gatherings arrive as a list.",
  tooManyGatherings: `Up to ${LIMITS.gatherings} standing gatherings.`,
  pickDay: "Pick a day.",
  badTime: "A time reads hours and minutes, 09:30.",
  quietDaysList: "Quiet days arrive as a list.",
  quietDayOnce: "Each quiet day once.",
  badTimeZone: "That is not a time zone name.",
  unpaidNoAmount: "An unpaid or honorary role records no amount.",
  tbdNoAmount: "Open for negotiation records no amount yet. Pick fixed or a range once it is agreed.",
  rangeNeedsBounds: "A range records its lowest and highest amounts.",
  boundsNeedRange: "Lowest and highest amounts belong to a range.",
  highestBelowLowest: "The highest amount is below the lowest.",
  badSplit: `A split is up to ${PAY_SHAPE_LIMITS.shares} shares, each a label and a whole percent, adding to no more than 100.`,
  mostBelowFewest: "The most tasks a moon is below the fewest.",
  doneWhenAlwaysOn: "Every task has a done when. That part is always on.",
  measuresList: "Measures arrive as a list.",
  tooManyMeasures: `Up to ${LIMITS.scoreMeasures} measures.`,
  notASign: "That is not a sign the platform can count.",
  measuresNew: MEASURES_NEW_MESSAGE,
  presetsList: "Preset provenance arrives as a list.",
  notAPresetId: "That is not a preset's id.",
  badPresetVersion: "A preset's version is a whole number.",
  onePresetEach: "Each group starts from one preset.",
  wordsShape: "The suggested wordings arrive as one line for each setting.",
  notASet: "A role's settings arrive as a set of groups.",
  otherVersion: "These settings were written for a different version of the platform."
};

// shared/civilDay.ts
var CIVIL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
function dateLocale(locale) {
  const l = String(locale ?? "").trim();
  if (!l || /^en\b/i.test(l) || /-X[AB]$/i.test(l)) return "en-GB";
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([l]).length ? l : "en-GB";
  } catch {
    return "en-GB";
  }
}
function civilDayWords(day, locale) {
  const m = CIVIL_DAY.exec(String(day ?? "").trim());
  if (!m) return String(day ?? "");
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(dateLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  });
}

// shared/proposalGoals.ts
var GOAL_LIMITS = { min: 1, aimMin: 3, aimMax: 5, max: APPLY_COUNTS.goalsPerRole, title: APPLY_TEXT.goalTitle, doneWhen: APPLY_TEXT.goalDoneWhen, text: APPLY_TEXT.goalText };
var GOAL_WORDS = {
  notAList: "Send your goals as a list.",
  needOne: "Add at least one goal for your first moon.",
  tooMany: `Up to ${GOAL_LIMITS.max} goals for a role.`,
  badGoal: "One of your goals could not be read.",
  needTitle: (n) => `Name goal ${n}.`,
  needDoneWhen: (n) => `Say when goal ${n} is done.`,
  tooLong: (what, n) => `${what} is too long. Keep it under ${n} characters.`,
  notTheRole: (n) => `Goal ${n} moves a goal this role does not have. Pick one from the role's own goals.`,
  notASeasonGoal: (n) => `Goal ${n} names a season goal this season does not have.`,
  badDate: (n) => `Write the date for goal ${n} as a day, like 2026-11-16.`,
  dateOutside: (n) => `The date for goal ${n} falls outside this moon.`,
  notThisProposal: (n) => `Goal ${n} names a role that is not in this proposal.`
};

// shared/openProposalCard.ts
var CARD_LIMITS = {
  movesPerRole: APPLY_COUNTS.cardMoves,
  moveText: APPLY_TEXT.cardMoveText,
  target: APPLY_TEXT.cardTarget,
  questsPerRole: GOAL_LIMITS.max,
  quest: GOAL_LIMITS.title,
  doneWhen: GOAL_LIMITS.doneWhen,
  serves: APPLY_COUNTS.cardServes,
  how: APPLY_TEXT.cardHow,
  hours: 80,
  timeZone: 64,
  termsNote: APPLY_TEXT.cardTermsNote
};

// shared/counterOffer.ts
var OFFER_KEYS = [...TERM_KEYS, "commitment"];
var OFFER_LABELS = { ...TERM_LABELS, commitment: "Commitment" };
var OFFER_WORD_MAX = APPLY_TEXT.offerWord;
var OFFER_REVISIONS_MAX = APPLY_COUNTS.offerRevisions;

// shared/proposalAbout.ts
var REFERENCES_MAX = APPLY_COUNTS.references;
var REFERENCES_MIN = APPLY_COUNTS.referencesMin;
var REFERENCE_NAME_MAX = APPLY_TEXT.referenceName;
var REFERENCE_HOW_MAX = APPLY_TEXT.referenceHow;
var REFERENCE_CONTACT_MAX = APPLY_TEXT.referenceContact;
var ABOUT_BASED_MAX = APPLY_TEXT.based;
var ABOUT_LANGUAGES_MAX = APPLY_TEXT.languages;
var ABOUT_STORY_MAX = APPLY_TEXT.story;
var ABOUT_WORDS = {
  referenceNeedsAll: "Give each reference a name, how you know them, and an email or a phone number. Or clear the row.",
  referenceContact: "Give an email address or a phone number we can reach that reference on.",
  tooManyReferences: `Add up to ${REFERENCES_MAX} references.`,
  tooFewReferences: "Give at least two references. We prefer three.",
  sameReferenceTwice: "You added the same reference twice.",
  tooLong: (what, max) => `${what} is too long. Keep it under ${max} characters.`,
  needConsent: "Tick the box to say you agree to the background check, or give at least two references.",
  consentChanged: "The words about the background check changed while you read them. Read them again and tick.",
  /** The deciders' page. */
  shownHeading: "About you, references and background check",
  shownNote: "Only the people who decide this proposal see these. No AI reads them on our side. A decider may translate them on their own device; nothing is sent or saved. They are deleted with the proposal.",
  checkNeededNoReferences: "A background check is needed: no references were given.",
  checkNeededRole: "A background check is needed: a role picked is always background-checked, whatever the references say.",
  checkNotNeeded: "No background check is needed: references were given.",
  consentGiven: (day) => `Consent to the check was given on ${day}.`,
  noConsent: "No consent to a check was recorded.",
  /** The applicant's own page: a count only. */
  given: (n) => n === 0 ? "You gave no references." : n === 1 ? "You gave 1 reference." : `You gave ${n} references.`
};

// shared/proposalAttachments.ts
var PROPOSAL_LINKS_MAX = APPLY_COUNTS.links;
var PROPOSAL_LINK_LABEL_MAX = APPLY_TEXT.linkLabel;
var PROPOSAL_LINK_URL_MAX = APPLY_TEXT.linkUrl;
var PROPOSAL_FILES_MAX = FILES_MAX;
var PROPOSAL_FILE_MAX_BYTES = FILE_MAX_BYTES;
var PROPOSAL_FILE_NAME_MAX = APPLY_TEXT.fileName;
var ATTACHMENT_WORDS = {
  linksHeading: "Links to your work (optional)",
  linksNote: `Up to ${PROPOSAL_LINKS_MAX} links, each starting with https://. We never open them for you.`,
  filesHeading: "Files (optional)",
  filesNote: `Up to ${PROPOSAL_FILES_MAX} files: PDF, Word (.docx), PNG or JPG, ${PROPOSAL_FILE_MAX_BYTES / 1024 / 1024} MB each.`,
  /** The data promise, in one line on the form. */
  promise: "Only the people who decide your proposal can see your links and files. No AI reads them. We delete them when we delete your proposal, or when we remove your name and email.",
  // Refusals, each with what to do.
  /** The whole post, files and recordings together, is over the upload's total. */
  uploadTooBig: "Your files and recordings together are too large to send. Send fewer files, or record shorter answers.",
  /** Too many uploads in flight on this server at once. */
  uploadBusy: "We're receiving a lot of uploads right now. Please try again in a minute.",
  /** A part sent ahead is no longer here (swept after hours unsent, or never arrived). */
  uploadGone: "Something you attached did not reach us whole. Please send again.",
  tooManyLinks: `Add up to ${PROPOSAL_LINKS_MAX} links.`,
  linkNeedsLabel: "Give each link a few words saying what it is.",
  linkLabelTooLong: `Keep each link's label under ${PROPOSAL_LINK_LABEL_MAX} characters.`,
  linkNotHttps: "Each link has to be a full web address starting with https://.",
  linkTooLong: `Each link has to be under ${PROPOSAL_LINK_URL_MAX} characters.`,
  sameLinkTwice: "You added the same link twice.",
  tooManyFiles: `Attach up to ${PROPOSAL_FILES_MAX} files.`,
  fileTooBig: `Each file has to be ${PROPOSAL_FILE_MAX_BYTES / 1024 / 1024} MB or less.`,
  fileWrongType: "Attach PDF, Word (.docx), PNG or JPG files only. The file's contents have to match its name.",
  fileUnreadable: "We couldn't read one of those files. Try attaching it again.",
  // The deciders' page.
  shownHeading: "Links and files",
  shownNote: "Only the people who decide this proposal see these. Open links with care: they lead off this site."
};

// shared/applicantPhoto.ts
var APPLICANT_PHOTO_MAX_BYTES = FILE_MAX_BYTES;
var APPLICANT_SOCIALS_MAX = 4;
var PHOTO_WORDS = {
  // Refusals, each with what to do. The form's own words are in its page (client/src/components/openProposal/ApplicantFaces.tsx).
  photoWrongType: "Choose a photo saved as JPG, PNG or WebP.",
  photoTooBig: `Choose a photo of ${APPLICANT_PHOTO_MAX_BYTES / 1024 / 1024} MB or less.`,
  photoUnreadable: "We couldn't read that photo. Try choosing it again.",
  tooManySocials: `Add up to ${APPLICANT_SOCIALS_MAX} social links.`,
  socialNotHttps: "Each social link has to be a full web address starting with https://.",
  sameSocialTwice: "You added the same social link twice."
};

// shared/applicantText.ts
var range = (pairs) => pairs.map(([a, b]) => a === b ? String.fromCodePoint(a) : `${String.fromCodePoint(a)}-${String.fromCodePoint(b)}`).join("");
var HIDDEN = new RegExp(
  `[${range([[0, 8], [11, 12], [14, 31], [127, 159], [8203, 8203], [8234, 8238], [8288, 8292], [8294, 8297], [65279, 65279], [917504, 917631]])}]`,
  "gu"
);
var INVISIBLE = new RegExp(`[${range([[173, 173], [847, 847], [6158, 6158], [8204, 8207], [65024, 65039]])}\\s]`, "gu");

// shared/openProposals.ts
var OPEN_PROPOSAL_MAX_ROLES = 3;
var KNOW_US_MAX = APPLY_COUNTS.knowUs;
var KNOW_US_TEXT_MAX = APPLY_TEXT.knowUsText;
var SELF_KNOWLEDGE_MAX = APPLY_TEXT.selfKnowledge;
var OPEN_NOTE_MAX = APPLY_TEXT.roleNote;
var OPEN_WHY_MAX = APPLY_TEXT.why;
var OPEN_AIM_MAX = APPLY_TEXT.aim;
var CONVERSATION_WHY_MAX = APPLY_TEXT.conversationWhy;
var OPEN_CONFIRM_HOURS = 48;
var GREETING = new RegExp("^[\\p{L}\\p{M}'\\u2019-]{1,40}$", "u");
var OPEN_ANONYMISE_DAYS = 90;
function andList(items) {
  const clean = items.map((s) => s.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "";
  return `${clean.slice(0, -1).join(", ")} and ${clean[clean.length - 1]}`;
}
var OPEN_WORDS = {
  // The page (the founding-team application since Phase A, 11 Nov 2026).
  heading: (roleName) => `Make a proposal: ${roleName}`,
  chooseHeading: "Join the founding team",
  lede: (season) => `Pick up to ${OPEN_PROPOSAL_MAX_ROLES} roles for ${season}, say what you bring, and send it. You don't need an account.`,
  noSeason: "The village hasn't set its next season yet, so there's nothing to propose for right now. Check back soon.",
  /** The lede when the village's proposals are for the moon. */
  ledeMoon: (from, to) => `Pick up to ${OPEN_PROPOSAL_MAX_ROLES} roles for this moon, from ${from} to the next new moon on ${to}, say what you bring, and send it. You don't need an account.`,
  noCurrentSeason: "The village has no season running right now, so there's nothing to propose for this moon. Check back soon.",
  closed: "This page isn't taking proposals right now.",
  pickRoles: `Pick up to ${OPEN_PROPOSAL_MAX_ROLES} roles`,
  noteLabel: "What you bring to this role",
  whyLabel: "Why you, and why now",
  aimLabel: "Your aim in this role, in a line",
  nameLabel: "Your name",
  emailLabel: "Your email",
  emailNote: "We'll only write to you about this proposal.",
  /** The retention, in one plain line on the form (sheet 19i). */
  keptFor: `If you don't confirm within ${OPEN_CONFIRM_HOURS} hours, we delete what you sent. If the village says no, or says yes and you never make your account, we remove your name and email ${OPEN_ANONYMISE_DAYS} days later.`,
  send: "Send my proposal",
  sent: (email) => `Check ${email}. We sent a link to confirm it's you. Your proposal reaches us once you open it.`,
  confirmed: "Confirmed. Your proposal is with us now, and you'll hear back by email.",
  confirmGone: "That link has run out or was already used. If you opened it before, your proposal is already with us, and the email we sent then has the link to its page. If not, send your proposal again and open the new link within 48 hours.",
  /** The link of a proposal that is over: it says so, and nothing else about it. */
  confirmWithdrawn: "This proposal was withdrawn. You're welcome to make a proposal again any time.",
  confirmCleared: "This proposal is closed, and its details were removed. You're welcome to make a proposal again any time.",
  /** The link of a proposal we kept although its first email failed (server/lib/openProposalKept.ts), pressed after its 48 hours. */
  confirmLate: "That link has run out, and your proposal is with us all the same. There is nothing to send again: we write to you by email.",
  // Refusals, each with what to do.
  needName: "Add your name.",
  needEmail: "Add an email address we can reach you at.",
  /** An address was typed, and it is not one (applicant journey QA, 15 Nov 2026). */
  badEmail: "That doesn't look like an email address. Check it, like name@example.com, and try again.",
  needRole: "Choose the role you are proposing for.",
  tooManyRoles: `One proposal takes up to ${OPEN_PROPOSAL_MAX_ROLES} roles. Remove one, and make a separate proposal for it.`,
  /** A role added after the first, sent without its own commitment. */
  needRoleCommitment: "Choose your commitment for each role you added.",
  unknownRole: "One of those roles isn't open any more. Reload the page and pick again.",
  conversationFirst: "This began as a conversation, so it has no terms yet. Invite them to complete the full proposal first.",
  roleNotOpen: "This role isn't open yet, so it takes no proposals. Join its waitlist on the roles page to hear when it opens.",
  addedRoleNotOpen: "A role you added isn't open yet, so it can't be part of this proposal. Remove it, and join its waitlist on the roles page.",
  sameRoleTwice: "You picked the same role twice.",
  needWhy: "Say why you, and why now.",
  needAim: "Say your aim in this role, in a line.",
  tooLong: (what, max) => `${what} is too long. Keep it under ${max} characters.`,
  notSent: "We couldn't send the confirmation email just now. Try again later.",
  /**
   * The confirmation email did not go, and the application is kept anyway (Rye, 14 Nov 2026:
   * "we still get the application even if the email is broken"). Said to the applicant, as a success.
   */
  keptNotSent: (email) => `We have your proposal. Our confirmation email didn't go out, so we'll write to you at ${email} soon.`,
  /** Beside a kept application, for the people who review it and the desk. */
  addressUnconfirmed: "Email address not confirmed. Our confirmation email to it failed, so we don't know yet that the address is theirs.",
  /** A kept application's address matches an account here: nobody is placed on that account until the address answers. */
  addressUnconfirmedAccount: "This address belongs to an account here and isn't confirmed yet, because our confirmation email to it failed. It can be adopted onto that account once the address is confirmed.",
  /** In the bell, to the admins, when an application is kept because its confirmation email failed. */
  keptAlertTitle: "A proposal came in, but its confirmation email failed. We kept it, marked as not confirmed, and will try the email again every hour.",
  /** The sending connection already had its five accepted proposals this hour. Refused tries never count toward it. */
  tooMany: "We've already received five proposals from this connection in the last hour, so we can't take another one yet. Nothing you wrote is lost on this page. Please try again in about an hour, or send from a different connection.",
  /** Many tries in a short while, valid or not: the generous outer bucket. */
  tooManyTries: "That's a lot of tries from this connection in a short while. Please wait about an hour and try again.",
  /** The same address already has three proposals in a day. */
  tooManyForAddress: "This email address already has three proposals waiting today. Check your inbox for the confirmation links, or try again tomorrow.",
  /** The village-wide hourly cap on confirmation email. */
  tooBusy: "We're receiving a lot of proposals right now and can't send another confirmation email yet. Please try again in about an hour.",
  /** The confirm link opened too many times from one connection. */
  tooManyOpens: "That link has been opened many times from this connection. Please wait about an hour and try again.",
  // The desk.
  linkMade: "Link made. Copy it now: it won't be shown again.",
  linkOff: "That link is switched off. It no longer opens the form.",
  publicOn: "The public link is on. Anyone with it can propose.",
  publicOff: "The public link is off. Only links you make for one person open the form."
};

// shared/openProposalDecide.ts
var declinedWords = (shortDay2) => `Declined on ${shortDay2}`;
var notInvitedWords = (shortDay2) => `Not invited, on ${shortDay2}`;
var NOT_SENT = {
  not_set_up: "Email is not set up yet, so nothing went out.",
  bad_address: "Their address does not look like an email address, so nothing went out.",
  no_address: "Their address was taken off, so nothing went out.",
  failed: "The email did not go through."
};
var DOOR = {
  villageHolds: "village-holds-it",
  nobodyHolds: "nobody-holds-it",
  aRoleHolds: "a-role-holds-it",
  scaffoldingHolds: "the-scaffolding-holds-it"
};
var DECIDE_WORDS = {
  moonEnded: "The moon this was proposed for has ended. You can accept it for the moon running now; the letter will say so.",
  // The page.
  heading: (proposer, roles, moon = false) => `${proposer || "Somebody"} proposes to hold ${andList(roles) || "a role"} ${moon ? "this moon" : "next season"}`,
  /** A founding application (our review comes first): it applies for one role, and names no moon's dates (D-08). */
  applies: (proposer, roles) => `${proposer || "Somebody"} applies for ${andList(roles) || "a role"}`,
  appliedFromOutside: "Applied through the village's public page. Accepted, they begin with a first cycle together.",
  fromOutside: "Proposed through the village's public page. Accepted, they hold these roles from the season's first day.",
  fromOutsideMoon: (from, to) => `Proposed through the village's public page, for this moon. Accepted, they hold these roles from acceptance (never before ${from}) to the next new moon, ${to}.`,
  rolesHeading: "The roles",
  wordsHeading: "In their words",
  why: "Why them, and why now",
  aim: "Their aim for the season",
  roleGone: "A role no longer offered",
  membersOnly: "Members read role proposals.",
  membersOnlyLine: "A proposal carries what somebody wrote to the village, so it opens at the member rung.",
  missing: "There is no proposal at this address.",
  loadFailed: "The proposal did not load. Try again.",
  loading: "Reading the proposal",
  // Where it stands.
  status: {
    confirmed: "Waiting for the village",
    adopted: "Accepted",
    declined: "Declined",
    withdrawn: "Withdrawn"
  },
  // The decider's card.
  deciderHeading: "Your decision",
  /** The same card for a reader who may not decide, and once it is decided. */
  decisionHeading: "The decision",
  deciderLine: "You hold the power to place people in roles. Accept the proposal for the village, or decline it.",
  adopt: "Accept the proposal",
  /** Above Accept once the circle has consented (the lead, 30 Nov 2026: "Accept the proposal" wherever it shows). */
  consentedLine: "The circle consented. Accept the proposal for the village.",
  decline: "Decline the proposal",
  declineAsk: "Decline it? They get a short, kind email saying no.",
  declineYes: "Yes, decline it",
  declineNo: "Keep it",
  ownProposal: "This proposal came from your own address, so it is decided by another holder of the power to place people in roles.",
  /** A former member's address (coordinator, 2026-10-31, after Rye's ruling that former members never invite). */
  formerMember: "This address belongs to somebody who left the village. Welcoming a former member back is its own act, so this proposal is not accepted here. You can still decline it.",
  /** The door after a handover, and with nobody in the chair. Plain, and no path invented. */
  door: {
    "village-holds-it": "The village holds the power to place people in roles now, so nobody accepts this proposal on their own. It waits here until the village settles how it accepts one from outside.",
    "nobody-holds-it": "Right now nobody holds the power to place people in roles, so this proposal waits here until somebody does.",
    "a-role-holds-it": "It is accepted or declined by a holder of the power to place people in roles.",
    // Answered only when a caller names who carries the power until the village holds it (shared/powerHands.ts).
    "the-scaffolding-holds-it": "Until the village holds the power to place people in roles, the founders and stewards accept or decline it."
  },
  // What a decision answers. Every one that sends nothing says what to do instead.
  adoptedEmailed: (days) => `Accepted. Their invitation went to them by email. It works once and lasts ${days} days. If it does not reach them, make a new one from this page.`,
  adoptedNotEmailed: (why) => `Accepted. ${NOT_SENT[why]} Copy their invitation below and send it to them yourself.`,
  // No account yet, in the flow: the start day the letter names, said after the invitation's words, as the account
  // path says it (the review of 28 Nov 2026). With start now the place is made when they make their account
  // (server/lib/openProposalDecide.ts `arrivalFor`), so that is when their roles start.
  inviteStartsOn: (day) => `Their roles start on ${day}.`,
  inviteStartsNow: "Their roles start when they make their account, because Ops chose to start now.",
  adoptedAccount: "Accepted. That address already has an account here, so no invitation was needed: their roles start on the season's first day.",
  // A proposal for this moon starts its seat the day it is adopted, so it never says "the season's first day" (launch rehearsal F12).
  adoptedAccountMoon: "Accepted. That address already has an account here, so no invitation was needed: their roles start today, for this moon.",
  // An application that went through the conversation flow starts by the start rule (shared/startDay.ts): one day, said here as the letter says it.
  adoptedAccountOn: (day) => `Accepted. That address already has an account here, so no invitation was needed: their roles start on ${day}.`,
  adoptedAccountNow: "Accepted. That address already has an account here, so no invitation was needed: their roles start today, because Ops chose to start now.",
  accountTold: "They were told by email as well.",
  accountNotTold: (why) => `${NOT_SENT[why]} They see it in their notifications when they sign in.`,
  declinedEmailed: "Declined. A kind no went to them by email.",
  declinedNotEmailed: (why) => `Declined. ${NOT_SENT[why]}`,
  reissued: (days) => `A new invitation is ready, and the old one no longer works. It works once and lasts ${days} days.`,
  reissuedEmailed: "It went to them by email.",
  reissuedNotEmailed: (why) => `${NOT_SENT[why]} Copy it below and send it to them yourself.`,
  reissue: "Make a new invitation",
  reissueLine: "They have not used their invitation yet. A new one replaces it, and goes to them by email.",
  invitationUsed: "They made their account with their invitation.",
  /** The applicant pressed "send me a new invitation" on their status page. Nothing was reissued: a holder decides. */
  newInvitationAsked: "Their invitation expired, and they asked for a new one.",
  /** The bell's line to the holders who make invitations, by role names only. */
  newInvitationAskedNotice: (roles) => `An applicant for ${roles} asked for a new invitation. Their first one expired.`,
  invitationSent: (when, emailed) => emailed ? `The invitation went to them by email ${when}.` : `The invitation was made ${when}, and the email did not go. Send it again, or hand them the link.`,
  copy: "Copy invitation",
  copied: "Copied",
  // Refusals, each with what to do.
  notAHolder: "Accepting or declining a proposal is for a live holder of the power to place people in roles.",
  pending: "That address already has a proposal waiting for one of these roles. Decide that one on its page first.",
  decided: "This proposal has been decided, so there is nothing left to decide.",
  raced: "Somebody else decided this proposal a moment ago. Read it again.",
  noTermsForAnAgent: "An agent holds a role with no pay, allowance or commitment, so there are no terms to change.",
  noInvitation: "There is no invitation to replace: they already made their account, or this proposal was not accepted.",
  notAPlace: "This proposal was accepted, and its roles could not be set up. Nothing was changed. Read the roles on the chart, then try again.",
  failed: "That did not reach the server. Try again.",
  tooMany: "That is a lot of decisions in a few minutes. Wait a little and try again.",
  // Every seat taken (audit B3, 11 Nov 2026): refused by default, adopted for later only on purpose.
  seatsFull: (full) => `${full.map(seatCountLine).join(". ")}. Accepting now would promise a role nobody can start. You can accept them for when a place opens: we tell them their role starts then, never sooner.`,
  adoptWhenASeatOpens: "Accept the proposal for when a place opens",
  forWhenASeatOpens: "for when a place opens",
  adoptedAccountWaits: "Accepted for when a place opens. That address already has an account here, so no invitation was needed: their role starts once a place is free.",
  // What is left before Adopt can be pressed (audit M10).
  leftHeading: "Before you can accept the proposal",
  conversationMissing: (role) => `The conversation with ${role} is not written up yet.`,
  conversationUnheld: (role) => `Nobody holds ${role} right now, so nobody can hold that conversation. Seat somebody in ${role} on the chart, and they can hold it.`,
  chartLink: "Open the chart",
  // Our review (Phase A): invite to the conversations, or send the not-invited letter. Calm, and never personal.
  /** The confirm before accepting a proposal that has not been through every step, one sentence per step skipped. */
  skips: {
    review: "Our review hasn't answered yet.",
    conversations: "The conversations aren't all written up yet.",
    anchor_circle: "The proposal hasn't gone to the anchor circle yet."
  },
  skipsAsk: "Accept the proposal anyway?",
  skipsYes: "Yes, accept it anyway",
  review: {
    heading: "Our review",
    line: "Read it through, then answer.",
    conversations: "The conversations, in order",
    noConversations: "This role names no conversations, so your yes sends the proposal straight to the circle.",
    invite: "Invite to the conversations",
    notInvite: "Send the not-invited letter",
    notInviteAsk: "Send the not-invited letter? It thanks them, says we found someone more closely matched to this role, and points to open ways to stay close. It names no reason of its own, and your note rides with it only if you write one.",
    notInviteYes: "Yes, send the letter",
    notInviteNo: "Keep reading",
    invitedEmailed: "Invited. The invitation went by email, and the first conversation is open.",
    invitedNotEmailed: (why) => `Invited. ${NOT_SENT[why]} The first conversation is open, so tell them yourself.`,
    notInvitedEmailed: "The not-invited letter went by email.",
    notInvitedNotEmailed: (why) => `Recorded as not invited. ${NOT_SENT[why]}`,
    first: "Our review comes first: invite them to the conversations, or send the not-invited letter.",
    done: "Our review of this proposal is already answered.",
    none: "This proposal has no review step, so there is nothing to invite to.",
    invited: "Invited to the conversations",
    inReview: "Waiting for our review"
  }
};
function seatCountLine(s) {
  if (s.seats <= 0) return `${s.name} has no places`;
  if (s.seats === 1) return `${s.name} has room for 1 person, and that place is filled`;
  if (s.seats === 2) return `${s.name} has room for 2 people, and both places are filled`;
  return `${s.name} has room for ${s.seats} people, and all ${s.seats} places are filled`;
}
var TO_CIRCLE_WORDS = {
  /** The page's status line. */
  status: "With the circle",
  emailed: "Sent to the circle. One letter went by email: we read their proposal with care, and the circle has it now.",
  notEmailed: (why) => `Sent to the circle. ${NOT_SENT[why]} Tell them yourself that the circle has their proposal now.`
};
var TALK_FIRST_WORDS = {
  emailed: "Invited to talk. The letter went by email and says we write to them with times. Once you have talked, make them the link to the full proposal on this page.",
  notEmailed: (why) => `Invited to talk. ${NOT_SENT[why]} Write to them yourself with times.`
};
var INVITE_BUTTON = LANGUAGES.en.adopt.button;
var NEXT_AFTER_PROFILE = LANGUAGES.en.adopt.nextAfterProfile;

// shared/said.ts
function sayFrom(table, said, day) {
  const lines = (said ?? []).map((s) => {
    const words = s.says.split(".").reduce((at, key) => at?.[key], table);
    return typeof words === "function" ? words(s.day === void 0 ? s.days ?? s.why : day(s.day)) : words;
  });
  return lines.length && lines.every((l) => typeof l === "string") ? lines.join(" ") : null;
}
var answersFrom = (table, day = (civil) => civil) => (...said) => {
  const named = said;
  return { message: sayFrom(table, named, day) ?? "", said: named };
};

// shared/beyondTheRole.ts
var BEYOND_MAX = 4e3;
var BEYOND_WORDS = {
  shape: "Beyond the role arrives as the four answers.",
  ownWords: "Write this in your own words.",
  tooLong: `Keep this to ${BEYOND_MAX} characters.`,
  /** The same sentence the role proposal uses (shared/roleProposals.ts PROPOSAL_WORDS.paymentInWords). */
  payment: "This looks like a bank or card number. Payment details are never stored in a proposal."
};

// shared/seatApplications.ts
var MAX_SEATS = 3;
var WORDS_MAX = APPLY_TEXT.memberWords;
var ANSWER_LIMITS = { aim: APPLY_TEXT.memberAim, goal: APPLY_TEXT.memberGoal, timeZone: 64, window: 40, windows: APPLY_COUNTS.memberWindows, termsNote: APPLY_TEXT.memberTermsNote, goals: APPLY_COUNTS.memberGoals };
function seatList(names) {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "a role";
  return `${clean.slice(0, -1).join(", ")} and ${clean[clean.length - 1]}`;
}

// shared/roleHandover.ts
var ROLE_LIST_MAX_ITEMS = 8;
var ROLE_LIST_ITEM_MAX = 160;
var RUNBOOK_MAX = 2e3;
var ROLE_HANDOVER_WORDS = {
  bringMe: "Bring me",
  notMine: "Not mine to hold",
  runbook: "Runbook",
  bringMeHint: "What people should bring to this role. One per line.",
  notMineHint: "What this role does not hold, so people take it elsewhere. One per line.",
  runbookHint: "How the work is done: a few words, or one https link to where it is written down.",
  notWritten: "Not written yet",
  paymentDetails: "This looks like a bank or card number. Payment details are never stored on a role.",
  httpsOnly: "Links need to start with https://.",
  notALink: "That link cannot be read. Write it as https:// and the address.",
  notWords: "This needs to be words.",
  tooMany: `Up to ${ROLE_LIST_MAX_ITEMS} lines.`,
  itemTooLong: `Keep each line to ${ROLE_LIST_ITEM_MAX} characters.`,
  runbookTooLong: `Keep it to ${RUNBOOK_MAX} characters.`
};

// shared/roleCcos.ts
var CCOS_LIST_MAX_ITEMS = 8;
var CCOS_LIST_ITEM_MAX = 200;
var ACCOUNTABILITIES_MIN = 3;
var ACCOUNTABILITIES_MAX = 6;
var ROLE_CCOS_WORDS = {
  // What a steward or the owner edits, in the role's own voice.
  existsWhile: "This role exists while",
  authorities: "What I can decide on my own",
  responsibilities: "What I do regularly",
  signsStretched: "Signs I'm stretched",
  flowsBack: "What flows back",
  stepBack: "How I can step back",
  timeCommitment: "Commitment",
  existsWhileHint: "Finish the sentence: the condition this role serves, and when it should change or fold.",
  authoritiesHint: "Decisions the role makes without asking anyone. One per line.",
  responsibilitiesHint: "What the role does each week or each moon. One per line.",
  signsStretchedHint: "Early signs the work has grown too much for whoever holds it.",
  flowsBackHint: "The support and feedback that come back to whoever holds it.",
  stepBackHint: "How whoever holds it can slow down or hand work on.",
  timeCommitmentHint: "A few words on the energy and attention it asks, like Part of a full season.",
  // Refusals.
  notWords: "This needs to be words.",
  tooMany: `Up to ${CCOS_LIST_MAX_ITEMS} lines.`,
  itemTooLong: `Keep each line to ${CCOS_LIST_ITEM_MAX} characters.`,
  textTooLong: (n) => `Keep it to ${n} characters.`,
  oneLine: "Keep it to one line.",
  accountabilities: `A role answers for ${ACCOUNTABILITIES_MIN} to ${ACCOUNTABILITIES_MAX} things. Write each one on its own line.`
};

// shared/roleProposals.ts
var MAX_PROPOSAL_ROLES = MAX_SEATS;
var PROPOSAL_WORDS = {
  /** Rye's words for a village whose next season has no dates yet. */
  noTarget: "Next season's dates aren't set yet",
  noTargetSubmit: "Next season's dates aren't set yet. Submit once they are.",
  targetEnded: "The season this draft is for has already ended. Start a new draft for the next one.",
  noRoles: "Pick at least one role, one the village has or a new one.",
  tooManyRoles: `One proposal holds at most ${MAX_PROPOSAL_ROLES} roles. Propose the rest in a second one.`,
  noAim: "Write your aim for the season, then submit.",
  noSeasonalGoal: "Write at least one seasonal goal, then submit.",
  noSuchRole: "There is no role by that id that the village fills right now.",
  newRoleName: "Give the new role a name.",
  newRoleCircle: "A new role sits in a circle. Pick the circle it belongs to.",
  unknownField: "Roles in this village have no field by that name.",
  notAWord: "That is part of how the role is set up, so a proposal does not change it.",
  paymentInWords: "This looks like a bank or card number. Payment details are never stored in a proposal.",
  paymentInComment: "This looks like a bank or card number. Payment details are never stored in feedback.",
  notYours: "There is no proposal by that id.",
  notDraft: "This proposal is submitted, so it can no longer be changed. Its application page says where it stands.",
  draftExists: "You already have a draft for next season. Open it, or delete it to start again.",
  linkOff: "This link is no longer shared.",
  membersOnly: "Sign in as a member of the village to read this proposal.",
  commentMembersOnly: "Only members of the village can leave feedback.",
  /** The candidate's notice that a member left feedback. */
  commentNoticeTitle: "A member left feedback on your role proposal",
  anyoneNeedsPublicGovernance: "Anyone with the link can read it once the village shows its governance to the public."
};

// shared/roleProposalConsent.ts
var OBJECTION_MAX = 300;
function shortDay(at, timeZone) {
  return at.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: timeZone || "UTC" });
}
function powerPhrase(roleName) {
  const name = String(roleName ?? "").trim();
  if (!name) return "the power a badge grants";
  return /\s/.test(name) ? `the ${name}` : `the ${name.toLowerCase()}`;
}
function decisionWords(how, at, timeZone, roleName) {
  const day = shortDay(at, timeZone);
  return how === "circle" ? `Accepted on ${day} after the circle consented` : `Accepted on ${day} by ${powerPhrase(roleName)}`;
}
var CONSENT_WORDS = {
  open: (closesOnDay) => `The circle is asked to consent or object by ${civilDayWords(closesOnDay)}.`,
  /** The open sentence under a village's minimum of yeses: no day, since no window closes it. */
  openNeeds: (n) => `The circle is asked to consent or object. It is consented once ${n} say yes and nobody objects.`,
  /**
   * An open round under a minimum of yeses that fewer people can still answer than the minimum asks for (the lead,
   * 8 Dec 2026, finding 57): it is never decided on its own, and this says so on the proposal and in the circle's notice.
   */
  stuck: (needs, canAnswer) => `The village's fewest yeses is ${needs}, and only ${canAnswer} of the people asked can still answer, so this round cannot pass. It waits until more people hold the roles asked or the fewest yeses is lowered. Nothing decides it on its own.`,
  stuckTitle: "A role proposal's round cannot pass as it stands",
  objected: "A member of the circle objected, so the proposal goes to the circle's next meeting. It can still be accepted by a holder of the power to place people in roles.",
  consented: "Consented by the circle",
  lapsed: "The circle's 2 business days passed with no consent. It can still be accepted by a holder of the power to place people in roles.",
  noOtherHolders: "Nobody else holds a role in this circle, so the circle cannot consent. It is accepted by a holder of the power to place people in roles.",
  /** The one click that records a circle's consent. */
  record: "Record the adoption",
  reasonNeeded: "Say why you object, so the circle can talk it through.",
  notAsked: "This proposal did not ask you. The circle's holders answer it.",
  answered: "You have answered this already.",
  windowClosed: "The circle's 2 business days have passed, so answers are closed.",
  /** The application was withdrawn, or already decided, so the circle's answers are closed (PR D). */
  withdrawn: "This proposal was withdrawn, so answers are closed.",
  decided: "This proposal has been decided, so answers are closed.",
  /** An objection where the circle has no meeting to carry it to yet. */
  notCarried: "The circle has not met yet, so the objection waits on the application page.",
  sessionsOff: "Live Sessions is off, so the objection waits on the application page.",
  askTitle: (roles) => `Your circle is asked about a role proposal: ${seatList(roles)}`,
  askBody: (closesOnDay) => `Consent or object by ${civilDayWords(closesOnDay)}. It waits under Tasks on your profile too.`,
  noVote: "A proposal that changes roles is adopted by its circle's consent or by a holder of the power to place people in roles. It does not go to a village vote.",
  candidateOpens: "The member who proposed it opens this vote.",
  // The application page's controls (role proposals PR D).
  heading: "The circle's answer",
  askedYou: (closesOnDay) => `Your circle asks you to consent or object by ${civilDayWords(closesOnDay)}.`,
  consentButton: "Consent",
  objectButton: "Object",
  objectionGoes: "Your objection goes to the circle's next meeting.",
  reasonLabel: "Why you object",
  reasonHelp: `Up to ${OBJECTION_MAX} characters.`,
  sendObjection: "Send my objection",
  notNow: "Not now",
  youConsented: "You consented.",
  youObjected: "You objected.",
  /** The route takes one answer per holder, so an answer is shown as final. */
  answerStands: "Each holder answers once, so your answer stands.",
  /** Above "Record the adoption", for a holder of the power once the circle has consented. */
  recordLine: "The circle consented. Record the adoption for the village.",
  failed: "That did not reach the server. Try again."
};

// client/src/test/roleProposalFixture.ts
function consentOf(state, extra = {}) {
  const words = {
    open: "The circle is asked to consent or object by 6 November 2026.",
    objected: "A member of the circle objected, so the proposal goes to the circle's next meeting. It can still be accepted by a holder of the power to place people in roles.",
    consented: "Consented by the circle",
    lapsed: "The circle's 2 business days passed with no consent. It can still be accepted by a holder of the power to place people in roles.",
    "no-other-holders": "Nobody else holds a role in this circle, so the circle cannot consent. It is accepted by a holder of the power to place people in roles."
  };
  return {
    state,
    words: words[state],
    closesAt: "2026-11-06T06:00:00.000Z",
    closesOn: "2026-11-06",
    asked: 2,
    consented: 0,
    objected: 0,
    objections: [],
    record: state === "consented" ? "Record the adoption" : null,
    you: { asked: false, answer: null, mayAnswer: false },
    ...extra
  };
}
var PROPOSAL_ID = "rp-00000000000000a1";
var BASE = `/api/governance/role-proposals/${PROPOSAL_ID}`;
export {
  DECIDE_WORDS,
  DOOR,
  ONBOARDING_WORDS,
  TALK_FIRST_WORDS,
  TO_CIRCLE_WORDS,
  answersFrom,
  consentOf,
  decisionWords,
  declinedWords,
  notInvitedWords,
  shortDay,
  trackOf
};
