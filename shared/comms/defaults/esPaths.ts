/**
 * THE PLATFORM'S SPANISH FOR THE RESIDENT, STEWARD AND PROSPERITY PATH EMAILS (the email-words work, PR 3, group 2 of 4; docs/I18N.md, "Email words").
 *
 * Fifteen default emails: the five steps (welcome, first step, meet us, stories, check-in) of each of the three paths that talk about living
 * here, holding a role and bringing work. Each is the English of `shared/comms/defaults/templates.ts`, said again in Spanish with the same
 * `{{fields}}` in the same paragraphs; `translationProblems` refuses one that drops or adds a field, and the renderer then sends the English.
 * The token's name is always the merge field `{{village.tokenName}}`, the path's `{{path.name}}`: nothing the village names is written in here.
 *
 * USED ONLY FOR AN UNEDITED DEFAULT (server/lib/comms/translatedWords.ts, `decideWords`): a village that edited an email, or holds an older
 * adopted copy, keeps its own words and the English frame.
 *
 * THE VOCABULARY IS THE SITE'S OWN, taken from client/src/locales/es.po and the typed Spanish tables, never invented here. Each term and
 * where it comes from:
 *   path              camino            es.po "Paths" = "Caminos"; "Steward journey" = "Camino del custodio"
 *   steward           persona custodia  es.po "steward" = "persona custodia" (a badge's giver), "Steward" = "Custodio", "Stewards" = "Custodios"
 *   stewarding        cuidar (los roles) es.po "Stewarding the roles" = "Cuidar los roles"
 *   role              rol / roles       es.po "Role" = "Rol", "Open roles" = "Roles abiertos"
 *   hold a role       ocupar un rol     es.po "Somebody proposes to hold a role" = "Alguien propone ocupar un rol"; "role holders" = "personas con un rol"
 *   join the team     unirse al equipo  es.po "Propose to join the team" = "Proponga unirse al equipo"
 *   term (of a role)  periodo           es.po "Term ends" = "El periodo termina"
 *   responsibility    responsabilidad   es.po "Responsibility" = "Responsabilidad"
 *   proposal          propuesta         es.po "Proposal" = "Propuesta"; "Send a proposal" follows it
 *   gratitude wall    muro (de ...)     es.po "Thank them on the gratitude wall" = "Agradecerle en el muro de gratitud"; "The wall didn't load" = "El muro no cargó"
 *   craft             oficio            es.po "A garden, a service, a craft" = "Un huerto, un servicio, un oficio"
 *   plan a visit      una visita        es.po "Plan a visit" = "Planear una visita"
 *   live here         vivir aquí        es.po "Would live here: yes" = "Viviría aquí: sí"
 *   gathering, seat   encuentro, lugar  (group 1) the footer's reason lines, es.po "Lugar en la lista de espera"
 *   village           aldea             the glossary; the village's own name is `{{village.name}}`
 * Usted throughout, warm and plain, no dashes, no sentence built on "no X sino Y", and never "proyecto" for what someone brings (es.po: "Su
 * iniciativa o negocio"). A gender is never guessed. Shared lines (the greeting, the path page link, the next gathering, the last email of the
 * series, the wall link and the closing line) are written once and used by every email, the way the English does. Nothing here is escaped HTML.
 *
 * NEEDS A NATIVE EAR. Every entry carries `needs-native-review`; none has been read by a native speaker.
 */
import type { TemplateTranslation } from "./templatesEs";

const HI = "Hola {{person.firstName}},";

const PATH_PAGE = "[Leer sobre el camino {{path.name}}]({{path.pageUrl}})";
const SAVE_A_SEAT = "[Guardarme un lugar]({{nextGathering.rsvpLink}})";
const NEXT_GATHERING = "Nuestro próximo encuentro público es {{nextGathering.title}}, {{nextGathering.when}}. Con gusto le recibimos.";
const EVERY_GATHERING = "Encontrará todos los encuentros en [el calendario]({{village.url}}/events).";
const LAST_OF_SERIES = "Este es el último correo de la serie. Tres semanas en el camino {{path.name}}, y desde aquí una persona se hace cargo.";
/** The one Lore line the platform's words carry, on the emails that show the token's wall. */
const LORE_GRATITUDE = "Nombrar lo bueno es la manera en que una aldea hace crecer lo bueno.";
/** The wall at /gratitude, by the name the village gave its token. */
const GRATITUDE_WALL = "[Leer el muro de {{village.tokenName}}]({{village.url}}/gratitude)";

const WELCOME_SUBJECT = "Le damos la bienvenida al camino {{path.name}}";
const WELCOME_PREHEADER = "Empiece por la página del camino. Esto es lo que sigue.";
const MEET_PREHEADER = "Guarde un lugar en el próximo encuentro.";
const CHECK_IN_SUBJECT = "Tres semanas en el camino {{path.name}}";
const CHECK_IN_PREHEADER = "Desde aquí, una persona se hace cargo.";

const t = (subject: string, preheader: string | null, ...paragraphs: string[]): TemplateTranslation => ({ subject, preheader, bodyMd: paragraphs.join("\n\n") });

// needs-native-review: the resident, steward and prosperity path defaults, 10 Dec 2026
export const ES_PATHS: Readonly<Record<string, TemplateTranslation>> = {
  // ── The resident path: somebody thinking about living here ──
  "path.resident.welcome": t( // needs-native-review
    WELCOME_SUBJECT,
    WELCOME_PREHEADER,
    HI,
    "Empiece por la página del camino {{path.name}}. Muestra cómo funciona vivir aquí y qué se le pide.",
    PATH_PAGE,
    "Usted eligió este camino con {{village.name}}, así que está pensando en vivir aquí. Nos alegra que esté mirando.",
    "Lo que sigue: durante las próximas tres semanas le enviaremos unos correos breves con un primer paso, un encuentro donde puede conocer gente y una mirada a la vida diaria aquí. Después {{path.contactName}} le escribe personalmente.",
  ),
  "path.resident.first_step": t( // needs-native-review
    "Su primer paso para vivir aquí",
    "Cuéntenos qué busca. Una persona lo lee y le responde.",
    HI,
    "Su siguiente paso: cuéntenos qué busca. Cuándo le gustaría venir, por cuánto tiempo y quién vendría con usted. No le compromete a nada.",
    "[Contarnos qué busco]({{path.nextStepLink}})",
    "Para ver primero el lugar, [pida información sobre una visita]({{village.url}}/visit). De cualquier modo, una persona lee lo que usted envíe y le responde.",
  ),
  "path.resident.meet_us": t( // needs-native-review
    "Venga a conocernos",
    MEET_PREHEADER,
    HI,
    "Su siguiente paso: venga a conocer a las personas que viven aquí. Es la mejor manera de saber si {{village.name}} es para usted.",
    NEXT_GATHERING,
    SAVE_A_SEAT,
    EVERY_GATHERING,
  ),
  "path.resident.stories": t( // needs-native-review
    "Cómo es la vida diaria aquí",
    "Aquí la gente se agradece en público. Es el retrato más claro que tenemos.",
    HI,
    "Dedique diez minutos al muro de {{village.tokenName}}. Aquí la gente se agradece en público por el trabajo que hace: una cerca arreglada, una comida cocinada, una reunión bien dirigida. Es el retrato más claro que tenemos de la vida diaria en {{village.name}}.",
    GRATITUDE_WALL,
    "Si surge una pregunta mientras lee, responda a este correo. Una persona le contestará.",
    LORE_GRATITUDE,
  ),
  "path.resident.check_in": t( // needs-native-review
    CHECK_IN_SUBJECT,
    CHECK_IN_PREHEADER,
    HI,
    "{{path.contactName}} le escribirá en los próximos días. Para empezar antes, responda y cuéntenos en qué punto está: todavía con curiosidad, con ganas de visitar o con ganas de hablar de mudarse.",
    "[Ver el camino {{path.name}}]({{path.pageUrl}})",
    LAST_OF_SERIES,
  ),

  // ── The steward path: somebody who wants to help run the village ──
  "path.steward.welcome": t( // needs-native-review
    WELCOME_SUBJECT,
    WELCOME_PREHEADER,
    HI,
    "Empiece por la página del camino {{path.name}}. Muestra qué implica ocupar un rol aquí.",
    PATH_PAGE,
    "Usted eligió este camino con {{village.name}}, así que quiere ayudar a cuidar el lugar. Gracias: así es como una aldea sigue adelante.",
    "Las personas custodias ocupan roles: responsabilidades reales, como mantener el agua corriendo o el calendario lleno, que se ocupan durante un periodo y luego se pasan a otra persona.",
    "Lo que sigue: le enviaremos unos correos breves sobre cómo encontrar un rol y unirse al equipo, conocer a las personas con quienes trabajaría y cómo es el trabajo. Después {{path.contactName}} le escribe personalmente.",
  ),
  "path.steward.first_step": t( // needs-native-review
    "Encuentre su rol y únase al equipo",
    "Encuentre un rol que le quede y avísenos que le encantaría unirse al equipo.",
    HI,
    "Su siguiente paso: encuentre un rol que le quede bien y avísenos que le encantaría unirse al equipo. Lo que sigue es una conversación.",
    "Cada rol dice de qué es responsable y cuánto dura, para que sepa qué asumiría antes de pedirlo.",
    "[Buscar un rol]({{path.nextStepLink}})",
    "Si todavía ninguno le queda, responda y cuéntenos qué sabe hacer bien. Se abren roles nuevos a medida que la aldea crece.",
  ),
  "path.steward.meet_us": t( // needs-native-review
    "Conozca a las personas con quienes trabajaría",
    MEET_PREHEADER,
    HI,
    "Su siguiente paso: venga a conocer a las personas con quienes trabajaría. Cuidar los roles es un trabajo que se hace en conjunto, así que ayuda conocerse primero.",
    "Nuestro próximo encuentro público es {{nextGathering.title}}, {{nextGathering.when}}. Salude, y pregunte a quienes ocupan roles ahora cómo es el trabajo.",
    SAVE_A_SEAT,
    EVERY_GATHERING,
  ),
  "path.steward.stories": t( // needs-native-review
    "Cómo se ve ocupar un rol",
    "El trabajo es público, y los agradecimientos también.",
    HI,
    "Dedique diez minutos al muro de {{village.tokenName}}. Cuando alguien hace el trabajo de un rol, la gente se lo agradece ahí en público, y eso muestra cómo es cuidar los roles aquí mejor que cualquier descripción.",
    GRATITUDE_WALL,
    LORE_GRATITUDE,
  ),
  "path.steward.check_in": t( // needs-native-review
    CHECK_IN_SUBJECT,
    CHECK_IN_PREHEADER,
    HI,
    "{{path.contactName}} le escribirá en los próximos días. Para empezar antes, responda con el rol que le interesa, o con aquello en lo que le gustaría ayudar.",
    "[Ver los roles]({{path.nextStepLink}})",
    LAST_OF_SERIES,
  ),

  // ── The prosperity creator path: somebody with work to bring ──
  "path.prosperity-creator.welcome": t( // needs-native-review
    WELCOME_SUBJECT,
    WELCOME_PREHEADER,
    HI,
    "Empiece por la página del camino {{path.name}}. Muestra cómo funciona aportar su trabajo aquí.",
    PATH_PAGE,
    "Usted eligió este camino con {{village.name}}, así que tiene algo que aportar: un negocio, un servicio, un oficio o una idea. Nos gustaría escucharlo.",
    "Lo que sigue: durante las próximas tres semanas le enviaremos unos correos breves sobre cómo enviarnos una propuesta, un encuentro donde puede conocer gente y lo que otras personas ya hacen aquí. Después {{path.contactName}} le escribe personalmente.",
  ),
  "path.prosperity-creator.first_step": t( // needs-native-review
    "Cuéntenos qué le gustaría aportar",
    "Una propuesta breve es el primer paso.",
    HI,
    "Su siguiente paso: envíe una propuesta breve. Qué le gustaría aportar, qué necesitaría de la aldea y qué le gustaría recibir a cambio. Unos pocos párrafos sinceros bastan.",
    "[Enviar una propuesta]({{path.nextStepLink}})",
    "Una persona lee cada propuesta y responde.",
  ),
  "path.prosperity-creator.meet_us": t( // needs-native-review
    "Venga a conocernos",
    MEET_PREHEADER,
    HI,
    "Su siguiente paso: venga a conocer a las personas que usarían su trabajo, lo compartirían o trabajarían a su lado. Es la manera más rápida de saber si encaja en {{village.name}}.",
    NEXT_GATHERING,
    SAVE_A_SEAT,
    EVERY_GATHERING,
  ),
  "path.prosperity-creator.stories": t( // needs-native-review
    "Lo que la gente ya hace aquí",
    "El muro de {{village.tokenName}} muestra el trabajo y a quién ayudó.",
    HI,
    "Dedique diez minutos al muro de {{village.tokenName}}. Cuando el trabajo de alguien ayuda a la aldea, la gente lo dice ahí en público. Muestra qué se necesita aquí, qué se valora y con quién podría trabajar.",
    GRATITUDE_WALL,
    "Si le surge una idea, responda a este correo. Una persona le contestará.",
    LORE_GRATITUDE,
  ),
  "path.prosperity-creator.check_in": t( // needs-native-review
    CHECK_IN_SUBJECT,
    CHECK_IN_PREHEADER,
    HI,
    "{{path.contactName}} le escribirá en los próximos días. Para empezar antes, responda y cuéntenos en qué trabaja y qué necesitaría para traerlo aquí.",
    PATH_PAGE,
    LAST_OF_SERIES,
  ),
};
