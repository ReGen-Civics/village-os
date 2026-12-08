// @vitest-environment jsdom
/**
 * The agenda library in a room opened from a meeting template. The lead, 7 Dec
 * 2026, running the Monday rhythm's own template: "the agenda library should
 * have been here". The template's flow sits above every stage, and the library
 * lived only on the Agenda stage, so a facilitator running the flow never met
 * it. The panel now draws the room's library card under the flow whenever the
 * flow has an agenda section, and never for a flow without one.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { DEFAULT_TEMPLATES, type TemplateRoomView } from "@shared/sessionTemplates";

const api = vi.hoisted(() => ({ view: null as unknown }));
vi.mock("@/lib/gameApi", () => ({
  gameFetch: async (url: string) =>
    new Response(JSON.stringify(url.startsWith("/api/session-templates/rooms/") ? api.view : {}), { status: 200 }),
}));
vi.mock("@/modules/ModuleProvider", () => ({ useModules: () => ({ loaded: true, failed: false, modules: [] }) }));

import TemplatePanel from "./TemplatePanel";

const roomView = (seedKey: string): TemplateRoomView => {
  const t = DEFAULT_TEMPLATES.find((x) => x.seedKey === seedKey)!;
  return {
    template: { id: 2, name: t.name, category: t.category, summary: t.summary, flow: [...t.flow] },
    hosts: true,
    joined: true,
    open: true,
    here: [],
    stick: null,
    priorities: [],
    review: null,
    carried: null,
    shares: [],
    season: null,
    viewerNo: 1,
  } as TemplateRoomView;
};

const panel = () => {
  const { hook } = memoryLocation({ path: "/sessions/1" });
  return render(
    <Router hook={hook}>
      <TemplatePanel sessionId={1} agenda={[]} library={<p>Ratify the new hire policies</p>} />
    </Router>,
  );
};

afterEach(() => cleanup());

describe("the agenda library in a template's room", () => {
  it("shows under the flow of the Monday template, which has an agenda section", async () => {
    api.view = roomView("weekly-monday");
    panel();
    await screen.findByRole("heading", { level: 2 });
    expect(screen.getByText("Ratify the new hire policies")).toBeInTheDocument();
  });

  it("stays out of a flow with no agenda section", async () => {
    api.view = roomView("heart-share");
    panel();
    await screen.findByRole("heading", { level: 2 });
    expect(screen.queryByText("Ratify the new hire policies")).toBeNull();
  });
});
