/** The camp's invitation as it is sent. Every name here is invented. */
import { describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";

vi.mock("./comms/render", () => ({ loadEmailVillage: async () => ({ name: "Read Village", url: "https://village.example.test", logoUrl: "https://village.example.test/logo.png", seed: null, character: null, scheme: null, postalAddress: "" }) }));
import { buttonWords, invitationEmail } from "./campInvitation";

const LINK = "https://village.example.test/camp#k=abc.def-1_2";
const WORDS = `Hi Gale,\n\nHappy new year!\n\nThere are two ways to answer:\n\n- On this page: ${LINK}\n- By replying to this email\n\nFood and a place to sleep\n\nBrunch & dinner <free>.\n\nWarmly,\nThe hosts`;
const send = (words: string) => invitationEmail({} as Pool, { origin: "https://village.example.test", village: "Test Village", subject: "Save the dates", title: "Winter Camp", words, link: LINK });
/** What a reader sees, in order, with its tags away. */
const read = (html: string) => html.replace(/<style>[\s\S]*?<\/style>|<head>[\s\S]*?<\/head>/g, "").replace(/<[^>]+>/g, "\n").split("\n").map((x) => x.trim()).filter(Boolean);

describe("the camp's invitation (the lead, 31 Dec 2026)", () => {
  it("begins with one big button to the guest's own page, before the greeting", async () => {
    const { html, text } = await send(WORDS);
    const seen = read(html);
    expect(seen.indexOf("Open your camp page")).toBeGreaterThan(-1);
    expect(seen.indexOf("Hi Gale,")).toBe(seen.indexOf("Open your camp page") + 1);
    expect(html).toMatch(new RegExp(`<a href="${LINK.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}" class="vl-btn-text" style="[^"]*font-size:20px`));
    expect(text.startsWith(`Open your camp page: ${LINK}\n\nHi Gale,`)).toBe(true);
  });

  it("says the camp's name where the link stands in the words, and draws its lists and headings", async () => {
    const { html } = await send(WORDS);
    expect(html).toMatch(/<li[^>]*>On this page: <a href="[^"]+"[^>]*>Winter Camp<\/a><\/li>/);
    expect(html).toMatch(/<li[^>]*>By replying to this email<\/li>/);
    expect(Array.from(html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g), (m) => m[1])).toEqual(["Food and a place to sleep"]);
    expect(html).toContain("Brunch &amp; dinner &lt;free&gt;.");
    expect(html, "the name never breaks inside a word").not.toContain("break-all");
    expect(html, "a private link is never shown as it is").not.toContain(`>${LINK}<`);
  });

  it("opens the page for words that forgot the link, and adds no name to the hosts' own", async () => {
    const { html, text } = await send("Hi Gale,\n\nCome along.\n\nWarmly,\nThe hosts");
    expect(html.split(LINK).length - 1).toBe(1);
    expect(text).toContain(LINK);
    expect(read(html).slice(-3)).toEqual(["Warmly,", "The hosts", "Test Village"]);
  });

  it("keeps the link whole beside a quote, a bracket or a full stop, and any name of a camp as it is", async () => {
    for (const words of [`Hi,\n\nHere: "${LINK}".\n\nBye`, `Hi,\n\nHere: <${LINK}>\n\nBye`, `Hi,\n\nHere: ${LINK}.\n\nBye`]) {
      const { html } = await invitationEmail({} as Pool, { origin: "https://village.example.test", village: "Test Village", subject: "Save the dates", title: "Camp $& <1>", words, link: LINK });
      expect(Array.from(html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g), (m) => [m[1], m[2]]), words).toEqual([[LINK, "Open your camp page"], [LINK, "Camp $&amp; &lt;1&gt;"]]);
    }
  });

  it("speaks the language the words are in", () => {
    expect(buttonWords("Hola {name}, ¡feliz año! Venga al campamento.")).toBe("Abrir su página del campamento");
    expect(buttonWords("Hi {name}, come along.\n\nGracias,\nThe hosts")).toBe("Open your camp page");
    expect(buttonWords("Hi {name}, happy new year!")).toBe("Open your camp page");
  });
});
