import { describe, expect, it } from "vitest";
import { HOUSE_MARK } from "../../../shared/comms/houseMail";
import type { EmailVillage } from "../../../shared/comms/letterHtml";
import { resolveMailLook } from "../../../shared/comms/mailLook";
import { labelLinks } from "../applicantUpdates";
import { emailShell } from "../notify";
import { taskEmailHtml } from "../sessionTaskMail";
import { withAgentSmallPrint } from "./agentSent";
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
    expect(html).not.toMatch(/<h1/);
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
});
