/**
 * THE PLATFORM'S SPANISH FOR THE NEW-MEMBER, JOINING AND LETTERS-CONFIRMATION EMAILS (the email-words work, PR 3, group 4 of 4; docs/I18N.md, "Email words").
 *
 * Eight default emails: the four a new member gets over their first two weeks (`member.welcome.*`), the three a person who asked to join
 * gets while they wait (`joining.*`), and the confirmation a person presses to start getting the village's letters (`letters.confirm`).
 * Each is the English of `shared/comms/defaults/templates.ts`, said again in Spanish with the same `{{fields}}` in the same paragraphs;
 * `translationProblems` refuses one that drops or adds a field, and the renderer then sends the English.
 *
 * NOT HERE, ON PURPOSE: `letter.layout`. It is the frame every Letters-room letter is set in, and its words are three fields and nothing
 * else (`{{letter.subject}}`, `{{letter.preheader}}`, `{{letter.body}}`): the letter's words are its AUTHOR'S, in whatever language the
 * author wrote, never a platform default. A Spanish "translation" of it would be the same three fields, would change nothing a recipient
 * reads, and would put a Spanish footer and `lang="es"` around words the platform did not write and cannot know the language of (the one
 * decision of a render, server/lib/comms/translatedWords.ts, makes the whole email Spanish only when the platform's own words are). It
 * stays English-framed and stays on the pending list until a letter can say what language it is written in.
 *
 * USED ONLY FOR AN UNEDITED DEFAULT (`decideWords`): a village that edited an email, or holds an older adopted copy, keeps its own words and
 * the English frame.
 *
 * THE VOCABULARY IS THE SITE'S OWN, taken from client/src/locales/es.po and the typed Spanish tables (and the earlier groups), never
 * invented here. Each term and where it comes from:
 *   welcome to {village}   Le damos la bienvenida a   es.po "Welcome to {village}" = "Le damos la bienvenida a {village}"
 *   Quest                  Misión / Misiones          es.po "Quests" = "Misiones"; "Quests done" = "Misiones cumplidas"
 *   profile                perfil                     es.po "Change yours on your profile" = "Cámbielo en su perfil"
 *   request to join        solicitud para unirse; pedir unirse   es.po "Accepting a request to join" = "Aceptar una solicitud para unirse"; "Ask to join" = "Pida unirse"
 *   letters                cartas                     es.po "Letters" = "Cartas"
 *   village news           noticias de la aldea       es.po "News from the village, sent only to the people who asked for it" = "Noticias de la aldea, enviadas solo a quienes las pidieron"
 *   check-in               seguimiento                es.po "File check-in" = "Registrar el seguimiento"
 *   a person reads         una persona lee            es.po "A person reads every module before it ships" = "Una persona lee cada módulo antes de publicarlo"
 *   gathering, seat        encuentro, lugar           groups 1 and 2; the footer's reason lines
 *   village                aldea                      the glossary; the village's own name is `{{village.name}}`
 * Usted throughout, warm and plain, no dashes, no sentence built on "no X sino Y". A gender is never guessed. Shared lines (the greeting, the
 * next gathering, the save-a-place button, the calendar line, the "see what's coming up" button) are written once, as the English does.
 * Nothing here is escaped HTML.
 *
 * NEEDS A NATIVE EAR. Every entry carries `needs-native-review`; none has been read by a native speaker.
 */
import type { TemplateTranslation } from "./templatesEs";

const HI = "Hola {{person.firstName}},";

const SAVE_A_SEAT = "[Guardarme un lugar]({{nextGathering.rsvpLink}})";
const NEXT_PUBLIC_GATHERING = "Nuestro próximo encuentro público es {{nextGathering.title}}, {{nextGathering.when}}. Con gusto le recibimos.";
const EVERY_GATHERING = "Encontrará todos los encuentros en [el calendario]({{village.url}}/events).";
const SEE_WHATS_COMING = "[Ver lo que viene]({{village.url}}/events)";

const t = (subject: string, preheader: string | null, ...paragraphs: string[]): TemplateTranslation => ({ subject, preheader, bodyMd: paragraphs.join("\n\n") });

// needs-native-review: the new-member, joining and letters-confirmation defaults, 10 Dec 2026
export const ES_MEMBERS: Readonly<Record<string, TemplateTranslation>> = {
  // ── A new member's first two weeks ──
  "member.welcome.day0": t( // needs-native-review
    "Le damos la bienvenida a {{village.name}}",
    "Ya está adentro. Primer paso: termine su perfil.",
    HI,
    "Ya está adentro. Su primer paso: termine su perfil. Una foto y unas líneas sobre usted ayudan a que la gente sepa a quién conoce.",
    "[Terminar mi perfil]({{village.url}}/profile)",
    "Le damos la bienvenida a {{village.name}}. Nos alegra que esté aquí. Durante las próximas dos semanas le enviaremos unos correos breves para ayudarle a acomodarse: una primera Misión, un encuentro al que venir y un seguimiento de parte de una persona.",
  ),
  "member.welcome.first_quest": t( // needs-native-review
    "Su primera Misión",
    "La forma más sencilla de entrar es un pequeño trabajo real.",
    HI,
    "Su siguiente paso: tome una Misión que se ajuste al tiempo que tiene esta semana. Una Misión es un trabajo que la aldea necesita, pequeño o grande, y cuando se termina, la gente se lo agradece.",
    "[Buscar una Misión]({{village.url}}/quests)",
    "Trabajo real, junto a quienes se van volviendo su gente.",
  ),
  "member.welcome.meet_us": t( // needs-native-review
    "Venga a un encuentro",
    "Guarde un lugar en el próximo encuentro.",
    HI,
    "Su siguiente paso: venga a un encuentro y salude. Es la manera más rápida de conocer a la gente de aquí.",
    "Nuestro próximo encuentro es {{nextGathering.title}}, {{nextGathering.when}}.",
    SAVE_A_SEAT,
    EVERY_GATHERING,
  ),
  "member.welcome.check_in": t( // needs-native-review
    "Dos semanas desde su llegada",
    "Cuéntenos cómo le va. Una persona lee cada respuesta.",
    HI,
    "Responda a este correo y cuéntenos cómo le va: qué ha ido bien, qué ha resultado confuso, qué le gustaría hacer ahora. Una persona lee cada respuesta y le contesta.",
    "Ya lleva dos semanas en {{village.name}}, y nos gustaría saberlo.",
    "[Abrir {{village.name}}]({{village.url}})",
  ),

  // ── Someone who asked to join, while they wait ──
  "joining.received": t( // needs-native-review
    "Recibimos su solicitud para unirse a {{village.name}}",
    "Una persona lee cada solicitud. Esto es lo que sigue.",
    HI,
    "Gracias por pedir unirse a {{village.name}}. Recibimos su solicitud.",
    "Una persona lee cada solicitud. Puede que le escriba con una o dos preguntas, y de cualquier modo le dirá la respuesta.",
    "Mientras espera, con gusto le recibimos en nuestros encuentros públicos.",
    SEE_WHATS_COMING,
  ),
  "joining.meet_us": t( // needs-native-review
    "Venga a conocernos mientras espera",
    "Un encuentro es una buena manera de conocer a quienes leen su solicitud.",
    HI,
    "Mientras espera, venga a conocer a la gente de aquí. Es la mejor manera de conocer {{village.name}}, y su solicitud sigue con nosotros.",
    NEXT_PUBLIC_GATHERING,
    SAVE_A_SEAT,
    EVERY_GATHERING,
  ),
  "joining.check_in": t( // needs-native-review
    "Su solicitud para unirse a {{village.name}}",
    "Sigue con nosotros, y una persona responderá cualquier pregunta.",
    HI,
    "Su solicitud para unirse a {{village.name}} sigue con nosotros, y no la hemos olvidado.",
    "Si tiene una pregunta, o algo que agregar a su solicitud, responda a este correo. Una persona le contestará.",
    SEE_WHATS_COMING,
  ),

  // ── The confirmation of a request for letters ──
  "letters.confirm": t( // needs-native-review
    "Confirme sus cartas de {{village.name}}",
    "Un clic para decir que sí. Ignore esto si no fue usted.",
    HI,
    "Pulse el botón para empezar a recibir cartas de {{village.name}}: nuestras noticias, escritas por la gente de aquí.",
    "[Sí, quiero las noticias de la aldea]({{links.lettersConfirm}})",
    "Alguien las pidió con esta dirección. Si no fue usted, ignore este correo y no cambia nada: no llegan cartas hasta que se pulse el botón.",
  ),
};
