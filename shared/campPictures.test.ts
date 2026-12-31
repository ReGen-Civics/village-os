import { describe, expect, it } from "vitest";
import { campPictures, PICTURES } from "./campPictures";

const DAYS = ["2027-01-25", "2027-01-26"];

describe("the camp's pictures", () => {
  it("reads one from each line: its day, its address and what it shows, in both languages", () => {
    expect(campPictures("2027-01-25 | https://example.test/a.webp | Walk the land | Caminar la tierra\n | /uploads/tent.jpg | The tent\n\n2027-01-26|https://example.test/b.webp", DAYS)).toEqual([
      { day: "2027-01-25", url: "https://example.test/a.webp", alt: "Walk the land", altEs: "Caminar la tierra" },
      { day: "", url: "/uploads/tent.jpg", alt: "The tent", altEs: "" },
      { day: "2027-01-26", url: "https://example.test/b.webp", alt: "", altEs: "" },
    ]);
  });

  it("draws nothing for a line it can't read, another day, or an address a page may not load", () => {
    for (const odd of ["", "Just words", "2027-02-01 | https://example.test/a.webp", "Monday | https://example.test/a.webp", "| http://example.test/a.webp", "| javascript:alert(1)", "| data:image/png;base64,AA", "| //example.test/a.webp", "| /\\example.test/a.webp", "| https://", "| https://example.test/a b.webp"]) expect(campPictures(odd, DAYS), odd).toEqual([]);
    expect(campPictures(Array.from({ length: PICTURES + 5 }, () => "| /uploads/a.jpg").join("\n"), DAYS)).toHaveLength(PICTURES);
  });
});
