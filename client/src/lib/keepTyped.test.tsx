// @vitest-environment jsdom
/**
 * What was typed while a save was on its way stays (lib/keepTyped.ts), and a
 * panel's boxes take the stored document in the render that first shows them.
 *
 * Server rendering runs no effects, so it shows exactly what the first paint
 * would: with an effect this paints "default" and an edit made in that frame
 * was lost; with useSeededDraft it paints the stored value.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { dropSent, keepTyped, useSeededDraft } from "./keepTyped";
import { useDraftDoc } from "./unsavedChanges";

describe("keepTyped", () => {
  it("takes what the server stored when nothing was typed since", () => {
    expect(keepTyped(" Hearth ", "Hearth")(" Hearth ")).toBe("Hearth");
    const stored = { name: "Hearth" };
    expect(keepTyped<object>({ name: " Hearth " }, stored)({ name: " Hearth " })).toBe(stored);
  });

  it("keeps the field that was typed in, and takes the stored value of the others", () => {
    const sent = { name: " Hearth ", notes: { a: " one ", b: "two" }, gone: "x" };
    const stored = { name: "Hearth", notes: { a: "one", b: "two" }, at: 1 };
    const now = { ...sent, notes: { a: " one ", b: "two and more" } };
    expect(keepTyped<object>(sent, stored)(now)).toEqual({ name: "Hearth", notes: { a: "one", b: "two and more" }, at: 1 });
  });

  it("leaves out a key that was taken out during the save, and keeps one that was added", () => {
    expect(keepTyped<object>({ a: 1, b: 2 }, { a: 1, b: 2 })({ b: 2, c: 3 })).toEqual({ b: 2, c: 3 });
  });

  it("keeps a changed list whole, so a server that sorts cannot mix it up", () => {
    expect(keepTyped(["a", "b"], ["b", "a"])(["a", "c"])).toEqual(["a", "c"]);
  });
});

describe("dropSent", () => {
  it("drops only what was sent, landed and was not touched since", () => {
    const sent = { landed: "1", refused: "1", typed: "1" };
    const now = { landed: "1", refused: "1", typed: "12", begun: "1" };
    expect(dropSent(sent, (k) => k === "refused")(now)).toEqual({ refused: "1", typed: "12", begun: "1" });
  });
});

describe("useDraftDoc.accept", () => {
  it("moves the baseline to what was sent and keeps, and counts, what was typed since", () => {
    const loaded: Record<string, unknown> = { name: "Hearth", aim: "" };
    const { result } = renderHook(() => useDraftDoc(loaded));
    act(() => result.current.patch({ name: "Hearth Circle" }));
    const { accept } = result.current;
    act(() => result.current.patch({ aim: "Warmth" }));
    act(() => accept());
    expect(result.current.draft).toEqual({ name: "Hearth Circle", aim: "Warmth" });
    expect(result.current.changed).toEqual(["aim"]);
    act(() => result.current.discard());
    expect(result.current.draft).toEqual({ name: "Hearth Circle", aim: "" });
  });
});

function Probe({ config }: { config: { queue: string } | null }) {
  const { draft, setDraft } = useSeededDraft(config, () => config?.queue ?? "default");
  return <input aria-label="queue" value={draft} onChange={(e) => setDraft(e.target.value)} />;
}

describe("useSeededDraft", () => {
  it("fills the box in the first paint, with no frame showing the default", () => {
    expect(renderToString(<Probe config={{ queue: "15" }} />)).toContain('value="15"');
  });

  it("keeps an edit until the stored document itself changes, then takes the new one", () => {
    const stored = { queue: "15" };
    const { rerender } = render(<Probe config={stored} />);
    const box = screen.getByLabelText("queue") as HTMLInputElement;
    fireEvent.change(box, { target: { value: "500" } });
    rerender(<Probe config={stored} />);
    expect(box.value).toBe("500");
    rerender(<Probe config={{ queue: "20" }} />);
    expect(box.value).toBe("20");
  });

  it("keeps what was typed when the new document is the answer to its save, and not after a refused one", async () => {
    const { result, rerender } = renderHook(({ doc }) => useSeededDraft(doc, () => doc.queue), { initialProps: { doc: { queue: "15" } } });
    const save = async (ok: boolean, sent: string, typed: string, stored: string) => {
      act(() => result.current.setDraft(sent));
      let answer!: (r: { ok: boolean }) => void;
      let sending!: Promise<unknown>;
      act(() => { sending = result.current.send(() => new Promise<{ ok: boolean }>((r) => { answer = r; })); });
      act(() => result.current.setDraft(typed));
      await act(async () => { answer({ ok }); await sending; });
      rerender({ doc: { queue: stored } });
      return result.current.draft;
    };
    expect(await save(true, "20", "205", "20")).toBe("205");
    expect(await save(false, "30", "305", "20")).toBe("20");
    expect(await save(true, " 40 ", " 40 ", "40")).toBe("40");
  });
});
