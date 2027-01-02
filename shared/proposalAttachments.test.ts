import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_WORDS,
  PROPOSAL_LINKS_MAX,
  filesOf,
  linksOf,
  parseProposalLinks,
  safeFileName,
  safeHttpsUrl,
  PROPOSAL_FILE_KINDS,
  withoutTrailingEncodedSpace,
} from "./proposalAttachments";
import { PROPOSAL_FILE_TYPES, proposalFileKind } from "./proposalFileKinds";

const bytes = (...b: number[]) => Uint8Array.from(b);
const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n");
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13);
const JPG = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16);
const zipWith = (part: string) => Uint8Array.from([0x50, 0x4b, 0x03, 0x04, ...Array.from(new TextEncoder().encode(`....${part}....`))]);

describe("a proposal's links (Rye, 10 Nov 2026)", () => {
  it("keeps https links with a label, as the URL parser writes them", () => {
    const r = parseProposalLinks([{ label: " My  portfolio ", url: "https://work.example.org/me" }]);
    expect(r).toEqual({ ok: true, links: [{ label: "My portfolio", url: "https://work.example.org/me" }] });
  });

  it("drops blank rows and keeps none when none was sent", () => {
    expect(parseProposalLinks([{ label: "", url: "" }, { label: " ", url: " " }])).toEqual({ ok: true, links: [] });
    expect(parseProposalLinks(undefined)).toEqual({ ok: true, links: [] });
  });

  it("refuses anything that is not a plain https address", () => {
    for (const url of [
      "http://work.example.org",
      "javascript:alert(1)",
      "data:text/html,hi",
      "https://bank.example.org@evil.example.org/",
      "https://user:pass@work.example.org/",
      "https://localhost/",
      "https://work.example.org/a b",
      "work.example.org",
    ]) {
      expect(safeHttpsUrl(url), url).toBeNull();
      expect(parseProposalLinks([{ label: "x", url }])).toEqual({ ok: false, error: ATTACHMENT_WORDS.linkNotHttps });
    }
  });

  it("asks for a label, refuses a sixth link and the same link twice", () => {
    expect(parseProposalLinks([{ label: "", url: "https://a.example.org" }])).toEqual({ ok: false, error: ATTACHMENT_WORDS.linkNeedsLabel });
    const six = Array.from({ length: PROPOSAL_LINKS_MAX + 1 }, (_, i) => ({ label: `L${i}`, url: `https://a.example.org/${i}` }));
    expect(parseProposalLinks(six)).toEqual({ ok: false, error: ATTACHMENT_WORDS.tooManyLinks });
    expect(parseProposalLinks(six.slice(0, PROPOSAL_LINKS_MAX))).toMatchObject({ ok: true });
    expect(parseProposalLinks([{ label: "a", url: "https://a.example.org/" }, { label: "b", url: "https://A.example.org/" }])).toEqual({ ok: false, error: ATTACHMENT_WORDS.sameLinkTwice });
  });

  it("reads stored links back safely, dropping any that would not pass today", () => {
    expect(linksOf([{ label: "ok", url: "https://a.example.org/" }, { label: "bad", url: "javascript:x" }, "junk"])).toEqual([{ label: "ok", url: "https://a.example.org/" }]);
    expect(linksOf("nope")).toEqual([]);
  });
});

describe("an encoded line break pasted on a link's end (the lead, 11 Dec 2026: Google answered 400)", () => {
  const LIVE = "https://drive.google.com/drive/folders/16IhM5hCbqyFYclpz8-Y38fOQJnaGtMIN%0A";
  const CLEAN = "https://drive.google.com/drive/folders/16IhM5hCbqyFYclpz8-Y38fOQJnaGtMIN";

  it("the exact link from the live page saves clean, and a stored one reads back clean with no data change", () => {
    expect(parseProposalLinks([{ label: "Portfolio", url: LIVE }])).toEqual({ ok: true, links: [{ label: "Portfolio", url: CLEAN }] });
    expect(linksOf([{ label: "Portfolio", url: LIVE }])).toEqual([{ label: "Portfolio", url: CLEAN }]);
  });

  it("any run of encoded whitespace or control characters at the end comes off, in any case", () => {
    for (const tail of ["%0a", "%0D%0A", "%09", "%20", "%0A%20%0d", "%7F", "%00"]) expect(linksOf([{ label: "x", url: `${CLEAN}${tail}` }])[0]?.url, tail).toBe(CLEAN);
    expect(withoutTrailingEncodedSpace(`${CLEAN}%0A `)).toBe(CLEAN);
  });

  it("CONTROL: encoded characters anywhere else stay exactly as they were", () => {
    const mid = "https://example.org/my%20folder/file%0Aname.pdf?q=a%20b";
    expect(linksOf([{ label: "x", url: mid }])).toEqual([{ label: "x", url: mid }]);
    // %2F (an encoded slash) at the end is a real character, not whitespace.
    expect(linksOf([{ label: "x", url: "https://example.org/a%2F" }])[0].url).toBe("https://example.org/a%2F");
  });
});

describe("a proposal's files are what their bytes say", () => {
  const words = (v: string) => new TextEncoder().encode(v);
  const TAKEN: Array<[string, Uint8Array, string]> = [
    ["cv.pdf", PDF, "pdf"],
    ["work.png", PNG, "png"],
    ["me.jpeg", JPG, "jpg"],
    ["plan.docx", zipWith("word/document.xml"), "docx"],
    ["budget.xlsx", zipWith("xl/workbook.xml"), "xlsx"],
    ["deck.pptx", zipWith("ppt/presentation.xml"), "pptx"],
    ["plan.odt", zipWith("application/vnd.oasis.opendocument.text"), "odt"],
    ["plan.pages", zipWith("Index/Document.iwa"), "pages"],
    ["old.doc", bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0), "doc"],
    ["plan.rtf", words("{\\rtf1 hello}"), "rtf"],
    ["notes.txt", words("My plan for the garden, año 2027"), "txt"],
    ["notes.markdown", words("# Plan"), "md"],
    ["budget.csv", words("item,cost\nseeds,40"), "csv"],
    ["work.webp", words("RIFF....WEBPVP8 "), "webp"],
    ["IMG_1.HEIC", bytes(0, 0, 0, 24, ...Array.from(words("ftypheic"))), "heic"],
    ["song.mp3", bytes(0xff, 0xfb, 0x90, 0), "mp3"],
    ["voice.m4a", bytes(0, 0, 0, 24, ...Array.from(words("ftypM4A "))), "m4a"],
    ["walk.mov", bytes(0, 0, 0, 24, ...Array.from(words("ftypqt  "))), "mov"],
    ["portfolio.zip", zipWith("a.jpg"), "zip"],
  ];
  it.each(TAKEN)("takes %s", (name, file, kind) => {
    expect(proposalFileKind(name, file)).toBe(kind);
  });

  it("every kind it takes has a type to be served as, none of which a browser runs", () => {
    for (const k of PROPOSAL_FILE_KINDS) expect(PROPOSAL_FILE_TYPES[k], k).toMatch(/^(application|image|audio|video|text)\//);
    expect(Object.values(PROPOSAL_FILE_TYPES).join(" ")).not.toMatch(/html|svg|xhtml|javascript/);
  });

  it("refuses a page, a script, a program and an empty file, under their own name or a borrowed one", () => {
    const script = words("<script>alert(1)</script>");
    for (const name of ["page.html", "drawing.svg", "run.js", "cv.pdf", "cv.docx"]) expect(proposalFileKind(name, script), name).toBeNull();
    const program = bytes(0x4d, 0x5a, 0x90, 0x00);
    for (const name of ["setup.exe", "notes.txt", "cv.pdf"]) expect(proposalFileKind(name, program), name).toBeNull();
    expect(proposalFileKind("notes.txt", words("#!/bin/sh"))).toBeNull();
    expect(proposalFileKind("notes.txt", bytes())).toBeNull();
    expect(proposalFileKind("plan.docx", zipWith("xl/workbook.xml"))).toBeNull();
  });

  it("refuses a name whose extension disagrees with the bytes", () => {
    expect(proposalFileKind("cv.pdf", PDF)).toBe("pdf");
    expect(proposalFileKind("photo.JPEG", JPG)).toBe("jpg");
    expect(proposalFileKind("cv.pdf", PNG)).toBeNull();
    expect(proposalFileKind("page.html", PDF)).toBeNull();
    expect(proposalFileKind("cv", PDF)).toBeNull();
  });

  it("shows a name with no path and no markup characters", () => {
    expect(safeFileName("D:\\cv\\drafts\\My <CV>.pdf", "pdf")).toBe("My CV.pdf");
    expect(safeFileName("../../etc/passwd.png", "png")).toBe("passwd.png");
    expect(safeFileName("", "jpg")).toBe("file.jpg");
  });

  it("reads stored files back safely", () => {
    const good = { id: "pf-0123456789abcdef", kind: "pdf", name: "cv.pdf", size: 10, sha256: "a".repeat(64) };
    expect(filesOf([good, { ...good, id: "../x" }, { ...good, kind: "exe" }, { ...good, size: -1 }])).toEqual([good]);
  });
});
