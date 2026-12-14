/**
 * THE PLATFORM'S SPANISH FOR THE GATHERING AND TIME-VOTE EMAILS (the email-words work, PR 3, group 1 of 4; docs/I18N.md, "Email words").
 *
 * Fourteen default emails: the eleven a gathering sends (confirm, guest confirm, the day-before and starting-soon reminders, changed,
 * cancelled, waitlisted, promoted, the host's recap nudge, and the two recaps) and the three time-vote emails (invite, locked, moved).
 * Each is the English of `shared/comms/defaults/templates.ts`, said again in Spanish, with the same `{{fields}}` in the same sentences:
 * `translationProblems` refuses one that drops or adds a field, and the renderer then sends the English.
 *
 * USED ONLY FOR AN UNEDITED DEFAULT. A village that edited an email, or holds an older adopted copy of it, keeps its own words
 * (English or whatever it wrote) and the English frame with them (server/lib/comms/translatedWords.ts, `decideWords`).
 *
 * THE VOCABULARY IS THE SITE'S OWN, taken from client/src/locales/es.po and the typed Spanish tables, never invented here:
 *   gathering   encuentro        (the preferences page: "Recordatorios de encuentros"; the footer's reason lines)
 *   seat        lugar            ("Lugar en la lista de espera"; a place at a gathering, never a role)
 *   waitlist    lista de espera
 *   recap       resumen          ("Resumen enviado")
 *   host        quien anfitrionó / anfitrionar ("pedirle a quien lo anfitrionó que escriba el resumen")
 *   recording   grabación;  vote  votación (and "votación de horario" for a time vote);  calendar  calendario;  link  enlace
 * Usted throughout, warm and plain, no dashes, and no sentence built on "no X sino Y". A gender is never guessed: "the person",
 * "quienes", or the sentence is turned. The shared lines (the greeting, the details list) are written once below and used by every email,
 * the way the English does, and nothing here is escaped HTML: markdown and merge fields only.
 *
 * NEEDS A NATIVE EAR. Every entry carries `needs-native-review`; none has been read by a native speaker.
 */
import type { TemplateTranslation } from "./templatesEs";

const list = (...items: string[]): string => items.map((item) => `- ${item}`).join("\n");

const HI = "Hola {{person.firstName}},";

/** The facts of a gathering. Each line goes when its fact is unknown (the English's `DETAILS`). */
const DETAILS = list(
  "**Cuándo:** {{gathering.when}}",
  "**Su hora:** {{gathering.whenLocal}}",
  "**Dónde:** {{gathering.where}}",
  "**En línea:** {{gathering.joinLink}}",
);

/** The same, for an email whose sentence already says when (the English's `PLACE`). */
const PLACE = list("**Su hora:** {{gathering.whenLocal}}", "**Dónde:** {{gathering.where}}", "**En línea:** {{gathering.joinLink}}");

const SEE_GATHERING = "[Ver el encuentro]({{gathering.url}})";
const SAVE_A_SEAT = "[Guardarme un lugar]({{nextGathering.rsvpLink}})";

const t = (subject: string, preheader: string | null, ...paragraphs: string[]): TemplateTranslation => ({ subject, preheader, bodyMd: paragraphs.join("\n\n") });

// needs-native-review: the gathering and time-vote defaults, 10 Dec 2026
export const ES_GATHERINGS: Readonly<Record<string, TemplateTranslation>> = {
  "gathering.confirm": t( // needs-native-review
    "Usted viene a {{gathering.title}}",
    "{{gathering.when}}. Su lugar está guardado.",
    HI,
    "Su lugar en {{gathering.title}} está guardado. Lo siguiente: ponga el encuentro en su calendario con el archivo adjunto.",
    DETAILS,
    "También puede agregarlo a {{gathering.calendarLinks}}.",
    SEE_GATHERING,
    "Si sus planes cambian, [avísenos que no puede venir]({{gathering.cantMakeIt}}) y su lugar pasa a otra persona.",
  ),
  "gathering.guest_confirm": t( // needs-native-review
    "Confirme su lugar en {{gathering.title}}",
    "Un clic y queda en la lista.",
    HI,
    "Pulse el botón para confirmar su lugar en {{gathering.title}}.",
    DETAILS,
    "[Confirmar mi lugar]({{links.confirm}})",
    "Si para entonces ya no hay cupo, queda en la lista de espera y le escribimos en cuanto se libere un lugar.",
    "El enlace funciona durante dos días. Si usted no lo pidió, ignore este correo y no pasa nada.",
  ),
  "gathering.reminder_day": t( // needs-native-review
    "Mañana: {{gathering.title}}",
    "{{gathering.when}}. Todo lo que necesita está adentro.",
    HI,
    "Un recordatorio de que {{gathering.title}} es mañana, y usted dijo que viene.",
    DETAILS,
    SEE_GATHERING,
    "Si surgió algo, [avísenos que no puede venir]({{gathering.cantMakeIt}}) y liberamos su lugar para otra persona.",
  ),
  "gathering.reminder_soon": t( // needs-native-review
    "Empieza pronto: {{gathering.title}}",
    "{{gathering.when}}. Nos vemos allí.",
    HI,
    "{{gathering.title}} empieza pronto. Esto es lo que necesita:",
    DETAILS,
    SEE_GATHERING,
    "Si al final no puede venir, [avísenos]({{gathering.cantMakeIt}}) para que nadie lo espere.",
  ),
  "gathering.changed": t( // needs-native-review
    "Cambió: {{gathering.title}}",
    "Este es el nuevo plan. Su lugar sigue guardado.",
    HI,
    "{{gathering.title}} tiene un plan nuevo, y su lugar sigue guardado. Aquí está:",
    DETAILS,
    "El archivo adjunto actualiza su calendario.",
    SEE_GATHERING,
    "Si el plan nuevo no le sirve, [avísenos que no puede venir]({{gathering.cantMakeIt}}) y su lugar pasa a otra persona.",
  ),
  "gathering.cancelled": t( // needs-native-review
    "Cancelado: {{gathering.title}}",
    "Lo sentimos. No tiene que hacer nada.",
    HI,
    "{{gathering.title}}, planeado para {{gathering.when}}, está cancelado. Lamentamos cancelarlo.",
    "No tiene que hacer nada: el archivo adjunto lo quita de su calendario. Si el encuentro recibe una nueva fecha, la encontrará en el calendario.",
    "[Ver lo que viene]({{village.url}}/events)",
  ),
  "gathering.waitlisted": t( // needs-native-review
    "Está en la lista de espera de {{gathering.title}}",
    "Le escribimos en cuanto se libere un lugar.",
    HI,
    "{{gathering.title}} está lleno por ahora, así que usted está en la lista de espera. No necesita volver a revisar: en cuanto un lugar sea suyo, le enviaremos un correo.",
    DETAILS,
    SEE_GATHERING,
  ),
  "gathering.promoted": t( // needs-native-review
    "Se liberó un lugar en {{gathering.title}}",
    "Es suyo. Aquí están los detalles.",
    HI,
    "Buenas noticias: se liberó un lugar en {{gathering.title}}, y es suyo.",
    DETAILS,
    SEE_GATHERING,
    "Si ya no puede venir, [devuelva el lugar]({{gathering.cantMakeIt}}) y pasa a la siguiente persona en espera.",
  ),
  "gathering.host_nudge": t( // needs-native-review
    "Escriba el resumen de {{gathering.title}}",
    "Unas líneas mientras está fresco. Cada persona que dijo que sí sabrá de usted.",
    HI,
    "Gracias por anfitrionar {{gathering.title}}. Lo siguiente: escribir el resumen mientras está fresco.",
    "Unas pocas líneas bastan: qué pasó, algo que la gente deba saber y la grabación, si la hay. Marque primero quién vino, y quienes no pudieron venir reciben su propia versión.",
    "[Escribir el resumen]({{gathering.recapLink}})",
  ),
  "gathering.recap_came": t( // needs-native-review
    "{{gathering.title}}: el resumen",
    "Lo que pasó y lo que sigue.",
    HI,
    "Gracias por decir que sí a {{gathering.title}}. Este es el resumen de {{gathering.hostName}}.",
    "{{recap.body}}",
    "La grabación está aquí: {{recap.recording}}",
    "Dos preguntas rápidas, si tiene un minuto:",
    "{{recap.questions}}",
    "**Lo que sigue:** {{nextGathering.title}}, {{nextGathering.when}}.",
    SAVE_A_SEAT,
  ),
  "gathering.recap_missed": t( // needs-native-review
    "{{gathering.title}}: lo que se perdió",
    "El resumen, para que esté al día.",
    HI,
    "Nos hizo falta en {{gathering.title}}. Este es el resumen de {{gathering.hostName}}, para que esté al día.",
    "{{recap.body}}",
    "{{recap.missedNote}}",
    "La grabación está aquí: {{recap.recording}}",
    "Dos preguntas rápidas, si tiene un minuto:",
    "{{recap.questions}}",
    "**Lo que sigue:** {{nextGathering.title}}, {{nextGathering.when}}. Nos encantaría que viniera.",
    SAVE_A_SEAT,
  ),
  "poll.invite": t( // needs-native-review
    "Ayúdenos a elegir la hora de {{gathering.title}}",
    "Elija todas las horas que podría. Toma un minuto.",
    HI,
    "Elija todas las horas que podría para {{gathering.title}}:",
    "{{poll.options}}",
    "Gana la hora con más votos. Hasta que cierre la votación, el encuentro muestra la hora que va adelante, así que puede cambiar a medida que la gente vota.",
    "Por ahora va adelante: {{poll.leading}}.",
    "Puede cambiar sus respuestas hasta que cierre la votación, el {{poll.closesAt}}.",
    "[Ver la votación]({{gathering.url}})",
  ),
  "poll.locked": t( // needs-native-review
    "Hora fijada para {{gathering.title}}: {{gathering.when}}",
    "La votación terminó y el archivo del calendario va adjunto.",
    HI,
    "La votación terminó. La hora de {{gathering.title}} es: {{gathering.when}}.",
    PLACE,
    "Gracias por ayudar a elegir. El archivo adjunto lo pone en su calendario.",
    SEE_GATHERING,
    "Si todavía no ha dicho que viene, puede hacerlo desde la página del encuentro.",
  ),
  "poll.moved": t( // needs-native-review
    "Nueva hora para {{gathering.title}}",
    "La votación la cambió a: {{gathering.when}}.",
    HI,
    "La votación cambió la hora de {{gathering.title}}. Ahora es: {{gathering.when}}.",
    PLACE,
    "Los recordatorios desde ahora siguen la nueva hora.",
    SEE_GATHERING,
    "Si la nueva hora no le sirve, puede cambiar su respuesta en la página del encuentro.",
  ),
};
