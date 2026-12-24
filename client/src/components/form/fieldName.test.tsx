// @vitest-environment jsdom
/** A voice button is named after its field's label, and the label's words are all it takes (fieldName.ts). */
import { useRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { forField, useFieldName } from "./fieldName";

function Box({ label, words }: { label?: string; words: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const name = useFieldName(box);
  return (
    <>
      <textarea ref={box} id="box" defaultValue={words} aria-label={label} />
      <button type="button">{forField("Speak instead of typing", name)}</button>
    </>
  );
}

const button = () => screen.getByRole("button").textContent;

afterEach(() => cleanup());

it("a label that wraps its box gives its own words, never the ones in the box or on its buttons", async () => {
  render(
    // eslint-disable-next-line jsx-a11y/label-has-associated-control -- the shape under test: a label round its box
    <label>
      <span>Our wording for this proposal</span>
      <Box words="A tools allowance each moon" />
    </label>,
  );
  expect(button()).toBe("Speak instead of typing: Our wording for this proposal");
  // The label on the page is only read.
  expect(screen.getByRole("textbox")).toHaveValue("A tools allowance each moon");
});

it("a label beside its box, and a box named by itself, are read as before", () => {
  render(
    <>
      <label htmlFor="box">Why you, and why now</label>
      <Box words="Because the river" />
    </>,
  );
  expect(button()).toBe("Speak instead of typing: Why you, and why now");
  cleanup();
  render(<Box label="Your answer" words="Because the river" />);
  expect(button()).toBe("Speak instead of typing: Your answer");
});
