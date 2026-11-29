// @vitest-environment jsdom
/** What the Gate's panel draws for each view, and where an old address beside Admin lands in it. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("./ApplicationPath", () => ({ default: ({ appRef }: { appRef: string | undefined }) => <div data-testid="path">path {appRef}</div> }));
vi.mock("./ComingIn", () => ({ default: () => <div data-testid="coming-in">coming in</div> }));
vi.mock("./frame", () => ({ GateFrame: ({ children }: { children: React.ReactNode }) => <div data-testid="frame">{children}</div> }));
vi.mock("@/components/admin/gardenOutside/OutsidePageView", () => ({ OutsidePageView: ({ params }: { params?: Record<string, string> }) => <div data-testid="outside">outside {params?.page}</div> }));

import { hasView } from "@/components/admin/gardenMount/placeKit";
import { landingOf, outsideOf } from "@/components/admin/gardenOutside/outsideAddress";
import { applicationIdOf, View } from "./panel";

const draw = (view: string, params: Record<string, string> = {}) =>
  render(<View view={view} params={params} token="t" onOpenTab={() => {}} onOpenView={() => {}} />);

afterEach(() => cleanup());

describe("the Gate's views", () => {
  it("draws Coming in, and one application's path from its own id in the address", () => {
    expect(draw("coming-in").container.querySelector("[data-testid=coming-in]")).toBeTruthy();
    cleanup();
    expect(draw("application", { id: "op-0f59" }).container.querySelector("[data-testid=path]")?.textContent).toBe("path op-0f59");
    cleanup();
    expect(draw("nothing").container.innerHTML).toBe("");
  });

  it("lands an application's old address on the path, with the proposal's own id", () => {
    const { container } = draw("page", { page: "/open-proposals/op-0f59" });
    expect(container.querySelector("[data-testid=path]")?.textContent).toBe("path op-0f59");
    expect(container.querySelector("[data-testid=outside]")).toBeNull();
  });

  it("leaves every other page beside Admin to the shell's own view: the references page, the powers page", () => {
    for (const page of ["/open-proposals/op-0f59/references", "/powers", "/role-applications/9", "/roles"]) {
      const { container } = draw("page", { page });
      expect(container.querySelector("[data-testid=outside]")?.textContent, page).toBe(`outside ${page}`);
      expect(container.querySelector("[data-testid=path]"), page).toBeNull();
      cleanup();
    }
  });

  it("reads the proposal's id only from an application's own address", () => {
    expect(applicationIdOf("/open-proposals/op-0f59")).toBe("op-0f59");
    expect(applicationIdOf("/open-proposals/op-0f59/")).toBe("op-0f59");
    expect(applicationIdOf("/open-proposals/op-0f59?x=1")).toBe("op-0f59");
    for (const no of [undefined, "", "/open-proposals", "/open-proposals/", "/open-proposals/op-0f59/references", "/powers", "/open-proposals/%E0%A4%A"]) expect(applicationIdOf(no), String(no)).toBeNull();
  });
});

describe("an old address beside Admin lands in the Gate (the shell's own function, with the Gate's real views)", () => {
  const lands = (path: string) => landingOf(outsideOf(`?tab=outside&page=${encodeURIComponent(path)}`), "", hasView);

  it("sends an application, its references and a role application to the Gate's page view, address and all", () => {
    for (const path of ["/open-proposals/op-0f59", "/open-proposals/op-0f59/references", "/role-applications/9"]) {
      expect(lands(path), path).toBe(`/admin?place=gate&view=page&page=${encodeURIComponent(path)}`);
    }
  });
});
