// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import FeedbackCut from "./FeedbackCut";

afterEach(cleanup);

describe("the Feedback tab says when its list is cut", () => {
  it("says how many it shows of how many the queue holds", () => {
    render(<FeedbackCut shown={300} total={1204} />);
    expect(screen.getByTestId("feedback-cut").textContent).toBe("Showing the newest 300 of 1204 items. The older ones are not listed here.");
  });

  it("says nothing when the list is the whole queue, or when the server sent no count", () => {
    for (const total of [300, 12, undefined, null, "many", Number.NaN]) {
      const { container, unmount } = render(<FeedbackCut shown={300} total={total} />);
      expect(container.textContent).toBe("");
      unmount();
    }
  });
});
