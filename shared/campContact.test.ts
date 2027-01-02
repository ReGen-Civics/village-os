import { describe, expect, it } from "vitest";
import { contactFields, contactProblem, emailsIn, phoneIn, reachOf, withButtons } from "./campContact";

describe("a button each for WhatsApp and email (the lead, 31 Dec 2026)", () => {
  it("draws each from its own field, and none from an empty one, whatever the hosts' line says", () => {
    const contact = "Nia on WhatsApp: +000 0000 0000. Or email camp@village.example.";
    expect(reachOf({ contact, whatsapp: "+111 1111 1111", email: "a@village.example, b@village.example" })).toEqual({ whatsapp: "+111 1111 1111", emails: ["a@village.example", "b@village.example"], call: "" });
    expect(reachOf({ contact, whatsapp: "", email: "" })).toEqual({ whatsapp: "", emails: [], call: "" });
    expect(reachOf({ contact: "Ring Nia: +000 0000 0000", whatsapp: "", email: "" }).call).toBe("+000 0000 0000");
  });

  it("reads both out of the line of a camp from before it had them", () => {
    expect(contactFields("Nia on WhatsApp: +000 0000 0000. Or email camp@village.example and hosts@village.example.")).toEqual({ whatsapp: "+000 0000 0000", email: "camp@village.example, hosts@village.example" });
    expect(contactFields("Ring Nia: +000 0000 0000")).toEqual({ whatsapp: "", email: "" });
  });

  it("takes a button along when the line it was read from changes, and never fills one a host emptied", () => {
    const line = (n: string) => `Nia on WhatsApp: +${n} 0000 0000, or nia${n[0]}@village.example`;
    const old = { contact: line("000"), ...contactFields(line("000")) };
    expect(withButtons(old, { contact: line("111") })).toEqual({ contact: line("111"), whatsapp: "+111 0000 0000", email: "nia1@village.example" });
    expect(withButtons({ ...old, whatsapp: "" }, { contact: line("111") }), "emptied by a host").toEqual({ contact: line("111"), email: "nia1@village.example" });
    expect(withButtons({ ...old, whatsapp: "+222 0000 0000" }, { contact: line("111") }), "set by a host").toEqual({ contact: line("111"), email: "nia1@village.example" });
    expect(withButtons(old, { contact: "Ask Nia" }), "the line no longer says them").toEqual({ contact: "Ask Nia" });
    expect(withButtons(old, { contact: line("111"), whatsapp: "" })).toEqual({ contact: line("111"), whatsapp: "" });
    expect(withButtons({ contact: "", whatsapp: "", email: "" }, { contact: line("111") }), "the first line of a camp").toMatchObject({ whatsapp: "+111 0000 0000" });
    expect(withButtons({ contact: "Ask Nia", whatsapp: "", email: "" }, { whatsapp: "+111 1111 1111", email: "a@village.example", about: "Days" }, true), "an agent").toEqual({ about: "Days" });
    expect(withButtons({ contact: "", whatsapp: "", email: "" }, { contact: line("111") }, true), "a line an agent brings in fills neither").toEqual({ contact: line("111") });
  });

  it("says when a number has no country in front, or an address is none", () => {
    for (const ok of [{}, null, { whatsapp: " ", email: "" }, { whatsapp: "+000 0000 0000", email: "a@village.example; b@village.example" }]) expect(contactProblem(ok)).toBeNull();
    for (const whatsapp of ["+000  0000 0000", "+44 (0) 7700 900123", "\u202a+000 0000 0000\u202c"]) expect(contactProblem({ whatsapp }), whatsapp).toBeNull();
    for (const whatsapp of ["+000 0000 0000 24/7", "+000 0000 0000 10 to 5", "+44 7700 900\u2013123", "+33 1 23 45 67 8 9", "+000 0000 0000 or +111 1111 1111"]) expect(contactProblem({ whatsapp }), whatsapp).toBe("whatsapp");
    for (const whatsapp of ["0000 0000", "Nia", "+000"]) expect(contactProblem({ whatsapp })).toBe("whatsapp");
    for (const email of ["camp@village", "Nia", "a@village.example, b", "maps.example/@camp.example", "a@village.example, https://video.example/@camp.example"]) expect(contactProblem({ email })).toBe("email");
  });

  it("writes to the whole number and the plain address, whatever unseen marks came along when they were copied", () => {
    expect(reachOf({ contact: "", whatsapp: "\u202a+000 0000 0000\u2060 1111\u202c", email: "\u200ecamp@village.example\u2069" })).toEqual({ whatsapp: "+000 0000 0000 1111", emails: ["camp@village.example"], call: "" });
  });

  it("finds every address in the hosts' own words, once, however they stand", () => {
    expect(emailsIn("Nia on WhatsApp: +000 0000 0000. Or email camp@village.example and Hosts@village.example.")).toEqual(["camp@village.example", "hosts@village.example"]);
    expect(emailsIn("(camp@village.example), <camp@village.example>; “hosts@village.example”!")).toEqual(["camp@village.example", "hosts@village.example"]);
    for (const none of ["", "Ask for Nia at the gate", "@nia on Telegram", "nia@village", "a@b@c.example", "Find us: https://maps.example/place/Camp/@9.1234,-83.5678,15z", "https://video.example/@camp.example", "www.maps.example/@9.1,2", "maps.example/@camp.example"]) expect(emailsIn(none), none).toEqual([]);
  });
});

describe("the hosts' phone number", () => {
  const digits = (words: string) => phoneIn(words).replace(/\D/g, "");
  it("is found in their own words, and shown as they wrote it", () => {
    expect(phoneIn("Nia on WhatsApp: +000 0000 0000")).toBe("+000 0000 0000");
    expect(["+00000000000", "+1 (555) 010-0000", "+33 6 00 00 00 00", "+000.0000.0000", "+000-0000-0000"].map(digits)).toEqual(["00000000000", "15550100000", "33600000000", "00000000000", "00000000000"]);
  });
  it("ends where the number ends, whatever a host writes after it", () => {
    const after = [" (8 to 5)", ". 9 to 5", ", 9 to 5", " 8 to 5", " 08:00", " 10am", " 24h", "\n24 hours", ".", "; or +111 1111 1111", " / 2222 2222"];
    expect(after.map((x) => digits(`WhatsApp +506 0000 1111${x}`))).toEqual(after.map(() => "50600001111"));
  });
  it("leaves out the nought that is only dialled at home", () => {
    expect(digits("+44 (0) 7700 900123")).toBe("447700900123");
  });
  it("is no number at all when two run together, so no button points at a stranger", () => {
    expect(phoneIn("+506 0000 1111 0000 2222")).toBe("");
  });
  it("is empty when there is none with its country in front", () => {
    expect([phoneIn("Ask for Nia at the gate"), phoneIn("0000 0000"), phoneIn("")]).toEqual(["", "", ""]);
  });
});
