/**
 * THE SMALL PRINT ON MAIL AN AGENT SENDS (server/lib/comms/agentSent.ts), without a database: which requests hold the
 * mark, the line in English and in Spanish from a compiled catalog, and an email outside the mark left as it was.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AGENT_MAIL_SMALL_PRINT } from "../../../shared/agentMailSmallPrint";
import { forgetSpeakers, messageId } from "../catalogSpeech";
import { agentSendMark, smallPrintLines, withAgentSmallPrint } from "./agentSent";

const email = { idempotencyKey: "k", kind: "letters" as const, origin: "letter", to: { email: "a@example.test" }, subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

/** Whether `next` ran inside the mark, for a request of this shape. */
async function marked(req: { method: string; path: string; headers: Record<string, string>; agentToken?: unknown }): Promise<boolean> {
  let inside = false;
  await agentSendMark({ authedUser: async () => ({ name: "Ana Reed" }) })(req as any, {} as any, () => {
    inside = withAgentSmallPrint(email).html !== email.html;
  });
  return inside;
}

afterEach(() => forgetSpeakers());

describe("which requests hold the mark", () => {
  it("a connector POST to a named send holds it", async () => {
    expect(await marked({ method: "POST", path: "/api/admin/comms/letters/l-1/send", headers: { "x-village-connector": "1" } })).toBe(true);
    expect(await marked({ method: "POST", path: "/api/admin/roles/waitlist-letters/send", headers: { "x-village-connector": "1" } })).toBe(true);
  });

  it("control: a person's own send, a connector write that sends nothing, and a read do not", async () => {
    expect(await marked({ method: "POST", path: "/api/admin/comms/letters/l-1/send", headers: {} })).toBe(false);
    expect(await marked({ method: "POST", path: "/api/admin/faqs/steward", headers: { "x-village-connector": "1" } })).toBe(false);
    expect(await marked({ method: "GET", path: "/api/admin/comms/letters/l-1/send", headers: { "x-village-connector": "1" } })).toBe(false);
  });

  it("an email outside any request is left exactly as it was", () => {
    expect(withAgentSmallPrint(email)).toBe(email);
  });
});

describe("the line", () => {
  it("is English alone when no Spanish catalog is there", () => {
    expect(smallPrintLines("Ana", [path.join(os.tmpdir(), "no-such-catalog-dir")])).toEqual(["An agent sent this email automatically, on behalf of Ana."]);
  });

  it("adds the Spanish from the compiled catalog, by the same id the client gives it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-mail-es-"));
    const id = messageId(AGENT_MAIL_SMALL_PRINT.message, AGENT_MAIL_SMALL_PRINT.context);
    fs.writeFileSync(path.join(dir, "es.json"), JSON.stringify({ messages: { [id]: "Un agente envió este correo automáticamente, en nombre de {name}." } }));
    const out = withAgentSmallPrint(email, { holder: "Ana" }, [dir]);
    expect(out.html).toContain("on behalf of Ana.<br>Un agente envió este correo automáticamente, en nombre de Ana.");
    expect(out.text).toBe("Hi\n\nAn agent sent this email automatically, on behalf of Ana.\nUn agente envió este correo automáticamente, en nombre de Ana.");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("follows the recipient's known language: Spanish alone, English alone, or both when it is not known", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-mail-es-"));
    const id = messageId(AGENT_MAIL_SMALL_PRINT.message, AGENT_MAIL_SMALL_PRINT.context);
    fs.writeFileSync(path.join(dir, "es.json"), JSON.stringify({ messages: { [id]: "Un agente envió este correo automáticamente, en nombre de {name}." } }));
    expect(smallPrintLines("Ana", [dir], "es")).toEqual(["Un agente envió este correo automáticamente, en nombre de Ana."]);
    expect(smallPrintLines("Ana", [dir], "en")).toEqual(["An agent sent this email automatically, on behalf of Ana."]);
    expect(smallPrintLines("Ana", [dir], null)).toHaveLength(2);
    // Spanish known, and the catalog has none: English, never nothing. (The speaker is read once per language.)
    forgetSpeakers();
    expect(smallPrintLines("Ana", [path.join(os.tmpdir(), "no-such-catalog-dir")], "es")).toEqual(["An agent sent this email automatically, on behalf of Ana."]);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("escapes the holder's name in the html", () => {
    expect(withAgentSmallPrint(email, { holder: "<b>Ana" }, []).html).toContain("&lt;b&gt;Ana");
  });
});
