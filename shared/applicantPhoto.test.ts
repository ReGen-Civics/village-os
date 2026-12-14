import { describe, expect, it } from "vitest";
import { APPLICANT_SOCIALS_MAX, PHOTO_WORDS, applicantPhotoOf, parseSocials, sniffApplicantPhoto, socialName, socialsOf } from "./applicantPhoto";

const bytes = (...b: number[]) => new Uint8Array(b);

describe("an applicant's photo is what its bytes say", () => {
  it("reads WebP, PNG and JPEG from the first bytes, and nothing else", () => {
    expect(sniffApplicantPhoto(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("png");
    expect(sniffApplicantPhoto(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(sniffApplicantPhoto(new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]))).toBe("webp");
    // A RIFF that is a sound, a PDF, an SVG: none is a photo.
    expect(sniffApplicantPhoto(new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WAVE")]))).toBeNull();
    expect(sniffApplicantPhoto(new Uint8Array(Buffer.from("%PDF-1.7")))).toBeNull();
    expect(sniffApplicantPhoto(new Uint8Array(Buffer.from("<svg xmlns")))).toBeNull();
  });

  it("reads a stored photo back only whole: a malformed id, kind or fingerprint is no photo", () => {
    const good = { id: "ph-0123456789abcdef", kind: "webp", size: 10, sha256: "a".repeat(64) };
    expect(applicantPhotoOf(good)).toEqual(good);
    expect(applicantPhotoOf({ ...good, id: "../etc/passwd" })).toBeNull();
    expect(applicantPhotoOf({ ...good, kind: "svg" })).toBeNull();
    expect(applicantPhotoOf({ ...good, sha256: "short" })).toBeNull();
    expect(applicantPhotoOf(null)).toBeNull();
  });
});

describe("social links are checked for shape and never fetched", () => {
  it("keeps https links, drops blanks, and refuses anything else with words saying what to do", () => {
    expect(parseSocials(undefined)).toEqual({ ok: true, socials: [] });
    expect(parseSocials(["", "  https://www.instagram.com/ana  "])).toEqual({ ok: true, socials: ["https://www.instagram.com/ana"] });
    expect(parseSocials(["http://www.instagram.com/ana"])).toEqual({ ok: false, error: PHOTO_WORDS.socialNotHttps });
    expect(parseSocials(["javascript:alert(1)"])).toEqual({ ok: false, error: PHOTO_WORDS.socialNotHttps });
    expect(parseSocials(["https://bank.example@evil.example/"])).toEqual({ ok: false, error: PHOTO_WORDS.socialNotHttps });
    expect(parseSocials(["https://a.example/x", "https://a.example/x"])).toEqual({ ok: false, error: PHOTO_WORDS.sameSocialTwice });
    const many = Array.from({ length: APPLICANT_SOCIALS_MAX + 1 }, (_, i) => `https://s${i}.example/me`);
    expect(parseSocials(many)).toEqual({ ok: false, error: PHOTO_WORDS.tooManySocials });
    expect(parseSocials("https://one.example/")).toEqual({ ok: false, error: PHOTO_WORDS.socialNotHttps });
  });

  it("reads stored links back safely, dropping anything that is not one", () => {
    expect(socialsOf(["https://ok.example/me", "http://no.example", 5, "https://ok.example/me"])).toEqual(["https://ok.example/me"]);
    expect(socialsOf("nope")).toEqual([]);
  });

  it("names each link by its site, and an unknown site by its host", () => {
    expect(socialName("https://www.instagram.com/ana")).toBe("Instagram");
    expect(socialName("https://linkedin.com/in/ana")).toBe("LinkedIn");
    expect(socialName("https://x.com/ana")).toBe("X");
    expect(socialName("https://ana.substack.com/")).toBe("Substack");
    expect(socialName("https://www.ana-weaves.example/")).toBe("ana-weaves.example");
    // A look-alike host is its own host, never the site it imitates.
    expect(socialName("https://instagram.com.evil.example/ana")).toBe("instagram.com.evil.example");
  });
});
