/**
 * THE REQUIREMENT VIEW: the road to launch as one list.
 *
 * Four sources, read where each is already read, laid on the fourteen stones
 * (shared/roadStones.ts) and given one state each:
 *
 *   launch rows     `launchStatus`, the launch page's own read. The spine.
 *   setup seeds     `setupGameMap`, the setup game's own read
 *   module needs    `setupNeeds` of every module the village runs
 *   wizard steps    the Setup Wizard's eight, as doors
 *
 * ── WHAT HOLDS THE VOTE BACK IS EXACTLY WHAT HOLDS IT BACK TODAY ────────────
 *
 * Only two things count toward a stone's `blocking` number, and both are what
 * `POST /api/admin/launch/propose` already refuses on:
 *
 *   a blocking launch row that is still open and that the vote does not carry
 *   a condition of the pre-flight card that blocks (the roll being short)
 *
 * and one more for a village nobody has claimed. So the road's total is the
 * launch page's `blockingOpen` less the rows the vote carries, plus those
 * conditions, and `roadView.test.ts` holds that sum. A seed never blocks and a
 * module need never blocks, because neither does today: a seed's launch row
 * is what blocks, and no need has a check anywhere in the server. Each is
 * listed on its stone with the most this server can say about it.
 *
 * ── THE STATES ──────────────────────────────────────────────────────────────
 *
 *   done      proved, or attested by a person
 *   declined  a founder answered by declining, on the record. It is an answer.
 *   carried   a blocking row only the host can set, which the vote carries open
 *   partly    part of it is there
 *   planted   a seed's handles are set and nothing has checked it live
 *   open      not there
 *   unknown   not knowable here: no check is wired for it
 *   door      a control that lives on this stone and has no state of its own
 *             in this view (a wizard step: the rows beside it carry the proof)
 *
 * ── A STONE ─────────────────────────────────────────────────────────────────
 *
 * A stone is WALKED when nothing on it still holds the vote back. The first
 * stone in order that is not walked is the CURRENT one, and any later one
 * that is not walked is AHEAD. Stones are walked in any order, so a walked
 * stone can follow the current one. The last stone, the vote, is walked only
 * when the vote has carried, and then every stone is: the list is a record.
 *
 * PURE. Every input is a fact a route read (server/routes/road.ts).
 */
import type { SetupRow } from "../../shared/setupMeasure";
import type { LaunchFacts } from "../../shared/launchFacts";
import {
  ROAD_STONE_IDS,
  WIZARD_FIELD_STEPS,
  WIZARD_STEP_ROWS,
  WIZARD_STEP_STONES,
  ROAD_WIZARD_STEPS,
  wizardStepSetting,
  needKey,
  stoneOfLaunchRow,
  stoneOfNeed,
  stoneOfSeed,
  stoneOfWizardStep,
  type RoadStoneId,
  type RoadWizardStep,
} from "../../shared/roadStones";
import type { RoadCondition, RoadItem, RoadItemState, RoadStone, RoadView } from "../../shared/roadView";
import type { SetupNeed } from "../../shared/setupNeeds";
import type { LaunchItemStatus } from "./launch";
import type { CarryLang } from "./launchCarryChanges";
import type { PreflightCondition, PreflightId } from "./launchPreflight";
import type { SeedState, SetupGameMap } from "../routes/setupGame";

export type { RoadCondition, RoadConditionId, RoadItem, RoadItemState, RoadStone, RoadView } from "../../shared/roadView";

export interface RoadModule {
  id: string;
  name: string;
  lifecycle: string;
  setupNeeds?: readonly SetupNeed[];
}

export interface RoadViewInput {
  facts: Pick<LaunchFacts, "claimed" | "voteCarried" | "checklistFrozen" | "voteOpen">;
  /** `launchStatus(...).items`: every launch row that applies to this village, with its state. */
  rows: readonly LaunchItemStatus[];
  /** The setup game's map: the seeds, the layers and the modules that list them. */
  map: Pick<SetupGameMap, "layers" | "modules" | "seeds">;
  /** Every module, with the lifecycle it has now. */
  modules: readonly RoadModule[];
  /** The pre-flight card (server/lib/launchPreflight.ts). */
  preflight: { canOpen: boolean; conditions: readonly PreflightCondition[] };
  /**
   * The person reading: whether they stand on the member rung (the test the
   * budgets read with), and what the village calls the agreement a member
   * signs. Absent, the Claim stone says nothing about them.
   */
  you?: { member: boolean; commitment: string } | null;
  /**
   * Make this yours, measured (shared/setupMeasure.ts `measureSetup`, the wizard's own measure) from the stored brand
   * document: each step's state on its stone, so the road and the wizard can never disagree (the one setup road, item
   * 40). Absent, each step is a door, as before.
   */
  wizard?: readonly SetupRow[] | null;
  /** The list of what people gave before the Game began (server/lib/launchContributions.ts): how many lines, or "nobody". */
  honour?: { lines: number; none: boolean } | null;
}

/** Which stone a pre-flight condition is a fact about. The three left out are the card's own, on the vote. */
const CONDITION_STONES: Partial<Record<PreflightId, RoadStoneId>> = {
  roll: "people",
  season: "modules",
  stewards: "handover",
  handover: "handover",
};

interface HonourFacts {
  lines: number;
  none: boolean;
  voting: boolean;
  carried: boolean;
}

interface Words {
  claimed: { title: string; proof(met: boolean): string; brief(met: boolean): string };
  signed: { title(commitment: string): string; proof(met: boolean, commitment: string): string; brief(met: boolean): string };
  honour: { title: string; proof(at: HonourFacts): string; brief(at: HonourFacts): string };
}

const EN: Words = {
  honour: {
    title: "What people gave before the Game is answered",
    proof: ({ lines, none, voting, carried }) =>
      carried
        ? lines > 0
          ? `The launch vote carried the list, with ${lines === 1 ? "one line" : `${lines} lines`} on it. It cannot change any more.`
          : "The launch vote carried no list. Anything still owed for before is a mint request now."
        : voting
          ? lines > 0
            ? "The launch vote is open with the list as it stands. Nothing on it can change until the vote ends."
            : "The launch vote is open and carries no list. Nothing can be added until the vote ends."
          : lines > 0
            ? `${lines === 1 ? "One line is" : `${lines} lines are`} on the list. The launch vote carries the list, and nothing moves until it does.`
            : none
              ? "A founder has said nobody gave anything before."
              : "Not answered yet. The vote can open without it, and then it carries no list: anything owed for before would be an ordinary mint request afterwards.",
    brief: ({ lines, none, voting, carried }) => (lines > 0 ? (lines === 1 ? "One line listed." : `${lines} lines listed.`) : carried ? "The launch vote carried no list." : voting ? "The open vote carries no list." : none ? "Nobody gave anything before." : "Not answered yet. The vote can open without it."),
  },
  claimed: {
    title: "A founder has claimed the village",
    proof: (met) => (met ? "A founder account exists, so the shared setup password is spent." : "Nobody has claimed this village yet. Claiming it makes the first founder account."),
    brief: (met) => (met ? "Claimed." : "Not claimed yet."),
  },
  signed: {
    title: (c) => `You have signed the ${c}`,
    proof: (met, c) =>
      met
        ? "You are a member of the village, so the budgets and every member page are open to you."
        : `A founder plays by the same rules as every player. The budgets and the member pages open at the member rung, and you are not on it yet. Sign the ${c}, and once the village accepts your signing you are a member.`,
    brief: (met) => (met ? "Signed and accepted." : "Not signed yet."),
  },
};

const ES: Words = {
  honour: {
    title: "Está respondido lo que se aportó antes del Juego",
    proof: ({ lines, none, voting, carried }) =>
      carried
        ? lines > 0
          ? `La votación de lanzamiento llevó la lista, con ${lines === 1 ? "una línea" : `${lines} líneas`}. Ya no puede cambiar.`
          : "La votación de lanzamiento no llevó ninguna lista. Lo que todavía se deba de antes se pide ahora como una emisión."
        : voting
          ? lines > 0
            ? "La votación de lanzamiento está abierta con la lista tal como está. Nada en ella puede cambiar hasta que termine la votación."
            : "La votación de lanzamiento está abierta y no lleva ninguna lista. No se puede agregar nada hasta que termine."
          : lines > 0
            ? `${lines === 1 ? "Hay una línea" : `Hay ${lines} líneas`} en la lista. La votación de lanzamiento lleva la lista y nada se mueve hasta que se apruebe.`
            : none
              ? "Una persona fundadora dijo que nadie aportó nada antes."
              : "Todavía sin respuesta. La votación puede abrirse sin ella y entonces no lleva ninguna lista: lo que se deba de antes se pediría después como una emisión común.",
    brief: ({ lines, none, voting, carried }) => (lines > 0 ? (lines === 1 ? "Una línea en la lista." : `${lines} líneas en la lista.`) : carried ? "La votación de lanzamiento no llevó lista." : voting ? "La votación abierta no lleva lista." : none ? "Nadie aportó nada antes." : "Sin respuesta. La votación puede abrirse sin ella."),
  },
  claimed: {
    title: "Una persona fundadora ha reclamado la aldea",
    proof: (met) => (met ? "Existe una cuenta de fundación, así que la contraseña compartida de instalación ya no sirve." : "Nadie ha reclamado esta aldea todavía. Reclamarla crea la primera cuenta de fundación."),
    brief: (met) => (met ? "Reclamada." : "Sin reclamar todavía."),
  },
  signed: {
    title: (c) => `Has firmado ${c}`,
    proof: (met, c) =>
      met
        ? "Eres miembro de la aldea, así que los presupuestos y todas las páginas de miembros están abiertos para ti."
        : `Una persona fundadora juega con las mismas reglas que cualquier jugador. Los presupuestos y las páginas de miembros se abren en el escalón de miembro, y todavía no estás en él. Firma ${c}, y cuando la aldea acepte tu firma serás miembro.`,
    brief: (met) => (met ? "Firmado y aceptado." : "Sin firmar todavía."),
  },
};

function rowItem(r: LaunchItemStatus): RoadItem {
  const at = stoneOfLaunchRow(r);
  const ok = r.state === "ok";
  const carried = !ok && r.severity === "blocking" && r.carriedByVote === true;
  const state: RoadItemState = r.declinedBy ? "declined" : ok ? "done" : carried ? "carried" : r.state === "partial" ? "partly" : "open";
  return {
    source: "launch",
    id: r.id,
    stone: at.stone,
    placed: at.placed,
    title: r.title,
    state,
    blocks: r.severity === "blocking" && !ok && !carried,
    detail: r.detail ?? "",
    fixAt: r.fixAt || null,
    weight: r.severity,
    why: r.why,
    fixLabel: r.fixLabel,
    manual: r.checkKey.startsWith("manual:"),
    declinable: r.declinable === true,
    ...(r.declinedAt || r.confirmedAt ? { answeredAt: r.declinedAt ?? r.confirmedAt } : {}),
  };
}

function seedItem(s: SeedState, rows: ReadonlyMap<string, LaunchItemStatus>, module: string | undefined): RoadItem {
  const at = stoneOfSeed(s);
  const row = s.launchRequirement ? rows.get(s.launchRequirement) : undefined;
  // A seed's launch row is its live check, where it has one. Its handles are the most this server can say otherwise.
  let state: RoadItemState;
  if (row?.state === "ok") state = s.liveStrength === "alive" ? "done" : "planted";
  else if (row?.state === "partial") state = "planted";
  else if (row) state = "open";
  else state = s.planted === "yes" ? "planted" : s.planted === "partly" ? "partly" : s.planted === "no" ? "open" : "unknown";
  return {
    source: "seed",
    id: s.id,
    stone: at.stone,
    placed: at.placed,
    title: s.title,
    state,
    blocks: false,
    detail: row?.detail ?? "",
    fixAt: row?.fixAt || (s.handles.some((h) => h.store === "village-secret") ? "/admin?tab=integrations" : null),
    weight: s.need,
    ...(module ? { module } : {}),
    ...(s.launchRequirement ? { row: s.launchRequirement } : {}),
    seed: { grants: s.consequence, cost: s.cost, undo: s.undo, byHand: s.byHand, keystone: s.keystone, hosting: s.bootstrap },
  };
}

function needItem(m: RoadModule, n: SetupNeed): RoadItem {
  const at = stoneOfNeed(m.id, n.id);
  return {
    source: "need",
    id: needKey(m.id, n.id),
    stone: at.stone,
    placed: at.placed,
    title: n.title,
    // No need has a check anywhere in the server, so this is the honest answer for every one of them.
    state: "unknown",
    blocks: false,
    detail: "",
    fixAt: n.fixAt,
    weight: n.need,
    module: m.id,
  };
}

/**
 * A measured step's state on the road: done, still to do, or not known. A step the road cannot measure stays a door and
 * out of the count: the guide and the needs are read live by the wizard (the helper's status, the needs scope), so
 * unless the founder ticked them the road would only be guessing, and a guess could contradict the wizard's own chip.
 */
function wizardState(row: SetupRow | undefined): RoadItemState {
  if (!row) return "door";
  if (row.source === "declared" && row.state === "unknown") return "door";
  return row.state === "done" ? "done" : row.state === "todo" ? "open" : "unknown";
}

function wizardItems(wizard?: readonly SetupRow[] | null): RoadItem[] {
  return ROAD_WIZARD_STEPS.map((step) => {
    const at = stoneOfWizardStep(step);
    const row = wizard?.find((r) => r.key === step);
    return {
      source: "wizard" as const,
      id: step,
      stone: at.stone,
      placed: at.placed,
      title: WIZARD_STEP_STONES[step].label,
      state: wizardState(row),
      blocks: false,
      detail: blankLine(row),
      // The step by its own key: the road opens the stone that holds it (roadDoor.ts), never the stone last worked on.
      fixAt: `/admin?tab=setup&setting=${wizardStepSetting(step)}`,
      weight: "optional" as const,
      fields: Object.keys(WIZARD_FIELD_STEPS).filter((f) => WIZARD_FIELD_STEPS[f] === step),
    };
  });
}

/** What the wizard still has blank in a step, as one line, or "". */
function blankLine(row: SetupRow | undefined): string {
  return row && row.blank.length > 0 ? `Still blank: ${row.blank.join(", ")}` : "";
}

/**
 * A launch row that is also a wizard step (WIZARD_STEP_ROWS): one item, the row, carrying the step's boxes and what is
 * still blank in them. The row's check decides, except that an optional row is done when the step says done too.
 */
function withStep(item: RoadItem, step: RoadWizardStep, wizard?: readonly SetupRow[] | null): RoadItem {
  const row = wizard?.find((r) => r.key === step);
  const stepDone = row?.state === "done";
  const state: RoadItemState = item.weight === "optional" && stepDone && item.state === "open" ? "done" : item.state;
  return {
    ...item,
    state,
    detail: [item.detail, blankLine(row)].filter(Boolean).join(" "),
    fields: Object.keys(WIZARD_FIELD_STEPS).filter((f) => WIZARD_FIELD_STEPS[f] === step),
    wizard: step,
  };
}

/** Every item of the four sources, each on its stone. Order: rows, wizard steps, seeds, needs. */
export function roadItems(input: Pick<RoadViewInput, "rows" | "map" | "modules" | "wizard">): RoadItem[] {
  const rows = new Map(input.rows.map((r) => [r.id, r]));
  const on = (lifecycle: string) => lifecycle !== "off";

  const seeds: RoadItem[] = [];
  const seen = new Set<string>();
  const addSeed = (id: string, module: string | undefined) => {
    const s = input.map.seeds[id];
    if (!s || seen.has(id)) return;
    seen.add(id);
    seeds.push(seedItem(s, rows, module));
  };
  // The platform's own layers first, so a seed a layer and a module both list reads as the platform's.
  for (const layer of input.map.layers) for (const id of layer.seeds) addSeed(id, undefined);
  for (const m of input.map.modules) if (on(m.lifecycle)) for (const id of m.seeds) addSeed(id, m.id);

  const needs = input.modules.filter((m) => on(m.lifecycle)).flatMap((m) => (m.setupNeeds ?? []).map((n) => needItem(m, n)));

  // Nothing asked twice: a step whose launch row is on the road rides on that row, and is not listed again.
  const stepOfRow = new Map<string, RoadWizardStep>();
  for (const [step, rowId] of Object.entries(WIZARD_STEP_ROWS) as [RoadWizardStep, string][]) if (rows.has(rowId)) stepOfRow.set(rowId, step);
  const launch = input.rows.map((r) => {
    const step = stepOfRow.get(r.id);
    return step ? withStep(rowItem(r), step, input.wizard) : rowItem(r);
  });
  const joined = new Set(stepOfRow.values());
  const wizard = wizardItems(input.wizard).filter((it) => !joined.has(it.id as RoadWizardStep));

  return [...launch, ...wizard, ...seeds, ...needs];
}

export function roadView(input: RoadViewInput, lang: CarryLang = "en"): RoadView {
  const w = lang === "es" ? ES : EN;
  const items = roadItems(input);
  const carried = input.facts.voteCarried;

  const conditionsOf = (stone: RoadStoneId): RoadCondition[] => {
    const out: RoadCondition[] = [];
    if (stone === "claim") {
      const met = input.facts.claimed;
      out.push({ id: "claimed", title: w.claimed.title, met, blocks: true, proof: w.claimed.proof(met), brief: w.claimed.brief(met), fixAt: met ? null : "/claim" });
      const you = input.you;
      if (you) {
        out.push({ id: "signed", title: w.signed.title(you.commitment), met: you.member, blocks: false, holdsStone: true, proof: w.signed.proof(you.member, you.commitment), brief: w.signed.brief(you.member), fixAt: you.member ? null : "/love-letter" });
      }
    }
    // Never holds the vote: it only keeps the stone from reading done while nobody has answered.
    if (stone === "honour" && input.honour) {
      const at: HonourFacts = { ...input.honour, voting: input.facts.voteOpen, carried };
      // While the vote is open nobody can answer, so the stone does not stand in the way of the one thing to do.
      out.push({ id: "honour", title: w.honour.title, met: at.lines > 0 || at.none || at.voting || carried, blocks: false, holdsStone: true, proof: w.honour.proof(at), brief: w.honour.brief(at), fixAt: null });
    }
    for (const c of input.preflight.conditions) {
      if (CONDITION_STONES[c.id] === stone) out.push({ id: c.id, title: c.title, met: c.met, blocks: c.blocks, proof: c.proof, brief: c.brief, fixAt: c.fixAt });
    }
    return out;
  };

  const drafts = ROAD_STONE_IDS.map((id, i) => {
    const mine = items.filter((it) => it.stone === id);
    const conditions = conditionsOf(id);
    const blocking = carried ? 0 : mine.filter((it) => it.blocks).length + conditions.filter((c) => c.blocks && !c.met).length;
    const recommended = mine.filter((it) => it.source === "launch" && it.weight === "recommended" && it.state !== "done" && it.state !== "declined").length;
    const seedsOpen = mine.filter((it) => it.source === "seed" && it.weight !== "optional" && it.state === "open").length;
    const held = !carried && conditions.some((c) => c.holdsStone && !c.met);
    const walked = id === "vote" ? carried : blocking === 0 && !held;
    return { id, n: i + 1, walked, blocking, recommended, seedsOpen, items: mine, conditions };
  });

  const current = drafts.find((d) => !d.walked)?.id ?? null;
  const stones: RoadStone[] = drafts.map(({ walked, ...d }) => ({ ...d, state: walked ? "walked" : d.id === current ? "current" : "ahead" }));

  const open = (severity: string) => input.rows.filter((r) => r.severity === severity && r.state !== "ok").length;
  return {
    stones,
    walked: stones.filter((s) => s.state === "walked").length,
    total: stones.length,
    current,
    blocking: stones.reduce((n, s) => n + s.blocking, 0),
    recommended: stones.reduce((n, s) => n + s.recommended, 0),
    rows: {
      blockingOpen: open("blocking"),
      recommendedOpen: open("recommended"),
      carriedByVote: input.rows.filter((r) => r.severity === "blocking" && r.state !== "ok" && r.carriedByVote === true).length,
    },
    vote: { carried, open: input.facts.voteOpen, canOpen: input.preflight.canOpen },
    frozen: input.facts.checklistFrozen,
  };
}
