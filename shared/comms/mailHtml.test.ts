import { describe, expect, it } from "vitest";
import { attrOf, mailText, readEntities, readMail, withoutAttr, writeMail } from "./mailHtml";

const text = (html: string) => mailText(readMail(html)!);

describe("the reader for our own mail", () => {
  it("gives back what it read, whole or broken", () => {
    for (const html of [
      `<!DOCTYPE html><html lang="en"><head><style>p{a:b}</style></head><BODY><p class='x'>Hi<br/>there</p><!--[if mso]><p><![endif]--></BODY></html>`,
      "<p>one<p>two</div></p> a < b <", "<a href=\"x>y\">z</a><p", "<!-- never closed <p>x</p>", "<scr<script>ipt>x</scr</script>ipt>", "",
    ]) expect(writeMail(readMail(html)!)).toBe(html);
  });

  it("reads an entity once: escaped text never turns into a tag", () => {
    expect(readEntities("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
    expect(text("<p>&amp;lt;script&amp;gt; &lt;b&gt;</p>").trim()).toBe("&lt;script&gt; <b>");
  });

  it("reads and drops one attribute, never one that only ends in its name", () => {
    expect(attrOf(` data-style="a" style="b"`, "style")).toBe("b");
    expect(withoutAttr(` href="h" style="b"`, "style")).toBe(` href="h"`);
  });

  it("leaves an email nested past any of ours alone", () => {
    expect(readMail("<div>".repeat(5000))).toBeNull();
  });
});
