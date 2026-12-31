// @vitest-environment jsdom
/**
 * Settings that used to save from a button of their own, on the one save bar. For each: a change raises the bar and is
 * in its list by its field, a refused save names it in the server's words and keeps it, and the next one sends it.
 */
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { GLOSSARY_SLOTS } from "@shared/glossary";
import { resetUnsavedForTests, unsavedCount } from "@/lib/unsavedChanges";
import BrevoListNumber from "./BrevoListNumber";
import GlossaryPanel from "./GlossaryPanel";
import MapVocabularyPanel from "./MapVocabularyPanel";
import QuestRootsEditor from "./QuestRootsEditor";
import QuestSafetyEditor from "./QuestSafetyEditor";
import QuestStepNeedsEditor from "./QuestStepNeedsEditor";
import RitesConfigPanel from "./RitesConfigPanel";
import RoleDiscoverTab from "./RoleDiscoverTab";
import WorkWithUsTab from "./WorkWithUsTab";

vi.mock("@/components/roots/RootPicker", () => ({
  default: ({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) => <button type="button" onClick={() => onChange([...value, "tending"])}>Pick tending</button>,
}));

vi.mock("@/contexts/AuthContext", () => ({ useIsAdmin: () => true, useOptionalAuth: () => null }));

const RITES = { format: "village-rites/1", rites: [] };
const type = async (label: string, value: string) => { fireEvent.change(await screen.findByLabelText(label), { target: { value } }); };

interface Surface {
  what: string;
  ui: ReactElement;
  /** What the panel reads, by the end of the address. */
  reads?: Record<string, unknown>;
  change: () => Promise<void> | void;
  /** Its rows in the list, as they read. */
  rows: string[];
  sends: [url: string, body: unknown];
}

const SURFACES: Surface[] = [
  {
    what: "Words you explain",
    ui: <GlossaryPanel password="pw" />,
    reads: { "/content/app-glossary": { moon: "One turn of the moon." } },
    change: async () => { fireEvent.change(await screen.findByLabelText(GLOSSARY_SLOTS.moon.what), { target: { value: "Our cycle." } }); },
    rows: [`${GLOSSARY_SLOTS.moon.what}Was: One turn of the moon.Now: Our cycle.`],
    sends: ["/admin/content/app-glossary", { moon: "Our cycle." }],
  },
  {
    what: "Mend the gate: Roots it grows from",
    ui: <QuestRootsEditor questId="q1" quest="Mend the gate" roots={["building"]} suggested={false} password="pw" />,
    change: () => { fireEvent.click(screen.getByText("Pick tending")); },
    rows: ["The roots it grows fromChanged"],
    sends: ["/admin/quests/q1/roots", { roots: ["building", "tending"] }],
  },
  {
    what: "Mend the gate: Steps that need a photo, document or words",
    ui: <QuestStepNeedsEditor questId="q1" quest="Mend the gate" steps={["Find the hinge", "Hang it"]} stepNeeds={[false, false]} password="pw" />,
    change: () => { fireEvent.click(screen.getByLabelText(/Hang it/)); },
    rows: ["Hang itWas: Needs noneNow: Needs one"],
    sends: ["/admin/quests/q1/step-needs", { stepNeeds: [false, true] }],
  },
  {
    what: "Mend the gate: Safety on site",
    ui: <QuestSafetyEditor questId="q1" quest="Mend the gate" password="pw" />,
    reads: { "/quests/q1/safety": { physical: false, requiredBadges: [], safetyNote: "Gloves." }, "/admin/badges": { badges: [] } },
    change: async () => {
      fireEvent.click(await screen.findByLabelText("Hands-on quest on site"));
      fireEvent.change(screen.getByLabelText("Safety note, shown as written"), { target: { value: "Boots." } });
    },
    rows: ["Hands-on quest on siteWas: NoNow: Yes", "Safety note, shown as writtenWas: Gloves.Now: Boots."],
    sends: ["/admin/quests/q1/safety", { physical: true, minAge: null, requiredBadges: [], safetyNote: "Boots.", estimateHours: null }],
  },
  {
    what: "Brevo",
    ui: <BrevoListNumber password="pw" />,
    reads: { "/admin/variables": { categories: [{ variables: [{ key: "entrance.brevo_list_id", value: 4 }] }] } },
    change: async () => { await waitFor(() => expect((screen.getByLabelText("List number") as HTMLInputElement).value).toBe("4")); await type("List number", "12"); },
    rows: ["List numberWas: 4Now: 12"],
    sends: ["/admin/variables/entrance.brevo_list_id", { value: "12" }],
  },
  {
    what: "Work With Us",
    ui: <WorkWithUsTab password="pw" />,
    reads: { "/admin/work-with-us-config": { intro: "Hello.", assistantName: "Wren", assistantGreeting: "", reciprocityOptions: [] } },
    change: async () => {
      fireEvent.change(await screen.findByDisplayValue("Hello."), { target: { value: "Welcome." } });
      fireEvent.click(screen.getByText("+ Add option"));
    },
    rows: ["Intro paragraphWas: Hello.Now: Welcome.", "Reciprocity (exchange) optionsChanged"],
    sends: ["/admin/work-with-us-config", { intro: "Welcome.", assistantName: "Wren", assistantGreeting: "", reciprocityOptions: [{ value: "", title: "", desc: "" }] }],
  },
  {
    what: "The map's words",
    ui: <MapVocabularyPanel />,
    reads: { "/map/vocabulary": { vocabulary: { road: ["Track"], water: ["Creek"], zone: [], media: ["Clay"], phases: { "1": "Seed" } } } },
    change: async () => { await type("Paths and roads", "Camino\nTrack"); },
    rows: ["Paths and roadsWas: TrackNow: Camino, Track"],
    sends: ["/admin/map/vocabulary", { vocabulary: { road: ["Camino", "Track"], water: ["Creek"], zone: [], media: ["Clay"], phases: { "1": "Seed" } } }],
  },
  {
    what: "Human Design and Gene Keys on the role draft board",
    ui: <RoleDiscoverTab password="pw" />,
    reads: { "/archetypes": [{ key: "building", name: "Maker" }], "/role-discover/mapping": { mapping: { humanDesign: {}, lines: {} } } },
    change: async () => { fireEvent.click((await screen.findAllByLabelText("Maker"))[0]); },
    rows: ["GeneratorWas: emptyNow: Maker"],
    sends: ["/role-discover/mapping", { mapping: { humanDesign: { Generator: ["building"] }, lines: {} } }],
  },
  {
    what: "The rites document",
    ui: <RitesConfigPanel password="pw" />,
    reads: { "/admin/modules": { modules: [{ id: "rites", config: { ...RITES, title: "Before" } }] } },
    change: async () => { await type("The rites document", JSON.stringify({ ...RITES, title: "Ours" })); },
    rows: ["The rites documentChanged"],
    sends: ["/admin/modules/rites/config", { config: { ...RITES, title: "Ours" } }],
  },
];

const bar = () => document.querySelector("[data-save-bar]") as HTMLElement;
let puts: { url: string; body: unknown }[];
let refuse: string | null;

describe.each(SURFACES)("$what, on the save bar", ({ what, ui, reads = {}, change, rows, sends }) => {
  beforeEach(() => {
    puts = [];
    refuse = null;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        puts.push({ url: String(url), body: JSON.parse(String(init.body)) });
        return refuse ? { ok: false, status: 409, json: async () => ({ error: refuse }) } : { ok: true, status: 200, json: async () => ({}) };
      }
      const hit = Object.keys(reads).find((end) => String(url).endsWith(end));
      return { ok: !!hit, status: hit ? 200 : 404, json: async () => (hit ? reads[hit] : null) };
    }));
  });
  afterEach(() => { cleanup(); resetUnsavedForTests(); vi.unstubAllGlobals(); });

  it("lists the change, keeps it when the server refuses, and lets go once it is saved", async () => {
    render(ui);
    await change();
    await waitFor(() => expect(unsavedCount()).toBe(rows.length));
    expect(screen.getAllByRole("button", { name: /^Save/ }), "no Save of its own to look for").toHaveLength(1);
    fireEvent.click(within(bar()).getByRole("button", { name: /not saved yet/ }));
    const list = document.querySelector("[data-save-bar-list]") as HTMLElement;
    expect(list.textContent).toContain(what);
    const pressed = within(list).getAllByRole("button");
    expect(pressed.map((r) => r.textContent)).toEqual(rows);

    refuse = "The village is voting on this.";
    fireEvent.click(within(bar()).getByRole("button", { name: /^Save( all)?$/ }));
    expect((await within(bar()).findByRole("alert")).textContent).toContain(refuse);
    expect(bar().textContent, "what was refused is still named").toContain(what);
    expect(unsavedCount()).toBe(rows.length);

    refuse = null;
    fireEvent.click(within(bar()).getByRole("button", { name: /^Save( all)?$/ }));
    await waitFor(() => expect(unsavedCount()).toBe(0));
    expect(puts).toHaveLength(2);
    expect(puts[1].url.endsWith(sends[0])).toBe(true);
    expect(puts[1].body).toEqual(sends[1]);
  });

  it("puts everything back on Discard", async () => {
    render(ui);
    await change();
    fireEvent.click(await within(await waitFor(() => { expect(bar()).toBeTruthy(); return bar(); })).findByRole("button", { name: "Discard" }));
    fireEvent.click(screen.getByRole("button", { name: "Throw away" }));
    await waitFor(() => expect(unsavedCount()).toBe(0));
    expect(puts).toEqual([]);
  });
});
