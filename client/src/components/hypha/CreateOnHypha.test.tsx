// @vitest-environment jsdom
/** The create form: on Hypha too by default while the module is on, and never without being asked. */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ModuleLifecycle } from "@shared/modules";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import TokensTab from "@/components/admin/TokensTab";
import { resetUnsavedForTests } from "@/lib/unsavedChanges";

let created: any[];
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
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST" && String(url).endsWith("/admin/tokens")) {
        created.push(JSON.parse(String(init.body)));
        return { ok: true, json: async () => ({ success: true, token: { name: "Beans" } }) };
      }
      if (String(url).includes("/admin/tokens")) return { ok: true, json: async () => ({ tokens: [], mintCapPerCycle: 0 }) };
      if (String(url).includes("/admin/mint-requests")) return { ok: true, json: async () => ({ requests: [], cosignOver: 0 }) };
      return { ok: true, json: async () => [] };
    }));
  });
  afterEach(() => { cleanup(); resetUnsavedForTests(); vi.unstubAllGlobals(); });

  it("is the default with the module on, and asks for a symbol and a maximum", async () => {
    await draw({ hypha: "preview" });
    expect(screen.getByRole("radio", { name: "Create on Hypha too" })).toBeChecked();
    expect(create()).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Symbol on Hypha"), "be4an");
    await userEvent.type(screen.getByLabelText("Most that may ever exist there"), "0");
    expect(create()).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("Most that may ever exist there"));
    await userEvent.type(screen.getByLabelText("Most that may ever exist there"), "5000");
    await userEvent.click(create());
    await waitFor(() => expect(created).toEqual([{ slug: "beans", name: "Beans", kind: "credit", transferable: false, villageOnly: false, symbol: "BEAN", maxSupply: 5000 }]));
  });

  it("makes a village-only token when that is chosen", async () => {
    await draw({ hypha: "members" });
    await userEvent.click(screen.getByRole("radio", { name: "Village only" }));
    await userEvent.click(create());
    await waitFor(() => expect(created).toEqual([{ slug: "beans", name: "Beans", kind: "credit", transferable: false, villageOnly: true }]));
  });

  it("offers a recognition token the village only", async () => {
    await draw({ hypha: "members" });
    await userEvent.selectOptions(screen.getAllByRole("combobox").find((s) => (s as HTMLSelectElement).value === "credit")!, "recognition");
    expect(screen.getByRole("radio", { name: "Create on Hypha too" })).toBeDisabled();
    await userEvent.click(create());
    await waitFor(() => expect(created[0]).toMatchObject({ kind: "recognition", villageOnly: true }));
  });

  it.each([[{ hypha: "off" } as Record<string, ModuleLifecycle>], [null]])("asks nothing and says village only when the module is off or not known: %o", async (lifecycles) => {
    await draw(lifecycles);
    expect(screen.queryByText("Where should it live?")).toBeNull();
    await userEvent.click(create());
    await waitFor(() => expect(created[0]).toMatchObject({ villageOnly: true }));
  });
});
