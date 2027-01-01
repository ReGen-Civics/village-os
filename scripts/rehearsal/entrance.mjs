/**
 * THE PORTAL ENTRANCE, WALKED (`--entrance`; shared/entrance.ts).
 *
 * While a village keeps an entrance, a first visitor meets it on every address but the few that signing in and emails
 * need, and it is their whole page until they answer. So with the entrance on, the two people who start as strangers
 * come in the way a person does: they say who they are, answer whether to keep in touch, look round for a moment, and
 * type the code we emailed. Everyone else is signed in, meets no entrance, and walks as on any night, which is the
 * other half of the proof: a member's browser carries no entry, and the page must still be theirs.
 *
 * And every night, entrance or not, `stranger` opens two shared links on a small phone.
 */
import { entranceDoorProblems, measureEntranceDoor } from "../browser-smoke.mjs";
import { settle } from "./page.mjs";

/** One change the founder makes in Admin. */
async function founderSets({ base, founder }, route, body) {
  const res = await fetch(base + route, {
    method: "PUT",
    headers: { authorization: `Bearer ${founder}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${route} was refused: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

/** The founder turns the entrance on, the way Admin does. */
export async function turnOnTheEntrance({ base, founder }) {
  await founderSets({ base, founder }, "/api/admin/variables/entrance.required", { value: true });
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

/**
 * A STRANGER AT THE DOOR, ON A SMALL PHONE, every night. With a film behind it the entrance's first screen has one act,
 * "Come in", and whatever the shell draws above it pushes that act down: on 23 Dec 2026 it was cut in half by the tab
 * bar on every shared link but `/` and `/roles`. So a stranger opens the quests and one role's own address on a screen
 * of 390 by 664 (an iPhone between its two bars), and "Come in" must be whole, uncovered, and lead to the name field.
 *
 * In Spanish, whose words are longer, and with the line that names the village's public site, so this is the fullest
 * first screen a village can have. The film is never fetched: a request that leaves this machine is refused.
 */
export async function stranger(w, ctx) {
  const page = await w.open({ viewport: { width: 390, height: 664 } });
  const admin = { base: ctx.base, founder: ctx.seed.founder };
  const dials = (required, video) => Promise.all([
    founderSets(admin, "/api/admin/variables/entrance.required", { value: required }),
    founderSets(admin, "/api/admin/variables/entrance.background_video", { value: video }),
    founderSets(admin, "/api/admin/brand", { project: { siteUrl: video ? "https://www.village.example.test" : "" } }),
  ]);
  const comeIn = page.locator("[data-entrance-come-in]");
  await w.step("the village keeps an entrance, with a film behind it", () => dials(true, "https://media.example.test/film.mp4"));
  for (const [what, name, route, role] of [["the quests", "door-quests", "/quests", null], ["one role", "door-role", "/roles/finance-steward", "Finance Steward"]]) {
    await w.step(`open a shared link to ${what}, and find Come in whole`, async () => {
      await w.goto(route);
      await comeIn.waitFor();
      await settle(page);
      const wrong = entranceDoorProblems(await measureEntranceDoor(page));
      // The page itself has to say the entrance stands, or a shared link starts its slow way in (server/index.ts, withShellLocale).
      if (await page.evaluate(() => document.documentElement.getAttribute("data-entrance-hint") !== "outside")) wrong.push("the page came without the entrance's hint");
      const said = await page.locator("[data-opened-role]").allInnerTexts();
      if (role ? !said.join(" ").includes(role) : said.length) wrong.push(role ? `the entrance does not say that ${role} is inside` : `the entrance names a role here: ${said}`);
      if (wrong.length) throw new Error(wrong.join("; "));
    });
    await w.look(name, { next: comeIn, full: false });
    await w.step(`press Come in on the link to ${what}, and stand in the name field`, async () => {
      await comeIn.click();
      await page.waitForTimeout(1500);
      const { field, barTop, headerBottom, vh } = await measureEntranceDoor(page, true);
      // The door has scrolled away by now, so only the field is judged.
      const wrong = entranceDoorProblems({ vh, barTop, headerBottom, door: { top: headerBottom, bottom: headerBottom, covered: false }, field });
      if (wrong.length) throw new Error(wrong.join("; "));
    });
  }
  // However the walk went: the next width's people meet the village they know.
  await dials(!!ctx.entrance, "");
}
