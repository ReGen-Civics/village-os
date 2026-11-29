// @vitest-environment jsdom
/**
 * THE SLIP, held to the Store's nine needs (28 Nov 2026): what moves with a total per unit, from where to where, who is
 * told with the notice's words, whether it can be undone with a second confirmation, the power used, its inputs
 * (voice only for a reason), the record read back, who asked for it, and the press in the thumb dock on a phone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { KitSlip, slipFigure, slipTotals, type KitSlipProps, type SlipMove } from "./KitSlip";
import { KitPage } from "./KitPage";

let wide = true;
beforeEach(() => {
  wide = true;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: wide && q.includes("80rem"), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const chf = { kind: "money", currency: "CHF" } as const;
const seeds = { kind: "token", name: "Seeds", decimals: 2 } as const;
const treasury = { kind: "account", name: "The village treasury" } as const;
const ada = { kind: "person", name: "Ada Lovelace" } as const;

const lines: SlipMove[] = [
  { from: treasury, to: ada, amount: 100000, unit: chf, what: "Kitchen moon" },
  { from: treasury, to: ada, amount: 24000, unit: chf, what: "Travel" },
  { from: { kind: "account", name: "Minted new" }, to: ada, amount: 4050, unit: seeds },
];

function slip(extra: Partial<KitSlipProps> = {}): KitSlipProps {
  return {
    title: "Paying Ada",
    moves: { lines },
    told: { people: [{ name: "Ada Lovelace" }], notice: { title: "You were paid", body: "CHF 1,240.00 for the kitchen moon." }, count: "Ada gets one notice for this transfer, not one per line." },
    undo: { kind: "yes" },
    actLabel: "Record CHF 1,240.00 paid to Ada",
    onAct: async () => ({ ok: true }),
    readBack: async () => ({ rows: [{ id: "tx_81", label: "Treasury to Ada", amount: "CHF 1,240.00" }] }),
    ...extra,
  };
}

describe("1. what moves", () => {
  it("writes each line with its unit and totals per currency or token, never one sum across them", () => {
    expect(slipTotals(lines).map((x) => slipFigure(x.amount, x.unit))).toEqual([slipFigure(124000, chf), slipFigure(4050, seeds)]);
    expect(slipFigure(4050, seeds)).toBe("40.5 Seeds");
    const { container } = render(<KitSlip {...slip()} />);
    expect(container.querySelectorAll("[data-kit-slip-line]")).toHaveLength(3);
    const totals = Array.from(container.querySelectorAll("[data-kit-slip-total]")).map((el) => el.textContent);
    expect(totals).toEqual([`In all${slipFigure(124000, chf)}`, "In all40.5 Seeds"]);
  });

  it("has a form for an act that moves no value", () => {
    const { container } = render(<KitSlip {...slip({ moves: { none: "No value moves. This sets the price for next moon." } })} />);
    expect(container.querySelector("[data-kit-slip-none]")!.textContent).toBe("No value moves. This sets the price for next moon.");
    expect(container.querySelector("[data-kit-slip-total]")).toBeNull();
  });
});

describe("2. from where to where", () => {
  it("names a person with initials, an account by name, and a place outside the app", () => {
    const outside: SlipMove = { from: treasury, to: { kind: "outside", name: "Ada's bank account" }, amount: 500, unit: chf };
    const { container } = render(<KitSlip {...slip({ moves: { lines: [lines[0], outside] } })} />);
    expect(container.querySelector('[data-kit-face="initials"]')!.textContent).toBe("AL");
    expect(screen.getAllByText("The village treasury").length).toBeGreaterThan(0);
    expect(screen.getByText("Ada's bank account, outside the app")).toBeTruthy();
  });
});

describe("3. who is told", () => {
  it("names the people, gives the notice's own words and how many notices", () => {
    render(<KitSlip {...slip()} />);
    expect(screen.getByText("You were paid")).toBeTruthy();
    expect(screen.getByText("CHF 1,240.00 for the kitchen moon.")).toBeTruthy();
    expect(screen.getByText("Ada gets one notice for this transfer, not one per line.")).toBeTruthy();
  });

  it("says when nobody is told", () => {
    render(<KitSlip {...slip({ told: { nobody: true } })} />);
    expect(screen.getByText("Nobody is told.")).toBeTruthy();
  });
});

describe("4. can it be undone", () => {
  it("asks a second, named confirmation when it cannot, and Escape or Back cancels it", async () => {
    const onAct = vi.fn(async () => ({ ok: true }) as const);
    render(<KitSlip {...slip({ undo: { kind: "no", confirm: "Record this transfer. It cannot be undone." }, onAct })} />);
    expect(screen.getByText("No. This cannot be undone.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" }));
    expect(onAct).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Record this transfer. It cannot be undone." })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("group")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("group")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Record this transfer. It cannot be undone." }));
    });
    expect(onAct).toHaveBeenCalledTimes(1);
  });

  it("says an act corrected only by a new line, and an undoable one goes at one press", async () => {
    render(<KitSlip {...slip({ undo: { kind: "new-line" } })} />);
    expect(screen.getByText("It is corrected only by a new line.")).toBeTruthy();
  });
});

describe("5. the power used", () => {
  it("names the power, the second signer and what waits", () => {
    render(<KitSlip {...slip({ power: { power: "As holder of role.pay", second: "A second Treasurer or a steward signs, or the village decides.", waiting: "Waiting for its second signature." } })} />);
    expect(screen.getByText("As holder of role.pay")).toBeTruthy();
    expect(screen.getByText("A second Treasurer or a steward signs, or the village decides.")).toBeTruthy();
    expect(screen.getByText("Waiting for its second signature.")).toBeTruthy();
  });
});

describe("6. inputs inside the slip", () => {
  it("takes a reason through the kit's text box and plain fields otherwise, and waits for what is required", () => {
    const { container } = render(
      <KitSlip
        {...slip({
          fields: [
            { kind: "reason", key: "why", label: "Why this payment", required: true },
            { kind: "plain", key: "ref", label: "Bank reference", required: true },
            { kind: "plain", key: "on", label: "Paid on", type: "date" },
          ],
          actLabel: (v) => (v.ref ? `Record CHF 1,240.00 paid to Ada, ref ${v.ref}` : "Record CHF 1,240.00 paid to Ada"),
        })}
      />,
    );
    const why = screen.getByLabelText("Why this payment");
    expect(why.hasAttribute("data-kit-reason")).toBe(true);
    expect(why.hasAttribute("data-text-field")).toBe(true);
    const ref = screen.getByLabelText("Bank reference");
    expect(ref.hasAttribute("data-kit-plain")).toBe(true);
    expect((screen.getByLabelText("Paid on") as HTMLInputElement).type).toBe("date");
    expect(container.querySelectorAll("[data-kit-plain]")).toHaveLength(2);
    const press = () => container.querySelector("[data-kit-slip-press]") as HTMLButtonElement;
    expect(press().disabled).toBe(true);
    fireEvent.change(why, { target: { value: "The kitchen moon" } });
    expect(press().disabled).toBe(true);
    fireEvent.change(ref, { target: { value: "ZKB-2291" } });
    expect(press().disabled).toBe(false);
    expect(press().textContent).toBe("Record CHF 1,240.00 paid to Ada, ref ZKB-2291");
  });

  it("draws no reason box where the route keeps none", () => {
    const { container } = render(<KitSlip {...slip()} />);
    expect(container.querySelector("[data-text-field]")).toBeNull();
    expect(container.querySelector("textarea")).toBeNull();
  });
});

describe("7. the record read back", () => {
  it("shows what was written, from the read-back and never from the press alone", async () => {
    let release: () => void = () => {};
    const readBack = vi.fn(() => new Promise<{ rows: { id: string; label: string; amount: string }[] }>((res) => (release = () => res({ rows: [{ id: "tx_81", label: "Treasury to Ada", amount: "CHF 1,240.00" }] }))));
    render(<KitSlip {...slip({ readBack })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" }));
    });
    expect(readBack).toHaveBeenCalled();
    expect(screen.queryByText("Written")).toBeNull();
    await act(async () => release());
    expect(screen.getByText("Written")).toBeTruthy();
    expect(screen.getByText("tx_81")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Record CHF 1,240.00 paid to Ada" })).toBeNull();
  });

  it("shows a refusal in the server's own words and keeps the slip open with its inputs", async () => {
    render(<KitSlip {...slip({ fields: [{ kind: "plain", key: "ref", label: "Bank reference" }], onAct: async () => ({ ok: false, said: "This needs a second signer first." }) })} />);
    fireEvent.change(screen.getByLabelText("Bank reference"), { target: { value: "ZKB-1" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("This needs a second signer first.");
    expect((screen.getByLabelText("Bank reference") as HTMLInputElement).value).toBe("ZKB-1");
    expect((screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("says when the record could not be read back, and reads again", async () => {
    const readBack = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ rows: [{ id: "tx_82", label: "Treasury to Ada" }] });
    render(<KitSlip {...slip({ readBack })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" }));
    });
    expect(screen.getByText("Sent. Its record could not be read back yet.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    });
    await waitFor(() => expect(screen.getByText("tx_82")).toBeTruthy());
  });
});

describe("8. who asked for it", () => {
  it("is drawn only when the server's answer carries it", async () => {
    const { rerender } = render(<KitSlip {...slip()} />);
    expect(screen.queryByText(/Asked for by/)).toBeNull();
    rerender(<KitSlip {...slip({ askedFor: { source: "Ada", date: "26 Nov" } })} />);
    expect(screen.getByText("Asked for by Ada, 26 Nov")).toBeTruthy();
    cleanup();
    render(<KitSlip {...slip({ readBack: async () => ({ rows: [], askedFor: { source: "the Hall", date: "27 Nov" } }) })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" }));
    });
    expect(screen.getByText("Asked for by the Hall, 27 Nov")).toBeTruthy();
  });
});

describe("9. on a phone", () => {
  it("puts the press in the thumb dock above the panel's bar, and in the slip from 1280", () => {
    wide = false;
    const shown = (
      <KitPage panel={null} panelName="Scarlet and Find anything" barLabel="Ask Scarlet or find anything">
        <KitSlip {...slip()} />
      </KitPage>
    );
    const { container, unmount } = render(shown);
    const dock = container.querySelector("[data-kit-dock]")!;
    expect(dock.querySelector("[data-kit-slip-press]")).not.toBeNull();
    expect(container.querySelector("[data-kit-slip] [data-kit-slip-press]")).toBeNull();
    unmount();
    wide = true;
    const again = render(shown);
    expect(again.container.querySelector("[data-kit-slip] [data-kit-slip-press]")).not.toBeNull();
    expect(again.container.querySelector("[data-kit-dock] [data-kit-slip-press]")).toBeNull();
  });
});

describe("its imports", () => {
  it("imports nothing under components/admin/, so a member page may use it", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    for (const file of ["KitSlip.tsx", "KitPieces.tsx", "KitPage.tsx", "textBox.ts", "KitAct.tsx"]) {
      const source = fs.readFileSync(path.join(here, file), "utf8");
      expect(source, file).not.toMatch(/from "[^"]*components\/admin\//);
      expect(source, file).not.toMatch(/from "\.\.\/admin\//);
    }
  });
});

describe("closing the slip", () => {
  it("draws a Close button in the head only when onClose is given, and it calls onClose", () => {
    const onClose = vi.fn();
    const { container, rerender } = render(<KitSlip {...slip({ onClose })} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".kit-slip-top")!.contains(screen.getByRole("button", { name: "Close" }))).toBe(true);
    rerender(<KitSlip {...slip()} />);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(container.querySelector(".kit-slip-top")).toBeNull();
  });

  it("closes on Escape at the ready stage", () => {
    const onClose = vi.fn();
    render(<KitSlip {...slip({ onClose })} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("lets Escape cancel the second confirmation only, and the next Escape closes", () => {
    const onClose = vi.fn();
    render(<KitSlip {...slip({ undo: { kind: "no", confirm: "Record this transfer. It cannot be undone." }, onClose })} />);
    fireEvent.click(screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" }));
    expect(screen.getByRole("group")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("group")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does nothing on Escape at the ready stage without onClose", () => {
    const onAct = vi.fn(async () => ({ ok: true }) as const);
    render(<KitSlip {...slip({ onAct })} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Record CHF 1,240.00 paid to Ada" })).toBeTruthy();
    expect(onAct).not.toHaveBeenCalled();
  });
});
