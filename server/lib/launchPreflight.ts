/**
 * THE PRE-FLIGHT CARD: every condition for opening the launch vote, with its
 * proof.
 *
 * The plan's row for the moment before the vote (PLAN.md, section 5): "No
 * blocking stone; three or more on the roll; a saved steward list; a season
 * with an end date; the hand-over list signed. A pre-flight card: each
 * condition with its proof, and what changes when it carries."
 *
 * This is that card as a read. Each condition says whether it holds today and
 * shows the fact that makes it so, in the words a founder would check it by:
 * the names on the roll, the stones still open, the season that would begin
 * and when it ends.
 *
 * ── SOME CONDITIONS BLOCK THE VOTE, AND SOME ONLY COST SOMETHING ────────────
 *
 * `blocks` is true for a condition `POST /api/admin/launch/propose` itself
 * refuses without: a blocking stone still open, governance off for members, a
 * roll short of its number, a vote already open or already carried.
 *
 * It is false for the three the server opens the vote without. They are on
 * the card because each one costs something at the carry, and the proof line
 * says what:
 *
 *   stewards   with nobody named, nobody is seated and no power crosses
 *   season     with no next season, or one with no end date, nobody can be
 *              seated as a steward (server/lib/launchSeasonTurn.ts)
 *   handover   with nothing chosen, the launch hands the village nothing
 *
 * A card that marked those as blocking would be a card that disagrees with
 * the button beside it. `canOpen` is therefore every BLOCKING condition met,
 * which is exactly when the route says yes.
 *
 * ── THE WORDS ARE THE LEDGER'S ──────────────────────────────────────────────
 *
 * These lines bind a village, so they are plain and exact: a figure, a name, a
 * date, a consequence, and no image (lanes\VOICE.md, "The Ledger"). Each has a
 * brief form for the quiet setting of the speaking dial, with the same facts
 * in fewer words. English and Spanish, here, so a screen shows the server's
 * words and holds no second copy.
 *
 * PURE. Every input is a fact the route read (server/routes/launchPreflight.ts).
 */
import { runsToItsEnd } from "./launchSeasonTurn";
import type { CarryFacts, CarryLang, Person } from "./launchCarryChanges";
import { civilDateKey } from "../../shared/lunar";

export type PreflightId = "door" | "opener" | "stones" | "governance" | "roll" | "stewards" | "season" | "handover";

export interface PreflightCondition {
  id: PreflightId;
  title: string;
  /** Whether it holds today. */
  met: boolean;
  /** True when the server refuses to open the vote without it. See the header. */
  blocks: boolean;
  /** The fact that makes it so, in full. */
  proof: string;
  /** The same fact in the fewest words, for the quiet setting. */
  brief: string;
  /** The page that fixes it, as an address a screen links to, or null when there is nothing to fix. */
  fixAt: string | null;
}

export interface OpenStone {
  id: string;
  title: string;
  fixAt: string;
}

export interface PreflightFacts {
  /** The facts the read of what the carry changes is built from. This card reads the same roll, slate, season and selection. */
  carry: CarryFacts;
  /** Blocking stones still open that the vote does not carry. */
  openStones: OpenStone[];
  /** Blocking stones only the host can set, which the vote carries open. */
  carriedOpen: string[];
  /** Governance is on for members, which is where the vote is held. */
  governanceOn: boolean;
  /** The launch vote that is open now, or null. */
  voteOpen: { answered: number; onTheRoll: number; closesOn: string } | null;
  /**
   * Everybody the proposal could name for the steward role today: a founder on the vote's roll as it would freeze,
   * the two tests the propose route makes (`launchSlateProblem`, server/lib/launchProposal.ts).
   */
  candidates: Person[];
  /**
   * Who may open the vote today: the founders on the roll of founders, people present here (`launchRoll("founders")`,
   * which leaves out an account that has left, is not present, or is an agent's). The propose route lets only a person
   * holding the founder role open it. Empty: nobody can, whatever else is met.
   */
  openers: Person[];
  /** The village's own clock, so every day on the card is the day the village reads (the propose notice's clock). */
  timeZone: string;
  /** Who chose what the launch hands over, and the day, or null when nobody has. */
  handoverChosen: { by: string; on: string } | null;
}

export interface Preflight {
  /** True when every blocking condition is met: the route would open the vote. */
  canOpen: boolean;
  heading: string;
  headingBrief: string;
  conditions: PreflightCondition[];
}

interface Words {
  and: string;
  nobody: string;
  title: Record<PreflightId, string>;
  heading: { open: string; carried: string; ready: string; short(n: number): string };
  headingBrief: { open: string; carried: string; ready: string; short(n: number): string };
  /** The heading's second sentence: the conditions the card lists as open that do not hold the vote back. */
  besides: { ready(m: number): string; short(m: number): string; brief(m: number): string };
  opener: { some(names: string): [string, string]; none: [string, string] };
  door: {
    ahead: [string, string];
    open(answered: number, of: number, closesOn: string): [string, string];
    carried(day: string): [string, string];
  };
  stones: {
    done: [string, string];
    doneCarrying(n: number, titles: string): [string, string];
    open(n: number, titles: string): [string, string];
  };
  governance: { on: [string, string]; off: [string, string] };
  roll: {
    enough(n: number, names: string, need: number): [string, string];
    short(n: number, names: string, need: number): [string, string];
    away(name: string, reason: "not_signed_in" | "left"): string;
  };
  stewards: {
    choose(names: string): [string, string];
    nobodyToName: [string, string];
    named(named: string, accepted: string): [string, string];
    namedNobody: [string, string];
  };
  season: {
    turns(to: string, endsOn: string): [string, string];
    runs(name: string, endsOn: string): [string, string];
    noNext: [string, string];
    runsOn(name: string, endsOn: string): [string, string];
    noEnd(name: string): [string, string];
  };
  handover: {
    chosen(n: number, titles: string, by: string, on: string): [string, string];
    chosenNone(by: string, on: string): [string, string];
    notChosen: [string, string];
  };
}

const EN: Words = {
  and: "and",
  nobody: "nobody",
  title: {
    door: "The vote itself",
    opener: "Who can open it",
    stones: "The stones that block the vote",
    governance: "Where the vote is held",
    roll: "The launch roll",
    stewards: "Who carries the steward role",
    season: "The season the launch begins",
    handover: "What the launch hands to the village",
  },
  heading: {
    open: "The launch vote is open.",
    carried: "The launch vote has carried.",
    ready: "Every condition the vote needs is met. A founder can open it.",
    short: (n) => (n === 1 ? "One condition stands between here and the vote." : `${n} conditions stand between here and the vote.`),
  },
  headingBrief: {
    open: "Vote open.",
    carried: "Carried.",
    ready: "Ready to open.",
    short: (n) => `${n} to go.`,
  },
  besides: {
    ready: (m) => (m === 1 ? "One is still open, and it does not hold the vote back." : `${m} are still open, and they do not hold the vote back.`),
    short: (m) => (m === 1 ? "One more is open, and it does not hold the vote back." : `${m} more are open, and they do not hold the vote back.`),
    brief: (m) => `${m} open, not blocking.`,
  },
  opener: {
    some: (names) => [`Opening the vote is a founder's act, and ${names} can open it.`, `Opened by a founder: ${names}.`],
    none: [
      "Nobody can open this vote today. Opening it is a founder's act, and no account holding the founder role is a person present in the village now: each has left, has not signed in, or is an agent's.",
      "Nobody can open it.",
    ],
  },
  door: {
    ahead: ["This village has not held its launch vote, and none is open.", "Not held yet."],
    open: (a, of, on) => [`The vote is open now. ${a} of ${of} have answered, and its window ends on ${on}.`, `Open: ${a} of ${of}. Ends ${on}.`],
    carried: (day) => [day ? `The vote carried on ${day}. It is held once.` : "The vote has carried. It is held once.", day ? `Carried ${day}.` : "Carried."],
  },
  stones: {
    done: ["Every stone that blocks the vote reads done.", "All done."],
    doneCarrying: (n, titles) => [
      n === 1
        ? `Every stone that blocks the vote reads done, except one only the host can set, which this vote carries open: ${titles}.`
        : `Every stone that blocks the vote reads done, except ${n} only the host can set, which this vote carries open: ${titles}.`,
      `Done. ${n} carried open: ${titles}.`,
    ],
    open: (n, titles) => [n === 1 ? `One is still open: ${titles}.` : `${n} are still open: ${titles}.`, `${n} open: ${titles}.`],
  },
  governance: {
    on: ["Governance is on for members, which is where the village votes.", "On for members."],
    off: ["Governance is off for members. The vote is held there, so it cannot open until it is on.", "Off for members."],
  },
  roll: {
    enough: (n, names, need) => [`${n} on the roll: ${names}. The vote carries on ${need} yeses, unless one of them says no.`, `${n} on the roll. Needs ${need} yeses.`],
    short: (n, names, need) => [
      n === 0 ? `Nobody is on the roll, and the vote needs ${need}.` : `${n} on the roll, and the vote needs ${need}: ${names}.`,
      `${n} of ${need} on the roll.`,
    ],
    away: (name, reason) =>
      reason === "not_signed_in"
        ? `${name} holds the founder role and does not count as present here, so that account is not on the roll.`
        : `${name} holds the founder role and has left the village, so that account does not count.`,
  },
  stewards: {
    choose: (names) => [`The founder who opens the vote names who carries the steward role, from: ${names}. Whoever is named and accepts holds it when the vote carries.`, `Named at the ask, from: ${names}.`],
    nobodyToName: ["No founder on the vote's roll can be named. With nobody named, nobody is seated and no power crosses.", "Nobody to name."],
    named: (named, accepted) => [`Named on the open vote: ${named}. Accepted so far: ${accepted}.`, `Named: ${named}. Accepted: ${accepted}.`],
    namedNobody: ["The open vote names nobody. If it carries, nobody is seated and no power crosses.", "Nobody named."],
  },
  season: {
    turns: (to, endsOn) => [`${to} begins the day the vote carries. A steward seated then holds the role until ${endsOn}.`, `${to} begins. Stewards until ${endsOn}.`],
    runs: (name, endsOn) => [`${name} began today, so a carry today begins no new season. A steward seated today holds the role until ${endsOn}.`, `${name} runs. Stewards until ${endsOn}.`],
    noNext: ["No next season is on the calendar. The vote can open without one, and then the season does not turn and nobody may be seated as a steward.", "No next season."],
    runsOn: (name, endsOn) => [`${name} is running until ${endsOn}, so this vote turns no season. The next season can wait until after the vote. A steward seated now holds the role until ${endsOn}.`, `${name} runs. Stewards until ${endsOn}.`],
    noEnd: (name) => [`${name} has no end date. The vote can open without one, and then nobody can be seated as a steward, because a steward role ends with its season.`, `${name} has no end date.`],
  },
  handover: {
    chosen: (n, titles, by, on) => [
      n === 1 ? `One power crosses to the village when the vote carries: ${titles}. Chosen by ${by} on ${on}.` : `${n} powers cross to the village when the vote carries: ${titles}. Chosen by ${by} on ${on}.`,
      `${n} cross. Chosen ${on}.`,
    ],
    chosenNone: (by, on) => [`No power crosses to the village at the launch. ${by} chose that on ${on}, and the stewards can hand each one over later.`, `None cross. Chosen ${on}.`],
    notChosen: ["Nobody has chosen what the launch hands to the village. The vote can open without it, and then it hands over nothing.", "Not chosen."],
  },
};

const ES: Words = {
  and: "y",
  nobody: "nadie",
  title: {
    door: "La votación en sí",
    opener: "Quién puede abrirla",
    stones: "Las piedras que bloquean la votación",
    governance: "Dónde se celebra la votación",
    roll: "La lista del lanzamiento",
    stewards: "Quién ocupa el rol de custodia",
    season: "La temporada que el lanzamiento inicia",
    handover: "Lo que el lanzamiento entrega a la aldea",
  },
  heading: {
    open: "La votación de lanzamiento está abierta.",
    carried: "La votación de lanzamiento se aprobó.",
    ready: "Se cumplen todas las condiciones que la votación necesita. Una persona fundadora puede abrirla.",
    short: (n) => (n === 1 ? "Falta una condición para la votación." : `Faltan ${n} condiciones para la votación.`),
  },
  headingBrief: {
    open: "Votación abierta.",
    carried: "Aprobada.",
    ready: "Lista para abrir.",
    short: (n) => `Faltan ${n}.`,
  },
  besides: {
    ready: (m) => (m === 1 ? "Una sigue abierta, y no detiene la votación." : `${m} siguen abiertas, y no detienen la votación.`),
    short: (m) => (m === 1 ? "Otra más está abierta, y no detiene la votación." : `Otras ${m} están abiertas, y no detienen la votación.`),
    brief: (m) => `${m} abiertas, sin bloquear.`,
  },
  opener: {
    some: (names) => [`Abrir la votación le corresponde a una persona fundadora, y ${names} puede abrirla.`, `La abre una persona fundadora: ${names}.`],
    none: [
      "Hoy nadie puede abrir esta votación. Abrirla le corresponde a una persona fundadora, y ninguna cuenta con el rol de fundación es una persona presente en la aldea ahora: cada una se ha ido, no ha iniciado sesión o es de un agente.",
      "Nadie puede abrirla.",
    ],
  },
  door: {
    ahead: ["Esta aldea no ha celebrado su votación de lanzamiento, y no hay ninguna abierta.", "Aún no celebrada."],
    open: (a, of, on) => [`La votación está abierta. Han respondido ${a} de ${of}, y su plazo termina el ${on}.`, `Abierta: ${a} de ${of}. Termina el ${on}.`],
    carried: (day) => [day ? `La votación se aprobó el ${day}. Se celebra una sola vez.` : "La votación se aprobó. Se celebra una sola vez.", day ? `Aprobada el ${day}.` : "Aprobada."],
  },
  stones: {
    done: ["Todas las piedras que bloquean la votación están hechas.", "Todas hechas."],
    doneCarrying: (n, titles) => [
      n === 1
        ? `Todas las piedras que bloquean la votación están hechas, salvo una que solo puede fijar el anfitrión y que esta votación lleva abierta: ${titles}.`
        : `Todas las piedras que bloquean la votación están hechas, salvo ${n} que solo puede fijar el anfitrión y que esta votación lleva abiertas: ${titles}.`,
      `Hechas. ${n} siguen abiertas: ${titles}.`,
    ],
    open: (n, titles) => [n === 1 ? `Una sigue abierta: ${titles}.` : `${n} siguen abiertas: ${titles}.`, `${n} abiertas: ${titles}.`],
  },
  governance: {
    on: ["La gobernanza está activa para los miembros, que es donde vota la aldea.", "Activa para miembros."],
    off: ["La gobernanza está apagada para los miembros. La votación se celebra ahí, así que no puede abrirse hasta que esté activa.", "Apagada para miembros."],
  },
  roll: {
    enough: (n, names, need) => [`${n} en la lista: ${names}. La votación se aprueba con ${need} síes, salvo que alguien de la lista diga que no.`, `${n} en la lista. Necesita ${need} síes.`],
    short: (n, names, need) => [
      n === 0 ? `No hay nadie en la lista, y la votación necesita ${need}.` : `${n} en la lista, y la votación necesita ${need}: ${names}.`,
      `${n} de ${need} en la lista.`,
    ],
    away: (name, reason) =>
      reason === "not_signed_in"
        ? `${name} tiene el rol de fundación y no cuenta como presente aquí, así que esa cuenta no está en la lista.`
        : `${name} tiene el rol de fundación y ha dejado la aldea, así que esa cuenta no cuenta.`,
  },
  stewards: {
    choose: (names) => [`La persona fundadora que abre la votación nombra quién ocupa el rol de custodia, entre: ${names}. Quien sea nombrado y acepte lo ocupa cuando la votación se apruebe.`, `Se nombra al abrir, entre: ${names}.`],
    nobodyToName: ["Nadie tiene el rol de fundación, así que no se puede nombrar a nadie. Sin nadie nombrado, nadie ocupa el rol y ningún poder se traspasa.", "Nadie a quien nombrar."],
    named: (named, accepted) => [`Nombrados en la votación abierta: ${named}. Han aceptado hasta ahora: ${accepted}.`, `Nombrados: ${named}. Han aceptado: ${accepted}.`],
    namedNobody: ["La votación abierta no nombra a nadie. Si se aprueba, nadie ocupa el rol y ningún poder se traspasa.", "Nadie nombrado."],
  },
  season: {
    turns: (to, endsOn) => [`${to} empieza el día en que la votación se apruebe. Quien ocupe entonces el rol de custodia lo tiene hasta el ${endsOn}.`, `${to} empieza. Custodia hasta el ${endsOn}.`],
    runs: (name, endsOn) => [`${name} empezó hoy, así que una aprobación hoy no inicia una temporada nueva. Quien ocupe hoy el rol de custodia lo tiene hasta el ${endsOn}.`, `${name} en curso. Custodia hasta el ${endsOn}.`],
    noNext: ["No hay una temporada siguiente en el calendario. La votación puede abrirse sin ella, y entonces la temporada no cambia y puede que nadie ocupe el rol de custodia.", "Sin temporada siguiente."],
    runsOn: (name, endsOn) => [`${name} está en curso hasta el ${endsOn}, así que esta votación no cambia de temporada. La temporada siguiente puede esperar hasta después de la votación. Quien ocupe ahora el rol de custodia lo tiene hasta el ${endsOn}.`, `${name} en curso. Custodia hasta el ${endsOn}.`],
    noEnd: (name) => [`${name} no tiene fecha de fin. La votación puede abrirse sin ella, y entonces nadie puede ocupar el rol de custodia, porque ese rol termina con su temporada.`, `${name} sin fecha de fin.`],
  },
  handover: {
    chosen: (n, titles, by, on) => [
      n === 1 ? `Un poder se traspasa a la aldea cuando la votación se apruebe: ${titles}. Lo eligió ${by} el ${on}.` : `${n} poderes se traspasan a la aldea cuando la votación se apruebe: ${titles}. Lo eligió ${by} el ${on}.`,
      `Se traspasan ${n}. Elegido el ${on}.`,
    ],
    chosenNone: (by, on) => [`Ningún poder se traspasa a la aldea en el lanzamiento. ${by} lo eligió el ${on}, y las personas custodias pueden entregar cada uno más adelante.`, `Ninguno. Elegido el ${on}.`],
    notChosen: ["Nadie ha elegido qué entrega el lanzamiento a la aldea. La votación puede abrirse sin ello, y entonces no entrega nada.", "Sin elegir."],
  },
};

const WORDS: Record<CarryLang, Words> = { en: EN, es: ES };

/** The day an instant falls on in the village's clock (the propose notice's `deadlineInVillage` reads the same). */
export function villageDay(at: unknown, timeZone: string): string {
  const d = at instanceof Date ? at : new Date(String(at ?? ""));
  if (!at || !Number.isFinite(d.getTime())) return "";
  try {
    return civilDateKey(d, timeZone || "UTC");
  } catch {
    return civilDateKey(d, "UTC");
  }
}

/** The pre-flight card, from today's facts. */
export function launchPreflight(facts: PreflightFacts, lang: CarryLang = "en"): Preflight {
  const w = WORDS[lang];
  const c = facts.carry;
  const list = (names: readonly string[]): string => {
    if (names.length === 0) return w.nobody;
    if (names.length === 1) return names[0];
    return `${names.slice(0, -1).join(", ")} ${w.and} ${names[names.length - 1]}`;
  };
  const conditions: PreflightCondition[] = [];
  const add = (id: PreflightId, met: boolean, blocks: boolean, words: [string, string], fixAt: string | null = null) =>
    conditions.push({ id, title: w.title[id], met, blocks, proof: words[0], brief: words[1], fixAt: met ? null : fixAt });

  // The vote itself: held once, and one at a time.
  const carried = c.kind === "carried";
  add(
    "door",
    !carried && !facts.voteOpen,
    true,
    carried ? w.door.carried(villageDay(c.launchedAt, facts.timeZone)) : facts.voteOpen ? w.door.open(facts.voteOpen.answered, facts.voteOpen.onTheRoll, facts.voteOpen.closesOn) : w.door.ahead,
  );

  // Who can open it: only a person holding the founder role (the propose route), so a village with none reads short
  // whatever else is met. Asked only while the vote is ahead.
  if (!carried && !facts.voteOpen) {
    add("opener", facts.openers.length > 0, true, facts.openers.length ? w.opener.some(list(facts.openers.map((p) => p.name))) : w.opener.none, "/admin?tab=players");
  }

  // The stones.
  const stoneTitles = list(facts.openStones.map((s) => s.title));
  add(
    "stones",
    facts.openStones.length === 0,
    true,
    facts.openStones.length
      ? w.stones.open(facts.openStones.length, stoneTitles)
      : facts.carriedOpen.length
        ? w.stones.doneCarrying(facts.carriedOpen.length, list(facts.carriedOpen))
        : w.stones.done,
    facts.openStones[0]?.fixAt ?? null,
  );

  add("governance", facts.governanceOn, true, facts.governanceOn ? w.governance.on : w.governance.off, "/modules/governance");

  // The roll, by name, with whoever holds the founder role and is not on it.
  const onRoll = c.roll.onIt.length;
  const enough = onRoll >= c.roll.yesNeeded;
  const rollWords = enough ? w.roll.enough(onRoll, list(c.roll.onIt.map((p) => p.name)), c.roll.yesNeeded) : w.roll.short(onRoll, list(c.roll.onIt.map((p) => p.name)), c.roll.yesNeeded);
  // Each founder who is off the roll, by name, with the one thing that would put them on it.
  const away = c.roll.notOnIt.map((p) => ` ${w.roll.away(p.name, p.reason)}`).join("");
  add("roll", enough, true, [`${rollWords[0]}${away}`, rollWords[1]], "/admin?tab=players");

  // The steward list. The vote opens without one, and then nobody is seated.
  if (c.slate) {
    const accepted = c.slate.accepted.filter((id) => !c.slate!.declined.includes(id)).map((id) => c.nameOf(id));
    add("stewards", c.slate.named.length > 0, false, c.slate.named.length ? w.stewards.named(list(c.slate.named.map((p) => p.name)), list(accepted)) : w.stewards.namedNobody);
  } else {
    add("stewards", facts.candidates.length > 0, false, facts.candidates.length ? w.stewards.choose(list(facts.candidates.map((p) => p.name))) : w.stewards.nobodyToName, "/admin?tab=players");
  }

  // The season. The vote opens without a next season, and then no steward is seated.
  const turn = c.season;
  const term = c.stewardTerm.endsOn;
  if (turn.turned) {
    add("season", !!term, false, term ? w.season.turns(turn.to.name, term) : w.season.noEnd(turn.to.name), "/admin?tab=season");
  } else if (turn.reason === "began_that_day" && turn.running) {
    add("season", !!term, false, term ? w.season.runs(turn.running.name, term) : w.season.noEnd(turn.running.name), "/admin?tab=season");
  } else if (runsToItsEnd(turn) && term) {
    add("season", true, false, w.season.runsOn(turn.running!.name, term), "/admin?tab=season");
  } else {
    add("season", false, false, w.season.noNext, "/admin?tab=season");
  }

  // What the launch hands over. Chosen is an answer, even when the answer is nothing.
  const chosen = facts.handoverChosen;
  add(
    "handover",
    !!chosen,
    false,
    chosen ? (c.handover.length ? w.handover.chosen(c.handover.length, list(c.handover), chosen.by, chosen.on) : w.handover.chosenNone(chosen.by, chosen.on)) : w.handover.notChosen,
    "/journey-to-launch",
  );

  const unmet = conditions.filter((x) => x.blocks && !x.met && x.id !== "door").length;
  const canOpen = conditions.every((x) => !x.blocks || x.met);
  const pick = (h: Words["heading"]) => (carried ? h.carried : facts.voteOpen ? h.open : canOpen ? h.ready : h.short(unmet));
  // The heading counts what the card lists: the conditions that hold the vote back, and then, so the count never
  // reads short of the list beneath it, the open ones that do not.
  const besides = carried || facts.voteOpen ? 0 : conditions.filter((x) => !x.blocks && !x.met).length;
  const more = (first: string, line: (m: number) => string) => (besides ? `${first} ${line(besides)}` : first);
  return {
    canOpen,
    heading: more(pick(w.heading), canOpen ? w.besides.ready : w.besides.short),
    headingBrief: more(pick(w.headingBrief), w.besides.brief),
    conditions,
  };
}
