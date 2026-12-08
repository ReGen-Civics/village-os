import { describe, expect, it } from "vitest";
import { badGuidePdf, guidePdfs, isGuidePdfAddress } from "./guidePdfs";

describe("a how-to guide's address", () => {
  it("is empty or one of this village's own uploaded PDFs", () => {
    expect(isGuidePdfAddress("")).toBe(true);
    expect(isGuidePdfAddress(undefined)).toBe(true);
    expect(isGuidePdfAddress("/api/uploads/brand-1733600000000-ab12c.pdf")).toBe(true);
    expect(isGuidePdfAddress("/api/uploads/brand-1733600000000-ab12c.PDF")).toBe(true);
  });

  it("refuses an outside link, another kind of file, a folder climb and anything that is not a string", () => {
    for (const bad of [
      "https://example.org/guide.pdf",
      "//example.org/api/uploads/x.pdf",
      "/api/uploads/brand-1-a.webp",
      "/api/uploads/brand-1-a.pdf?x=1",
      "/api/uploads/../secret.pdf",
      "/api/uploads/sub/dir.pdf",
      "/uploads/x.pdf",
      "javascript:alert(1).pdf",
      "/api/uploads/x.pdf ",
      42,
      {},
    ]) {
      expect(isGuidePdfAddress(bad), String(bad)).toBe(false);
    }
  });

  it("names the first guide field a save may not store", () => {
    expect(badGuidePdf({ hero: "/x.webp" })).toBeNull();
    expect(badGuidePdf({ fixesGuidePdf: "/api/uploads/a-1-b.pdf", editWordsGuidePdf: "" })).toBeNull();
    expect(badGuidePdf({ editWordsGuidePdf: "https://example.org/a.pdf" })).toBe("editWordsGuidePdf");
    expect(badGuidePdf({ fixesGuidePdf: "/api/uploads/a-1-b.png" })).toBe("fixesGuidePdf");
    expect(badGuidePdf(undefined)).toBeNull();
  });

  it("reaches the public config only when it is well formed and set", () => {
    expect(guidePdfs({ fixesGuidePdf: "/api/uploads/a-1-b.pdf", editWordsGuidePdf: "" })).toEqual({ fixesGuidePdf: "/api/uploads/a-1-b.pdf" });
    expect(guidePdfs({ editWordsGuidePdf: "https://example.org/a.pdf" })).toEqual({});
    expect(guidePdfs(undefined)).toEqual({});
  });
});
