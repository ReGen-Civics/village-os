import { renderSampleLetters } from "./letterSamples";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../brandTokens";
import { bodyFromText, renderLetterFrame, villagePalette } from "./letterFrame";
import { composeEmail, type EmailVillage } from "./letterHtml";
import { HOUSE_MARK } from "./houseMail";
import { resolveMailLook } from "./mailLook";

const THEME = { seed: "#2d6a4f", character: "field" };
const base: EmailVillage = { name: "Harbour", url: "https://harbour.example", logoUrl: null, ...THEME, postalAddress: "1 Lane" };
const mail = resolveMailLook({ on: true, band: "#123456", logoUrl: "https://harbour.example/l.png", footerLine: "By the sea" }, THEME)!;
const frame = (village: EmailVillage, text = "Hi Sam,\n\nNext step:\n- Book it: https://x.example/a", subject = "[Harbour] Come & talk") =>
  renderLetterFrame({ village, subject, body: bodyFromText(villagePalette(village), text, { label: "See it", url: "https://x.example/p" }) });

describe("the stored email look", () => {
  it("is null until a village turns it on", () => {
    for (const raw of [null, undefined, {}, [], "on", { on: "true", band: "#14362b" }]) expect(resolveMailLook(raw, THEME)).toBeNull();
  });

  it("drops anything that could leave an attribute or reach another host", () => {
    const l = resolveMailLook(
      { on: true, band: 'red"onload=x', fontBody: 'A";}<script>', fontsUrl: "https://evil.example/css2?family=A", logoUrl: "javascript:alert(1)" },
      THEME,
    )!;
    expect(l.band).toMatch(/^#[0-9a-f]{6}$/);
    expect(l.fontTitle).not.toContain("script");
    expect(l.fontsUrl).toBeNull();
    expect(l.logoUrl).toBeNull();
  });

  it("keeps every text pair readable, whatever was typed", () => {
    const l = resolveMailLook({ on: true, paper: "#ffffff", ink: "#eeeeee", link: "#ffff00", band: "#fafafa", bandText: "#ffffff" }, THEME)!;
    for (const [a, b] of [[l.ink, l.paper], [l.link, l.paper], [l.muted, l.paper], [l.title, l.paper], [l.bandText, l.band], [l.buttonText, l.button]]) {
      expect(contrastRatio(a, b)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("the frames with a look", () => {
  it("are unchanged for a village with none", () => {
    expect(frame({ ...base, mail: null }).html).toBe(frame(base).html);
    expect(frame(base).html).not.toContain(HOUSE_MARK);
  });

  it("a letter wears the band, the logo, its subject as the title, a label, and the village's button", () => {
    const html = frame({ ...base, mail }).html;
    expect(html).toContain(HOUSE_MARK);
    expect(html).toContain('<img src="https://harbour.example/l.png" alt="Harbour"');
    expect(html).toMatch(/<h1[^>]*>Come &amp; talk<\/h1>/);
    expect(html).toMatch(/text-transform:uppercase[^>]*>Next step<\/p>/);
    expect(html).toContain('<td bgcolor="#123456" style="border-radius:28px');
    expect(html).toContain("By the sea");
    expect(html).toContain("1 Lane");
  });

  it("the plain text is the same with a look or without", () => {
    expect(frame({ ...base, mail }).text).toBe(frame(base).text);
  });

  it("the block under the words keeps room for two cards side by side (two of 262, and the block's own edges)", () => {
    const html = renderSampleLetters({ village: { ...base, mail } }).find((l) => l.id === "member-footer")!.html;
    const side = Number(/class="hm-wide" style="padding:0 (\d+)px/.exec(html)![1]);
    expect(600 - 2 * side).toBeGreaterThanOrEqual(2 * 262 + 16 + 2);
  });

  it("a sentence that ends in a colon is no label", () => {
    expect(frame({ ...base, mail }, "We read it. Here is more:\nWords").html).not.toContain("uppercase");
  });

  it("a templated email keeps its reason line and preferences link, and one that opens with a heading gets no second title", () => {
    const compose = (bodyMd: string) =>
      composeEmail({ words: { subject: "Sub", preheader: null, bodyMd }, values: { "links.preferences": "https://harbour.example/p" }, village: { ...base, mail }, kind: "events", templateKey: "gathering.confirm" }).html;
    const html = compose("Hello.\n\n[Go]({{village.url}}/x)");
    expect(html).toContain("Choose which emails you get");
    expect(html).toContain("said yes to a gathering at Harbour");
    expect(html).toMatch(/<h1[^>]*>Sub<\/h1>/);
    expect(compose("# Own title\n\nHello.").match(/<h1/g)).toHaveLength(1);
  });
});
