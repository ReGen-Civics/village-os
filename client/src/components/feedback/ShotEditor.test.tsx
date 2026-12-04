// @vitest-environment jsdom
/**
 * A FILE THAT IS NOT A PICTURE: the editor's decoder refuses it, and the editor tells its form (onBroken), which drops
 * it from the report (GuideFeedback.test.tsx). The decoder is the browser's Image; jsdom has none, so it stands in by
 * refusing the way a browser refuses bytes it cannot read.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

vi.mock("./shotKit", async (actual) => ({
  ...(await actual<typeof import("./shotKit")>()),
  loadPicture: vi.fn(async () => {
    throw new Error("decode failed");
  }),
}));

import ShotEditor from "./ShotEditor";

afterEach(cleanup);

describe("ShotEditor with a file that will not open", () => {
  it("says so, tells the form, and gives Send nothing to carry", async () => {
    const onBroken = vi.fn();
    const exportRef = { current: null as null | (() => Promise<File | null>) };
    render(<ShotEditor source={new File(["this is not a picture"], "not-a-picture.png", { type: "image/png" })} exportRef={exportRef} onMarks={() => {}} onRemove={() => {}} onBroken={onBroken} />);
    await waitFor(() => expect(onBroken).toHaveBeenCalledTimes(1));
    expect(screen.getByText("That picture could not be opened. Try another one.")).toBeInTheDocument();
    expect(await exportRef.current?.()).toBeNull();
  });
});
