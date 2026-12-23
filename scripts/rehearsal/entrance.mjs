/**
 * THE PORTAL ENTRANCE, WALKED (`--entrance`; shared/entrance.ts).
 *
 * While a village keeps an entrance, a first visitor meets it on every address but the few that signing in and emails
 * need, and it is their whole page until they answer. So with the entrance on, the two people who start as strangers
 * come in the way a person does: they say who they are, answer whether to keep in touch, look round for a moment, and
 * type the code we emailed. Everyone else is signed in, meets no entrance, and walks as on any night, which is the
 * other half of the proof: a member's browser carries no entry, and the page must still be theirs.
 */
import { settle } from "./page.mjs";

/** The founder turns the entrance on, the way Admin does. */
export async function turnOnTheEntrance({ base, founder }) {
  const res = await fetch(`${base}/api/admin/variables/entrance.required`, {
    method: "PUT",
    headers: { authorization: `Bearer ${founder}`, "content-type": "application/json" },
    body: JSON.stringify({ value: true }),
  });
  if (!res.ok) throw new Error(`the entrance did not turn on: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const status = await (await fetch(`${base}/api/entrance`)).json();
  if (!status.required || status.entered) throw new Error(`the entrance is not standing: ${JSON.stringify(status).slice(0, 200)}`);
}

/** The six digits in the newest letter to this address ("123 456"). */
async function codeFor(mail, to, ms = 15_000) {
  for (const until = Date.now() + ms; Date.now() < until; await new Promise((r) => setTimeout(r, 300))) {
    const letters = mail.emails().filter((e) => JSON.stringify(e.body?.to ?? "").includes(to));
    const digits = /(\d{3})\s(\d{3})/.exec(String(letters.at(-1)?.body?.text ?? ""));
    if (digits) return digits[1] + digits[2];
  }
  throw new Error(`no code was emailed to ${to}`);
}

/** The visitor on `page` opens `route`, comes in through the entrance, and is on the page they asked for. */
export async function throughTheEntrance(w, ctx, { name, route }) {
  const page = w.page;
  // An address of its own: one already proved here would skip the confirming their application walks through later. And
  // example.com, because the entrance refuses an address whose domain takes no mail; the letter goes to the fake mail.
  const email = `${w.persona}.${w.vp}@example.com`;
  const door = page.locator("section[data-entrance]");
  const enter = door.locator("button[type=submit]");
  const question = page.locator("[data-entrance-updates]");
  const codeStep = page.locator("[data-entrance-code]");
  let met = 0;
  await w.step("meet the portal entrance on the address they opened", async () => {
    await w.goto(route);
    await door.locator("form").waitFor();
    met = Date.now();
    if ((await page.getByRole("heading", { level: 1 }).count()) !== 1) throw new Error("the entrance should have one main heading");
  });
  await w.look("entrance", { next: door.locator("input[name=name]") });
  await w.step("say who they are", async () => {
    await door.locator("input[name=name]").fill(name);
    await door.locator("input[name=email]").fill(email);
    // A form sent faster than a person fills one is refused (MIN_FILL_MS, shared/entrance.ts).
    await page.waitForTimeout(Math.max(0, 3000 - (Date.now() - met)));
    await enter.click();
    await question.waitFor({ timeout: 15_000 });
  });
  // One question on a page of its own: narrow at every width, on purpose.
  await w.look("entrance-updates", { next: question.locator("[data-answer=yes]"), journey: false });
  await w.step("answer, and land on the page they asked for", async () => {
    await question.locator("[data-answer=no]").click();
    await question.waitFor({ state: "detached", timeout: 15_000 });
    await settle(page);
    const asked = new URL(route, ctx.base).pathname;
    if (new URL(page.url()).pathname !== asked) throw new Error(`they asked for ${asked} and stand on ${new URL(page.url()).pathname}`);
    if (await door.count()) throw new Error("the entrance still stands after they came in");
  });
  await w.step("look round for a moment, until the page asks for the code we emailed", async () => {
    // Pages that count toward the look: the roles and the application are read free of it (LOOK_FREE_PREFIXES).
    for (const next of ["/steward", "/resident", "/how-we-create", "/quests", "/circles"]) {
      await w.goto(next);
      if (await codeStep.count()) return;
    }
    throw new Error("five pages in, the page has not asked for the code");
  });
  await w.look("entrance-code", { next: codeStep.locator("input[name=code]"), journey: false });
  await w.step("type the code and go on", async () => {
    const at = new URL(page.url()).pathname;
    await codeStep.locator("input[name=code]").fill(await codeFor(ctx.mail, email));
    await codeStep.locator("button[type=submit]").click();
    await codeStep.waitFor({ state: "detached", timeout: 15_000 });
    await settle(page);
    if (new URL(page.url()).pathname !== at) throw new Error(`the code led from ${at} to ${new URL(page.url()).pathname}`);
    if (await door.count()) throw new Error("the entrance came back after the code");
  });
}
