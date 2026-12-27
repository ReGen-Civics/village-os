/**
 * AN INVENTED CALL, for the tests of notes and comments that hold a whole conversation (shared/wholeCall.ts). Two people
 * take turns, nobody real said any of it, and the last line stands nowhere else, so a test can ask whether the END is
 * still there: the end is what a silent cut took.
 */
const TURNS = {
  en: [
    "Speaker 1: Thanks for making the time today. How has the week been on the land?",
    "Speaker 2: Good, mostly. We moved the seedlings under the shade, and the rain came the same night.",
    "Speaker 1: What would you want to look after here, if you could choose?",
    "Speaker 2: The kitchen garden first. After that the tools, because nobody knows where they are.",
    "Speaker 1: Tell me about a time something went wrong and you had to tell people.",
    "Speaker 2: The pump failed in March. I told everybody the same day, and we carried water for a week.",
    "Speaker 1: What did you take from it?",
    "Speaker 2: That I should have asked for help on the first morning.",
  ],
  es: [
    "Persona 1: Gracias por sacar el rato hoy. ¿Cómo estuvo la semana en la finca?",
    "Persona 2: Bien, casi toda. Pasamos las plántulas a la sombra, y esa misma noche llovió.",
    "Persona 1: ¿Qué le gustaría cuidar aquí, si pudiera escoger?",
    "Persona 2: Primero la huerta de la cocina. Después las herramientas, porque nadie sabe dónde están.",
    "Persona 1: Cuénteme de una vez en que algo salió mal y le tocó decirlo.",
    "Persona 2: La bomba falló en marzo. Avisé el mismo día, y acarreamos agua durante una semana.",
    "Persona 1: ¿Qué aprendió de eso?",
    "Persona 2: Que debí pedir ayuda desde la primera mañana.",
  ],
} as const;

/** The line that closes each call, and stands nowhere else in it. */
export const LAST_LINE = {
  en: "Speaker 1: Then we agree. You send the planting list by Friday, and the gate key is under the blue pot.",
  es: "Persona 1: Entonces quedamos así. Usted manda la lista de siembra el viernes, y la llave del portón está debajo de la maceta azul.",
} as const;

/** A call of exactly `chars` characters, its own last line included. */
export function inventedCall(chars: number, language: "en" | "es" = "en"): string {
  const end = `\n\n${LAST_LINE[language]}`;
  const turns = TURNS[language];
  let text = "";
  for (let i = 0; text.length < chars; i++) text += `${turns[i % turns.length]}\n\n`;
  return `${text.slice(0, chars - end.length)}${end}`;
}
