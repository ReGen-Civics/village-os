import { describe, expect, it } from "vitest";
import { HOUSE_MARK } from "../../../shared/comms/houseMail";
import type { EmailVillage } from "../../../shared/comms/letterHtml";
import { resolveMailLook } from "../../../shared/comms/mailLook";
import { labelLinks } from "../applicantUpdates";
import { emailShell } from "../notify";
import { taskEmailHtml } from "../sessionTaskMail";
import { withAgentSmallPrint } from "./agentSent";
import { PROOF_VILLAGE, proofKeys, renderProof, renderSpanish } from "./emailWordsProof";
import { dressedEmail, dressInHouse } from "./houseDress";

const mail = resolveMailLook({ on: true, band: "#14362b", link: "#15604a" }, { seed: null, character: null });
const village: EmailVillage = { name: "Harbour", url: "https://harbour.example", logoUrl: null, seed: null, character: null, postalAddress: "", mail };
const dress = (html: string, subject = "A subject") => dressInHouse({ subject, html }, village);

describe("an email no frame has drawn, in the village's look", () => {
  it("is left alone with no look, or when it wears the look already", () => {
    expect(dressInHouse({ subject: "S", html: "<p>Hi</p>" }, { ...village, mail: null })).toBeNull();
    expect(dress(`${HOUSE_MARK}<p>Hi</p>`)).toBeNull();
    expect(dress("bare words")).toBeNull();
  });

  it("a notice: out of its old shell, one title, its link kept whole on the village's button", () => {
    const html = dress(
      emailShell("Harbour", `<h2 style="margin:0">Quest accepted</h2><p><a href="https://h.example/x?a=1&amp;b=2" style="display:inline-block;background:#404040;color:#fff">See it</a></p>`),
    )!;
    expect(html).not.toContain("max-width:520px");
    expect(html).not.toContain("#404040");
    expect(html).toMatch(/<h1[^>]*>Quest accepted<\/h1>/);
    expect(html.match(/Quest accepted</g)).toHaveLength(1);
    expect(html).toContain("Quest accepted");
    expect(html).toContain('href="https://h.example/x?a=1&amp;b=2"');
    expect(html).toContain('<td bgcolor="#14362b"');
    expect(html).not.toContain("<!--button");
  });

  it("a shell whose band says more than the village's name gives that as the title", () => {
    const html = dress(emailShell("Someone wants a home", "<p>Name: Sam</p>"))!;
    expect(html).toMatch(/<h1[^>]*>Someone wants a home<\/h1>/);
  });

  it("a sign-in code stays whole, large, and is not said twice", () => {
    const html = dress(`<p>Your code.</p>\n<p style="font-size:28px;letter-spacing:6px;font-weight:bold">123 456</p>`, "123 456 is your code")!;
    expect(html).toMatch(/letter-spacing:6px[^>]*>123 456<\/p>/);
    expect(html).not.toMatch(/<h1/);
  });

  it("a session task email keeps every word, item and link", () => {
    const html = dress(
      taskEmailHtml("Harbour", { subject: "x", blocks: [{ kind: "p", text: "A <b> & c" }, { kind: "list", items: ["One", "Two"] }, { kind: "button", href: "https://h.example/t", label: "Open" }, { kind: "note", text: "Quiet" }] } as any),
    )!;
    for (const s of ["A &lt;b&gt; &amp; c", ">One</li>", ">Two</li>", 'href="https://h.example/t"', ">Quiet</p>"]) expect(html).toContain(s);
  });

  it("goes as it was written when the village cannot be read", async () => {
    const email: any = { subject: "S", html: "<p>Hi</p>", text: "Hi" };
    const broken = () => { throw new Error("no pool"); };
    expect(await dressedEmail(broken as any, () => "https://h.example", email)).toBe(email);
  });

  it("an agent's small print sits in the footer, in the colour that reads there", () => {
    const out = withAgentSmallPrint({ subject: "S", html: dress("<p>Hi</p>")!, text: "Hi" } as any, { holder: "Ana" }, [], "en");
    expect(out.html).toMatch(new RegExp(`color:${mail!.bandText}">[^<]*Ana`));
    expect(out.html.indexOf("Ana")).toBeLessThan(out.html.indexOf("</table>\n<!--[if mso]>"));
  });

  it("a booking link in a letter becomes the village's small button", () => {
    const link = '<a href="https://c.example/a" class="vl-accent" data-chip="#14362b #f3ede0" style="color:#15604a;">https://c.example/a</a>';
    const out = labelLinks(link, [{ url: "https://c.example/a", label: "Book with Ops", pill: true }]);
    expect(out).toContain("background-color:#14362b;color:#f3ede0;");
    expect(out).toContain(">Book with Ops</a>");
    expect(out).not.toContain("data-chip");
  });

  it("one main button: a link alone on its line is it, and a second act is a link", () => {
    const alone = dress(`<p>Your answers are saved.</p><p><a href="https://h.example/a">finish it</a> (works for a day)</p>`)!;
    expect(alone.match(/<td bgcolor="#14362b" style="border-radius/g)).toHaveLength(1);
    expect(alone).toMatch(/Finish it&nbsp;/);
    expect(alone).toContain("Works for a day.");
    const btn = (n: string) => `<p><a href="https://h.example/${n}" style="display:inline-block;background:#404040">${n}</a></p>`;
    const two = dress(`<p>Hi.</p>${btn("one")}${btn("two")}`)!;
    expect(two.match(/<td bgcolor="#14362b" style="border-radius/g)).toHaveLength(1);
    expect(two).toMatch(/<a href="https:\/\/h\.example\/two"[^>]*text-decoration:underline/);
  });

  it("an address to paste stays whole, in small print, under a button that opens it", () => {
    const url = `https://h.example/verify?token=${"a".repeat(80)}`;
    const html = dress(`<p>Made it? <a href="${url}">confirm this address</a> today.</p><p>If the button does nothing, paste this into your browser:<br>${url}</p>`)!;
    expect(html).toMatch(/Confirm this address&nbsp;/);
    expect(html).toMatch(new RegExp(`font-size:14px[^>]*>If the button does nothing[^<]*<br><span[^>]*>${url.replace("?", "\\?")}</span>`));
  });

  it("signs for the village once, in the email's own language, and never on an alert to its team", () => {
    expect(dress("<p>Here is your link for this.</p>")).toMatch(/>The Harbour team</);
    expect(dress("<p>Este es su enlace para la cuenta.</p>")).toMatch(/<html lang="es"[\s\S]*>El equipo de Harbour</);
    const signed = dress("<p>Thank you.</p><p>With care,<br>The Harbour team<br></p>")!;
    expect(signed.match(/The Harbour team/g)).toHaveLength(1);
    expect(signed).toContain("With care,");
    expect(dressInHouse({ origin: "forms.team_alert", subject: "S", html: "<p>New form.</p>" }, village)).not.toContain("The Harbour team");
  });

  it("a form's fields are rows, named in words", () => {
    const html = dress("<p><strong>name:</strong> Sam</p><p><strong>heardFrom:</strong> A friend</p><p><strong>why:</strong> The land</p>")!;
    expect(html).toMatch(/<td[^>]*>Heard from<\/td>/);
    expect(html).toMatch(/<td[^>]*>A friend<\/td>/);
  });
});

describe("words somebody typed, on their way through the look", () => {
  it("a tag split round another never comes out as a tag in the title or the preview line", () => {
    for (const typed of ["<scr<script>ipt>alert(1)</scr</script>ipt>", "&lt;script&gt;alert(1)&lt;/script&gt;", "&amp;lt;script&amp;gt;alert(1)"]) {
      const html = dress(`<h2>${typed}</h2><p>${typed}</p>`)!;
      const title = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? "";
      expect(title).not.toMatch(/<\/?scr/i);
      expect(html.slice(html.indexOf("display:none"), html.indexOf("</div>"))).not.toMatch(/<\/?scr/i);
    }
  });

  it("text that was escaped twice is still escaped", () => {
    const html = dress("<h2>Use &amp;lt;b&amp;gt; here</h2><p>Words.</p>")!;
    expect(html).toMatch(/<h1[^>]*>Use &amp;lt;b&amp;gt; here<\/h1>/);
  });

  it("50,000 characters of anything cost next to nothing", () => {
    const n = 50_000;
    const long = [
      `<p>x${"\t".repeat(n)}y</p>`, `<p>${":http://".repeat(n / 8)}</p>`, `<p style="font-size:10px">x</p>`.repeat(n / 34), `<p>${"font-size:10px".repeat(n / 14)}</p>`,
      `<table><tr><td style="font-weight:600">a${"A".repeat(n)}!</td></tr></table>`, `<p>${"<p".repeat(n / 2)}</p>`, `<p>${"<a href=".repeat(n / 8)}</p>`, `<p>With${" ".repeat(n)},</p>`,
    ];
    for (const html of long) {
      const from = performance.now();
      dress(html);
      expect(performance.now() - from, html.slice(0, 40)).toBeLessThan(700);
    }
  });
});

describe("every template a village sends", () => {
  const FACES = /font-family:([^;"]*)/g;
  const colours = new Set(Object.values(mail!).filter((v): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)).map((v) => v.toLowerCase()));
  const look: EmailVillage = { ...PROOF_VILLAGE, name: "Harbour", url: "https://harbour.example", seed: null, character: null, postalAddress: "", mail };

  it("wears the look in English and Spanish: one title, a signature, the village's faces, no colour from elsewhere", async () => {
    const wrong: string[] = [];
    const keys = proofKeys();
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) {
      for (const [lang, made] of [["en", await renderProof(key, {}, look)], ["es", await renderSpanish(key, {}, look)]] as const) {
        const say = (what: string) => wrong.push(`${key} (${lang}): ${what}`);
        const html = made.html;
        if (!html.includes(HOUSE_MARK)) say("not in the look");
        if ((html.match(/<h1/g) ?? []).length !== 1) say("not one title");
        if (!/The Harbour team|El equipo de Harbour/.test(html)) say("not signed");
        for (const [, face] of Array.from(html.matchAll(FACES))) if (![mail!.fontBody, mail!.fontTitle, mail!.fontAccent].includes(face)) say(`font ${face}`);
        for (const [hex] of Array.from(html.matchAll(/#[0-9a-f]{6}\b/gi))) if (!colours.has(hex.toLowerCase())) say(`colour ${hex}`);
      }
    }
    expect(Array.from(new Set(wrong))).toEqual([]);
  });
});
