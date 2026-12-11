/**
 * THE PLATFORM'S SPANISH FOR THE INVESTOR PATH, A FORK'S OWN PATH, THE STEP-UP EMAIL AND THE INVESTOR PACKET (the email-words work, PR 3,
 * group 3 of 4; docs/I18N.md, "Email words").
 *
 * Thirteen default emails: the five of the investor path, the five generic steps a fork's own path gets (`path.<its id>.<step>`, kept here under
 * `path.<custom>.<step>` and found by `spanishFor`), the email a person gets on reaching a step of a path's ladder (`path.rung`), and the two
 * investor-packet receipts. Each is the English of `shared/comms/defaults/templates.ts`, said again in Spanish with the same `{{fields}}` in the
 * same paragraphs; `translationProblems` refuses one that drops or adds a field, and the renderer then sends the English.
 *
 * THE INVESTOR WORDS ARE INFORMATION ONLY, in Spanish as in English. They say what the path is, what the packet holds and that a person will
 * answer; they never name a return, an offer, a guarantee, a security, a deadline, a number of days or a reason to hurry. The English enforces it
 * in shared/comms/defaults/words.test.ts (a forbidden-words list over the investor path and the packet receipts); the Spanish is held to the
 * SAME rule with the Spanish forms of the same list in wordsEs.test.ts, and the one place the English says "make no offer" says it here too.
 * "Inversionista" names the person, as the site does; the Spanish never says "inversión", "invertir" or "inversionar" about the village.
 *
 * USED ONLY FOR AN UNEDITED DEFAULT (server/lib/comms/translatedWords.ts, `decideWords`): a village that edited an email, or holds an older
 * adopted copy, keeps its own words and the English frame.
 *
 * THE VOCABULARY IS THE SITE'S OWN, from client/src/locales/es.po and the typed Spanish tables (and the earlier groups), never invented here:
 *   investor          inversionista                 es.po "Investor requests" = "Solicitudes de inversionistas"; "Investor" = "Inversionista"
 *   the packet        el paquete                    es.po "The summary and the packet" = "El resumen y el paquete"; "Take a moment to read the packet" = "Tómese un momento para leer el paquete"
 *   documents         documentos                    es.po "Documents" = "Documentos"
 *   conversation      conversación                  es.po "The final conversation is already open" = "La conversación final ya está abierta"
 *   accounts, decisions  cuentas, decisiones        es.po "decisions" = "decisiones"; "accounts" = "cuentas"
 *   a project         iniciativa                    es.po "Su iniciativa o negocio" (never "proyecto")
 *   path, role, term  camino, rol, periodo          group 2 (es.po "Paths", "Role", "Term ends")
 *   team              equipo                        es.po "Contact the team" = "Contactar al equipo"
 *   gathering, seat   encuentro, lugar              groups 1 and 2
 *   village, wall     aldea, muro                   the glossary; es.po "gratitude wall" = "muro de gratitud"
 * Usted throughout, warm and plain, no dashes, no "no X sino Y". A gender is never guessed. Shared lines are written once, as the English does.
 * The path's name, the token's name and the name of a ladder step are the village's own words and stay merge fields.
 *
 * NEEDS A NATIVE EAR AND, FOR THE INVESTOR WORDS, COUNSEL'S. Every entry carries `needs-native-review`; none has been read by a native speaker.
 */
import type { TemplateTranslation } from "./templatesEs";

const HI = "Hola {{person.firstName}},";

const PATH_PAGE = "[Leer sobre el camino {{path.name}}]({{path.pageUrl}})";
const SAVE_A_SEAT = "[Guardarme un lugar]({{nextGathering.rsvpLink}})";
const NEXT_GATHERING = "Nuestro próximo encuentro público es {{nextGathering.title}}, {{nextGathering.when}}. Con gusto le recibimos.";
const EVERY_GATHERING = "Encontrará todos los encuentros en [el calendario]({{village.url}}/events).";
const LAST_OF_SERIES = "Este es el último correo de la serie. Tres semanas en el camino {{path.name}}, y desde aquí una persona se hace cargo.";
/** The investor path's closing line, kept to the English's meaning until its words are reviewed. */
const LAST_EMAIL = "Han pasado tres semanas desde que eligió el camino {{path.name}}, y este es el último correo de la serie. Desde aquí, una persona se hace cargo.";
const LORE_GRATITUDE = "Nombrar lo bueno es la manera en que una aldea hace crecer lo bueno.";
const GRATITUDE_WALL = "[Leer el muro de {{village.tokenName}}]({{village.url}}/gratitude)";
const SEE_WHATS_COMING = "[Ver lo que viene]({{village.url}}/events)";

const t = (subject: string, preheader: string | null, ...paragraphs: string[]): TemplateTranslation => ({ subject, preheader, bodyMd: paragraphs.join("\n\n") });

// needs-native-review: the investor path, a fork's generic path steps, the step-up email and the investor packet receipts, 11 Dec 2026
export const ES_INVESTORS: Readonly<Record<string, TemplateTranslation>> = {
  // ── The investor path: INFORMATION ONLY ──
  "path.investor.welcome": t( // needs-native-review
    "Acerca del camino {{path.name}}",
    "Qué es el camino y qué sigue.",
    HI,
    "Usted eligió el camino {{path.name}} con {{village.name}}. Este correo explica qué es el camino y qué sigue.",
    "El camino es para quienes quieren entender cómo se organiza y se financia la aldea. Tiene tres partes: un paquete de información, una conversación con una persona de nuestro equipo y tiempo para sus preguntas. Leer, preguntar y conversar no le comprometen a nada.",
    "Durante las próximas tres semanas podemos enviarle unos correos breves con más información. Después, {{path.contactName}} le escribirá personalmente.",
    PATH_PAGE,
  ),
  "path.investor.first_step": t( // needs-native-review
    "El paquete de información",
    "Qué es y cómo pedirlo.",
    HI,
    "La primera parte del camino {{path.name}} es el paquete de información: los documentos que {{village.name}} comparte con todas las personas de este camino.",
    "Pídalo abajo y una persona de nuestro equipo se lo enviará.",
    "[Pedir el paquete]({{path.nextStepLink}})",
    "Estos correos solo comparten información y no hacen ninguna oferta. Si algo del paquete le genera una pregunta, responda a este correo y una persona se la contestará.",
  ),
  "path.investor.meet_us": t( // needs-native-review
    "Conozca a quienes llevan adelante {{village.name}}",
    "Un encuentro es la manera más sencilla de ver cómo funciona la aldea.",
    HI,
    "Los documentos solo llegan hasta cierto punto. Un encuentro es la manera más sencilla de ver cómo funciona {{village.name}} y de conocer a las personas que lo llevan adelante día a día.",
    NEXT_GATHERING,
    SAVE_A_SEAT,
    EVERY_GATHERING,
  ),
  "path.investor.stories": t( // needs-native-review
    "Tres preguntas que vale la pena hacer",
    "Preguntas para cualquier iniciativa, esta incluida.",
    HI,
    "Antes de que alguien decida algo, vale la pena hacer tres preguntas a cualquier iniciativa, esta incluida:",
    "1. ¿Cómo se toman las decisiones y quién las toma?\n2. ¿Cómo se guarda el dinero y quién puede ver las cuentas?\n3. ¿Qué pasa si usted se retira?",
    "Puede preguntarnos cualquiera de ellas. Responda a este correo y una persona de nuestro equipo contestará por escrito.",
    PATH_PAGE,
  ),
  "path.investor.check_in": t( // needs-native-review
    "Tres semanas en el camino {{path.name}}",
    "Desde aquí, una persona se hace cargo.",
    HI,
    LAST_EMAIL,
    "{{path.contactName}} le escribirá en los próximos días para responder sus preguntas y, si lo desea, concertar una conversación. No hay ninguna fecha límite para nada de esto.",
    "Si prefiere comenzar usted la conversación, responda a este correo.",
    PATH_PAGE,
  ),

  // ── A path a fork adds of its own: five generic steps (kept under path.<custom>.<step>) ──
  "path.<custom>.welcome": t( // needs-native-review
    "Le damos la bienvenida al camino {{path.name}}",
    "Empiece por la página del camino. Esto es lo que sigue.",
    HI,
    "Empiece por la página del camino {{path.name}}. Muestra qué se le pide y a dónde lleva.",
    PATH_PAGE,
    "Usted eligió este camino con {{village.name}}. Nos alegra que lo haya hecho.",
    "Lo que sigue: durante las próximas tres semanas le enviaremos unos correos breves con un primer paso, un encuentro donde puede conocer gente y una mirada a la vida aquí. Después {{path.contactName}} le escribe personalmente.",
  ),
  "path.<custom>.first_step": t( // needs-native-review
    "Su primer paso en el camino {{path.name}}",
    "Una cosa por hacer esta semana.",
    HI,
    "Su siguiente paso: {{path.nextStep}}.",
    "[Dar el primer paso]({{path.nextStepLink}})",
    "Si se atasca, responda a este correo. Una persona le contestará.",
  ),
  "path.<custom>.meet_us": t( // needs-native-review
    "Venga a conocernos",
    "Guarde un lugar en el próximo encuentro.",
    HI,
    "Su siguiente paso: venga a conocer a la gente de aquí. Es la mejor manera de conocer {{village.name}}.",
    NEXT_GATHERING,
    SAVE_A_SEAT,
    EVERY_GATHERING,
  ),
  "path.<custom>.stories": t( // needs-native-review
    "Una mirada a la vida en {{village.name}}",
    "Aquí la gente se agradece en público. Es el retrato más claro que tenemos.",
    HI,
    "Dedique diez minutos al muro de {{village.tokenName}}. Aquí la gente se agradece en público por el trabajo que hace, y es el retrato más claro que tenemos de la vida en {{village.name}}.",
    GRATITUDE_WALL,
    "Si surge una pregunta mientras lee, responda a este correo. Una persona le contestará.",
    LORE_GRATITUDE,
  ),
  "path.<custom>.check_in": t( // needs-native-review
    "Tres semanas en el camino {{path.name}}",
    "Desde aquí, una persona se hace cargo.",
    HI,
    "{{path.contactName}} le escribirá en los próximos días. Para empezar antes, responda a este correo.",
    PATH_PAGE,
    LAST_OF_SERIES,
  ),

  // ── A step up a path's ladder ──
  "path.rung": t( // needs-native-review
    "Llegó a {{path.rung}} en el camino {{path.name}}",
    "Este es el siguiente paso.",
    HI,
    "Usted llegó a {{path.rung}} en el camino {{path.name}}. Este es el siguiente paso: {{path.nextStep}}.",
    "[Dar el siguiente paso]({{path.nextStepLink}})",
    "Si surge una pregunta, responda a este correo y {{path.contactName}} le contestará.",
  ),

  // ── The investor packet's two receipts: INFORMATION ONLY, and no time promised ──
  "investor.packet": t( // needs-native-review
    "Su paquete para inversionistas de {{village.name}}",
    "Los documentos que pidió están adentro.",
    HI,
    "Gracias por su interés en {{village.name}}. Estos son los documentos de nuestro paquete actual para inversionistas:",
    "{{packet.documents}}",
    "Alguien de nuestro equipo se pondrá en contacto para responder sus preguntas.",
    "También con gusto le recibimos en nuestros encuentros públicos.",
    SEE_WHATS_COMING,
  ),
  "investor.thanks": t( // needs-native-review
    "Gracias por su interés en {{village.name}}",
    "Recibimos su solicitud.",
    HI,
    "Gracias por su interés en {{village.name}}. Recibimos su solicitud, y alguien de nuestro equipo se pondrá en contacto para conversarla con usted.",
    "Mientras tanto, con gusto le recibimos en nuestros encuentros públicos.",
    SEE_WHATS_COMING,
  ),
};
