// @vitest-environment jsdom
/** The create form: it starts where the village's dial says, which ships as the village, and nobody is signed up unasked. */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ModuleLifecycle } from "@shared/modules";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import TokensTab from "@/components/admin/TokensTab";
import { resetUnsavedForTests } from "@/lib/unsavedChanges";

let created: any[];
let dial: string | undefined;
const draw = async (lifecycles: Record<string, ModuleLifecycle> | null) => {
  render(<TokensTab password="secret" lifecycles={lifecycles} />);
  await screen.findByRole("table");
  await userEvent.type(screen.getByPlaceholderText("slug (e.g. stay-credits)"), "beans");
  await userEvent.type(screen.getByPlaceholderText("Display name"), "Beans");
};
const create = () => screen.getByRole("button", { name: "Create" });

describe("Create on Hypha", () => {
  beforeEach(() => {
    created = [];
    dial = undefined;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST" && String(url).endsWith("/admin/tokens")) {
        created.push(JSON.parse(String(init.body)));
        return { ok: true, json: async () => ({ success: true, token: { name: "Beans" } }) };
      }
      if (String(url).includes("/admin/tokens")) return { ok: true, json: async () => ({ tokens: [], mintCapPerCycle: 0, hyphaHome: dial }) };
      if (String(url).includes("/admin/mint-requests")) return { ok: true, json: async () => ({ requests: [], cosignOver: 0 }) };
      return { ok: true, json: async () => [] };
    }));
  });
  afterEach(() => { cleanup(); resetUnsavedForTests(); vi.unstubAllGlobals(); });

  it("stays in the village when the module is on and nobody chose anything", async () => {
    await draw({ hypha: "members" });
    expect(screen.getByRole("radio", { name: "Village only" })).toBeChecked();
    await userEvent.click(create());
    await waitFor(() => expect(created).toEqual([{ slug: "beans", name: "Beans", kind: "credit", transferable: false, home: "village" }]));
  });

  it("starts on the dial, and asks for a symbol and a maximum", async () => {
    dial = "both";
    await draw({ hypha: "preview" });
    expect(screen.getByRole("radio", { name: "Here and on Hypha" })).toBeChecked();
    expect(create()).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Symbol on Hypha"), "be4an");
    await userEvent.type(screen.getByLabelText("Most that may ever exist there"), "0");
    expect(create()).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("Most that may ever exist there"));
    await userEvent.type(screen.getByLabelText("Most that may ever exist there"), "5000");
    await userEvent.click(create());
    await waitFor(() => expect(created).toEqual([{ slug: "beans", name: "Beans", kind: "credit", transferable: false, home: "both", symbol: "BEAN", maxSupply: 5000 }]));
  });

  it("makes a Hypha-only token when that is chosen", async () => {
    await draw({ hypha: "members" });
    await userEvent.click(screen.getByRole("radio", { name: "Hypha only: given here, used there" }));
    await userEvent.type(screen.getByLabelText("Symbol on Hypha"), "BEAN");
    await userEvent.type(screen.getByLabelText("Most that may ever exist there"), "10");
    await userEvent.click(create());
    await waitFor(() => expect(created[0]).toMatchObject({ home: "hypha", symbol: "BEAN", maxSupply: 10 }));
  });

  it("makes a village-only token when that is chosen over the dial", async () => {
    dial = "hypha";
    await draw({ hypha: "members" });
    await userEvent.click(screen.getByRole("radio", { name: "Village only" }));
    await userEvent.click(create());
    await waitFor(() => expect(created).toEqual([{ slug: "beans", name: "Beans", kind: "credit", transferable: false, home: "village" }]));
  });

  it("offers a recognition token the village only", async () => {
    dial = "both";
    await draw({ hypha: "members" });
    await userEvent.selectOptions(screen.getAllByRole("combobox").find((s) => (s as HTMLSelectElement).value === "credit")!, "recognition");
    expect(screen.getByRole("radio", { name: "Here and on Hypha" })).toBeDisabled();
    await userEvent.click(create());
    await waitFor(() => expect(created[0]).toMatchObject({ kind: "recognition", home: "village" }));
  });

  it.each([[{ hypha: "off" } as Record<string, ModuleLifecycle>], [null]])("asks nothing and says village only when the module is off or not known: %o", async (lifecycles) => {
    await draw(lifecycles);
    expect(screen.queryByText("Where should it live?")).toBeNull();
    await userEvent.click(create());
    await waitFor(() => expect(created[0]).toMatchObject({ home: "village" }));
  });
});
