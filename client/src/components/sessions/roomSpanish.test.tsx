// @vitest-environment jsdom
/**
 * THE LIVE SESSIONS ROOM IN SPANISH (the lead, 8 Dec 2026: "finish the Spanish in the Live Sessions room: stage
 * names, 'Add to the agenda', form words, and dates in the page's language rather than the browser's").
 *
 * QA on main found the stage strip reading DROP IN, ARRIVAL, ITEMS..., the next-step bar "Lo siguiente: The work",
 * "Discard this session", "Filling in for" / "Myself", the agenda form's "Item title", "Add it", "Cancel", "No
 * circle in particular", and dates like "December 8", for a member who chose Spanish. This file starts the app's
 * own Lingui instance in Spanish from es.po with the pending es.d fragments folded in, as the build reads it, and
 * holds every one of those to Spanish; and holds the mirrors' English to the shared tables.
 */
import path from "node:path";
import { compileMessage } from "@lingui/message-utils/compileMessage";
import { generateMessageId } from "@lingui/message-utils/generateMessageId";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";
import { act, cleanup, render, screen } from "@testing-library/react";
import { setupI18n } from "@lingui/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SESSION_DISCARD_COPY, STAGE_DEFS, defaultSessionState } from "@shared/sessions";
import { ON_BEHALF_COPY } from "@shared/sessionOnBehalf";
import { VOTE_COPY } from "@shared/sessionVotes";
import { activateLocale } from "@/i18n/i18n";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { makeView } from "./__tests__/roomFixture";
import DiscardSession from "./DiscardSession";
import FacilitatorBar from "./FacilitatorBar";
import { LIBRARY_COPY } from "./libraryCopy";
import { nextStep } from "./NextStepBar";
import { dayWords, shortDay } from "./RoomBrought";
import { DISCARD_MIRROR, ON_BEHALF_MIRROR, VOTE_MIRROR, stageDefs } from "./roomStageWords";
import StageRail from "./StageRail";
import type { RoomActions } from "./useSessionRoom";

/** Every single-line entry of es.po with the es.d fragments folded in, compiled, by the id Lingui gives it. */
function spanishCatalog(): Record<string, unknown> {
  const po = mergedPoText(path.resolve(__dirname, "../../locales"), "es") as string;
  const out: Record<string, unknown> = {};
  const entry = /(?:^msgctxt "((?:[^"\\]|\\.)*)"\r?\n)?^msgid "((?:[^"\\]|\\.)+)"\r?\nmsgstr "((?:[^"\\]|\\.)+)"$/gm;
  const unquote = (s: string) => JSON.parse(`"${s}"`) as string;
  for (let m = entry.exec(po); m; m = entry.exec(po)) {
    out[generateMessageId(unquote(m[2]), m[1] === undefined ? undefined : unquote(m[1]))] = [compileMessage(unquote(m[3]))].flat();
  }
  return out;
}
const ES = spanishCatalog();

const FACILITATOR = { userId: 1, joined: true, facilitates: true, secretary: false, admin: false };
const begun = () => ({ ...defaultSessionState(), stage: "agenda" as const, startedAt: Date.UTC(2026, 11, 8, 17, 0, 0) });

afterEach(() => {
  cleanup();
  activateLocale("en", {});
});

describe("the room's new mirrors draw exactly the shared English", () => {
  it("the stages, the discard door, filling in and the vote", () => {
    expect(stageDefs(setupI18n({ locale: "en", messages: { en: {} } }))).toEqual(STAGE_DEFS);
    expectMirrorMatches(SESSION_DISCARD_COPY, DISCARD_MIRROR, {});
    expectMirrorMatches(ON_BEHALF_COPY, ON_BEHALF_MIRROR, { filledInBy: [[], ["the Secretary"]], changedBy: [[], ["the Secretary"]], fillingForLine: [["Ana"]] });
    expectMirrorMatches(VOTE_COPY, VOTE_MIRROR, { voteUp: [["The garden"]], voteDown: [["The garden"]], tally: [[3, 1]] });
  });

  it("English dates are unchanged", () => {
    expect(dayWords("2026-12-14")).toBe("December 14");
    expect(shortDay("2026-12-08T17:00:00.000Z")).toBe("December 8");
  });
});

describe("a member reading the room in Spanish", () => {
  beforeEach(() => activateLocale("es", ES as never, "es-CR"));

  it("reads the stage strip in Spanish", () => {
    render(<StageRail roomStage="agenda" shown="agenda" onShow={() => {}} />);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(["Aterrizar", "Llegada", "Agenda", "Puntos", "Acciones", "Cierre"]);
  });

  it("reads the next step in Spanish, the stage's name included", () => {
    const step = nextStep(makeView({ me: FACILITATOR, state: begun() }), Date.UTC(2026, 11, 8, 17, 5, 0));
    expect(step?.line).toBe("Lo siguiente: El trabajo");
    expect(step?.primary.label).toBe("Siguiente etapa: Puntos");
  });

  it("reads the facilitator's bar, its cues and filling in for somebody in Spanish", () => {
    const actions = { act: async () => ({ ok: true }), fillFor: () => {}, fillingFor: null } as unknown as RoomActions;
    render(<FacilitatorBar view={makeView({ me: FACILITATOR, state: begun() })} actions={actions} shown="agenda" onMoved={() => {}} />);
    expect(screen.getByText("Completar en nombre de")).toBeTruthy();
    expect(screen.getByRole("option", { name: "Mi propio nombre" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Siguiente etapa: Puntos/ })).toBeTruthy();
    act(() => screen.getByRole("button", { name: "Indicaciones para usted" }).click());
    expect(screen.getByText("Lea de nuevo la agenda con sus tiempos y luego pregunte si hay objeciones.")).toBeTruthy();
  });

  it("reads the discard door in Spanish", () => {
    render(<DiscardSession kind="discard" onConfirm={async () => ({ ok: true })} onGone={() => {}} />);
    expect(screen.getByRole("button", { name: /Descartar esta sesión/ })).toBeTruthy();
  });

  it("reads the agenda form's words in Spanish", () => {
    expect(LIBRARY_COPY.titleLabel).toBe("Título del punto");
    expect(LIBRARY_COPY.aimLabel).toBe("Propósito");
    expect(LIBRARY_COPY.addButton).toBe("Agregarlo");
    expect(LIBRARY_COPY.cancel).toBe("Cancelar");
    expect(LIBRARY_COPY.noCircle).toBe("Ningún círculo en particular");
    expect(LIBRARY_COPY.roomNoCircle).toBe("Ningún círculo en particular");
    expect(LIBRARY_COPY.addToAgenda).toBe("Agregar a la agenda");
  });

  it("reads a card's dates in the page's language, whatever the browser says", () => {
    expect(LIBRARY_COPY.neededByOn(dayWords("2026-12-14"))).toBe("Se necesita para el 14 de diciembre");
    expect(shortDay("2026-12-08T17:00:00.000Z")).toBe("8 de diciembre");
  });
});
