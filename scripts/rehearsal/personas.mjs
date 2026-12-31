/**
 * The six made-up people, each walked once at 390 and once at 1280, and a stranger on a small phone.
 *
 *   1. neighbour     A Spanish-speaking neighbour on a phone, sent a link on a
 *                    messaging app. The first link she taps names a role that
 *                    is gone, and its page leads her to the open roles; the
 *                    next was never a page and lands on the 404, whose one door
 *                    takes her home. Then she proposes for the Land Steward,
 *                    confirms by email, reads her status page.
 *   2. professional  A professional from the newsletter on a desktop. Reads the
 *                    steward page, opens the Finance Steward's full card and
 *                    its tabs, comes back by the role's own link, proposes with
 *                    two terms to talk about, confirms, reads the status page.
 *   3. member        An existing member proposing a role for next season through
 *                    the member's door, step by step, and submitting.
 *   4. steward       The steward who decides: opens the Gate and sees who waits
 *                    on them first, reads persona 2's proposal,
 *                    says yes in our review, which sends it straight to the
 *                    circle (this role names no conversations), offers
 *                    different terms, then adopts; then answers persona 1's
 *                    application with the warm not-invited letter.
 *   5. holder        Persona 2 again, adopted: registers from the invitation,
 *                    aligns with confidentiality and the terms, and reads the
 *                    profile in their first hour, where our first 14 days
 *                    show as a strip of days, then opens the steward
 *                    training from /training and marks a lesson done.
 *                    Finds her light on the map off, turns it on, and reads
 *                    the circles map's today card.
 *   6. reviewer      The founder on the review page: an agent's batch of three
 *                    proposed changes, one edited in place, accepted together.
 *   7. stranger      Signed out, in Spanish, at 390 by 664, on a village that
 *                    keeps an entrance: opens two shared links and must find
 *                    "Come in" whole (entrance.mjs, which also brings persona
 *                    1 and 2 in through the entrance when a run keeps it on).
 *
 * Each walk is a list of acts. An act that fails stops that walk, and the
 * summary names it. The words typed are invented and plain.
 *
 * Selectors follow the pages as they are. When a page changes on purpose, an
 * act here may fail on the next night; that is the rehearsal doing its job,
 * and the fix is to update the act in the same pull request as the page.
 */
import { settle } from "./page.mjs";
import { stranger, throughTheEntrance } from "./entrance.mjs";
import { PEOPLE } from "./seed.mjs";

const emailFor = (who, vp) => `${who}.${vp}@example.test`;

/** Waits for an email to `to` whose subject matches, and returns it. */
async function waitForMail(mail, to, subject, ms = 15_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const hit = mail
      .emails()
      .filter((e) => JSON.stringify(e.body?.to ?? "").includes(to) && (!subject || subject.test(String(e.body?.subject ?? ""))))
      .pop();
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`no email to ${to}${subject ? ` matching ${subject}` : ""} within ${ms / 1000}s`);
}

/** The first link in an email's text whose path matches. */
function linkIn(email, pathRe) {
  const text = String(email.body?.text ?? "") + " " + String(email.body?.html ?? "");
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>]+/g)) {
    const url = m[0].replace(/[).,]+$/, "");
    try {
      if (pathRe.test(new URL(url).pathname)) return url;
    } catch {}
  }
  throw new Error(`no ${pathRe} link in the email "${email.body?.subject}"`);
}

/** Opens a link from an email on this rehearsal's own server. */
async function openMailLink(w, url) {
  const u = new URL(url);
  await w.goto(u.pathname + u.search);
}

async function alerts(page) {
  return page.evaluate(() => [...document.querySelectorAll("[role=alert]")].map((e) => e.innerText.trim()).filter(Boolean));
}

/**
 * Sends the open proposal form and requires that it was accepted: the page answers with its own thank-you heading, or
 * with what it refuses. Waits for that answer rather than a fixed moment, so a slow send is not read as a refusal.
 */
async function sendOpenForm(page) {
  const form = page.locator("form[data-open-proposal]");
  const submit = form.locator("button[type=submit]");
  await submit.scrollIntoViewIfNeeded();
  await submit.click();
  const refused = form.getByRole("alert").filter({ hasText: /\S/ }).first();
  const gone = form.waitFor({ state: "detached", timeout: 30_000 }).then(() => "sent");
  const answer = await Promise.race([gone, refused.waitFor({ timeout: 30_000 }).then(() => "refused", () => gone)]);
  if (answer === "refused") throw new Error(`the form refused: ${(await alerts(page)).join(" | ").slice(0, 240)}`);
  await page.getByRole("main").getByRole("heading", { level: 1 }).first().waitFor();
}

/**
 * Opens a founding role's card on /roles the way a person does: the team sheet's "Read the card" button says the role's
 * name (as its hidden words), and the card opens inside that role's own frame, an article named for the role. Found by
 * what a person sees and hears (role and name), so a small redesign of the row does not make the walk stale.
 */
async function openFoundingCard(page, roleName) {
  await page.getByRole("heading", { name: /Join the founding team|Únase al equipo fundador/i }).first().waitFor();
  const read = page.getByRole("button", { name: new RegExp(`:\\s*${roleName}$`) }).first();
  await read.waitFor();
  if ((await read.getAttribute("aria-expanded")) !== "true") await read.click();
  const card = page.getByRole("article", { name: roleName, exact: true }).first();
  await card.waitFor();
  return card;
}

/** Opens one of a role card's tabs by the words on it, and waits for the heading that tab must bring into view. */
async function openCardTab(card, tab, heading) {
  const button = card.getByRole("button", { name: tab }).first();
  await button.click();
  if ((await button.getAttribute("aria-current")) !== "step") throw new Error(`the tab ${tab} did not open`);
  await card.getByRole("heading", { name: heading }).first().waitFor({ state: "visible" });
}

/**
 * A new member's first profile opens on the companion's welcome, a full-screen layer with "Skip for now". It covers the
 * page until it is answered, so a walk that has not come to read it skips it.
 */
async function skipWelcome(page) {
  const skip = page.getByRole("button", { name: /^Skip for now$/ }).first();
  if (await skip.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
    await skip.click();
    await skip.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  }
}

/** Opens one of the profile's tabs (Today, Road, Roles, ...) by the word on it; a tab may carry a count after its word. */
async function openProfileTab(page, name) {
  const tab = page.getByRole("tab", { name: new RegExp(`^${name}\\b`) }).first();
  await tab.click();
  if ((await tab.getAttribute("aria-selected")) !== "true") throw new Error(`the profile's ${name} tab did not open`);
}

async function check(page, label) {
  const box = page.getByLabel(label).first();
  if (await box.count() && await box.isVisible()) await box.check();
}

/**
 * THE APPLICATION (Phase A, 11 Nov 2026): six steps, Get to know us, About
 * you, Your value, The terms, Your first day, Review & submit, and only the
 * step you stand on is shown. Continue judges its step and moves on.
 */
async function stoneNext(page, want) {
  await page.locator("[data-stone-next]").click();
  await page.waitForTimeout(200);
  const now = await page.getAttribute("form[data-open-proposal]", "data-stone-now");
  if (want && now !== want) {
    const said = await alerts(page);
    throw new Error(`held on step "${now}" on the way to "${want}": ${said.join(" | ").slice(0, 240)}`);
  }
}

/**
 * About you comes in three short panes (design G2, M7): You, Your story, Who can
 * speak for you. Continue walks them in turn; the background-check tick is on the
 * last one, ticked once it shows.
 */
async function throughAbout(page, consent, place) {
  let placed = false;
  for (let i = 0; i < 4; i++) {
    const now = await page.getAttribute("form[data-open-proposal]", "data-stone-now");
    if (now !== "about") {
      if (!placed) throw new Error("About you never asked where they live, their years of experience and whether they would live here");
      return;
    }
    // The three questions on Your story (30 Nov 2026), each needed before Continue: two choices and a slider.
    const years = page.getByRole("slider", { name: /Years of experience|Años de experiencia/i });
    if (!placed && (await years.isVisible())) {
      await page.getByText(place.home, { exact: true }).click();
      await years.focus();
      for (let n = 0; n < place.years; n++) await page.keyboard.press("ArrowRight");
      await page.getByText(place.live, { exact: true }).click();
      placed = true;
    }
    await check(page, consent);
    await stoneNext(page);
  }
  const now = await page.getAttribute("form[data-open-proposal]", "data-stone-now");
  if (now === "about") throw new Error(`held on About you: ${(await alerts(page)).join(" | ").slice(0, 240)}`);
}

/** The first value item on Your value: what it brings, how we know it is done, and the season goal it serves. */
async function valueItem(page, what, doneWhen, goal) {
  const list = page.locator("[data-goals-list]");
  await list.locator("[id$=\"-0-title\"]").fill(what);
  await list.locator("[id$=\"-0-done\"]").fill(doneWhen);
  const pick = list.locator('select[id$="-0-serves"]');
  if (await pick.count()) {
    const options = await pick.locator("option").allTextContents();
    const at = options.findIndex((o) => goal.test(o));
    await pick.selectOption({ index: at > 0 ? at : 1 });
  }
}

// ── 1. The neighbour ──────────────────────────────────────────────────────

export async function neighbour(w, ctx) {
  const page = await w.open();
  const email = emailFor("neighbour", w.vp);
  if (ctx.entrance) await throughTheEntrance(w, ctx, { name: "Lucía Mora", route: "/roles/an-old-link-from-the-chat" });
  // An old link to one role: its page says so kindly, with one door to the open roles and the roles open now by name.
  const openRoles = page.getByRole("link", { name: /Ver los roles abiertos|See the open roles/i });
  await w.step("follow an old link to a role that is gone", async () => {
    await w.goto("/roles/an-old-link-from-the-chat");
    await page.getByRole("heading", { level: 1, name: /No encontramos ese rol|We can't find that role/i }).waitFor();
    if ((await openRoles.count()) !== 1) throw new Error("the page of a missing role should offer one door to the open roles");
    for (const name of [/Land Steward/, /Finance Steward/]) await page.getByRole("main").getByRole("link", { name }).first().waitFor();
  });
  await w.look("role-gone", { next: openRoles });
  await w.step("take its door to the open roles", async () => {
    await openRoles.click();
    await page.waitForURL((u) => new URL(u).pathname === "/roles");
    await page.getByRole("button", { name: /:\s*Land Steward$/ }).first().waitFor();
  });
  // An address that was never a page lands on the 404: the night world, one lit door
  // home, inside the first screen on a phone (Phase B, quiet states).
  await w.step("follow a broken link and land off the trail", async () => {
    await w.goto("/a-broken-link-from-the-chat");
    await page.getByRole("heading", { level: 1, name: /Fuera del sendero|Off the trail/i }).waitFor();
  });
  await w.look("off-trail", { next: page.getByRole("link", { name: /Volver a la aldea|Back to the village/i }) });
  await w.step("take the one door home", async () => {
    const home = page.getByRole("link", { name: /Volver a la aldea|Back to the village/i });
    if ((await home.count()) !== 1) throw new Error("the 404 should offer exactly one door home");
    await home.click();
    await page.waitForURL((u) => new URL(u).pathname === "/");
  });
  await w.step("arrive on the roles page", async () => {
    await w.goto("/roles?utm_source=whatsapp");
    await page.locator("main").waitFor();
  });
  await w.look("roles");
  // QA2-02: the founding team leads /roles, and the game's way in sits inside "Other ways to join" as one quiet
  // door, with no "Step one" anywhere on the page (the roots live on /roles/select).
  await w.step("one step one only: the game's door sits inside Other ways to join", async () => {
    await w.goto("/roles");
    await page.locator("[data-founding-team]").waitFor();
    await page.locator("[data-other-ways] [data-game-way] [data-game-door]").waitFor({ state: "attached" });
    if (await page.locator("[data-archetype-step]").count()) throw new Error("a Step one sits on the founding team's page");
  });
  // QA2-01: the founding roles are applied for from their own card, never picked on the game's board.
  await w.step("the game's board leaves the founding roles off", async () => {
    await w.goto("/roles/select");
    await page.locator("[data-founding-elsewhere]").waitFor();
    for (const name of [/Land Steward/, /Finance Steward/]) {
      if (await page.getByRole("heading", { level: 3, name }).count()) throw new Error(`a founding role is on the game's board: ${name}`);
    }
  });
  await w.look("select-founding-line", { next: page.locator("[data-founding-elsewhere] a") });
  await w.step("follow the line back to the founding team", async () => {
    await page.locator("[data-founding-elsewhere] a").click();
    await page.waitForURL((u) => new URL(u).pathname === "/roles");
    const card = await openFoundingCard(page, "Land Steward");
    await card.locator(`[data-apply-role="${ctx.seed.roles.land}"]`).first().waitFor();
    await settle(page);
  });
  await w.look("founding-land", { next: page.locator(`[data-apply-role="${ctx.seed.roles.land}"]`).first() });
  await w.step("open the application", async () => {
    await page.locator(`[data-apply-role="${ctx.seed.roles.land}"]:visible`).first().click();
    await page.locator("form[data-open-proposal]").waitFor();
    await settle(page);
  });
  await w.step("fill the application", async () => {
    // Get to know us: one way ticked; the step never locks.
    await check(page, /Visit the land/i);
    await stoneNext(page, "about");
    await page.fill("#propose-name", "Lucía Mora");
    await page.fill("#propose-email", email);
    await page.fill("#propose-why", "Vivo río arriba y camino la quebrada desde niña.");
    await throughAbout(page, /agree to the background check|acepto la verificación de antecedentes/i, { home: "Vivo cerca", years: 9, live: "Sí, me encantaría" });
    await page.fill("#propose-aim", "Que el agua y la tierra se lean cada luna.");
    await valueItem(page, "Caminar la quebrada con los vecinos", "cuando tengamos el primer mapa del agua", /Clean water all year/);
    await stoneNext(page, "terms");
    const commit = page.locator("#propose-terms-commitment");
    if (await commit.count()) await commit.selectOption({ label: "30%" }).catch(() => {});
    await stoneNext(page, "first");
    const tz = page.getByLabel(/time zone|zona horaria/i).first();
    if (await tz.count()) await tz.fill("America/Costa_Rica").catch(() => {});
    await stoneNext(page, "review");
    await check(page, /I align with the Membership agreement/i);
    await check(page, /confidentiality agreement|acuerdo de confidencialidad/i);
  });
  await w.look("form-filled", { next: page.locator("form[data-open-proposal] button[type=submit]") });
  await w.step("send the application", () => sendOpenForm(page));
  await w.look("sent", { full: false });
  const confirm = await w.step("the confirm email arrives", () => waitForMail(ctx.mail, email, /./));
  await w.step("open the confirm link", async () => {
    await openMailLink(w, linkIn(confirm, /\/propose-a-role\/confirm/));
  });
  await w.look("confirmed");
  await w.step("open the status page", async () => {
    const withStatus = ctx.mail.emails().filter((e) => JSON.stringify(e.body?.to ?? "").includes(email) && /application-status/.test(String(e.body?.text ?? "")));
    if (!withStatus.length) throw new Error("no email carries a status link");
    await openMailLink(w, linkIn(withStatus.pop(), /\/application-status\//));
  });
  await w.look("status");
  return { email };
}

// ── 2. The professional ───────────────────────────────────────────────────

export async function professional(w, ctx) {
  const page = await w.open();
  const email = emailFor("professional", w.vp);
  if (ctx.entrance) await throughTheEntrance(w, ctx, { name: "Ana Whitfield", route: "/steward?utm_source=newsletter&utm_medium=email" });
  await w.step("arrive on the steward page from the newsletter", async () => {
    await w.goto("/steward?utm_source=newsletter&utm_medium=email");
    await page.locator("main").waitFor();
  });
  // The steward page is one flow since 2026-11-11: its one main act is the founding team's invitation.
  await w.look("steward", { next: page.getByRole("link", { name: /Join the founding team/i }) });
  await w.step("tick the first steps the professional has taken", async () => {
    const boxes = page.locator("#first-steps [role=checkbox]");
    if (!(await boxes.count())) throw new Error("the steward page shows no first steps");
    await boxes.first().click();
  });
  await w.step("find a role", async () => {
    const first = page.getByRole("link", { name: /Join the founding team/i }).first();
    if (await first.count()) await first.click();
    else await w.goto("/roles");
    await settle(page);
  });
  await w.look("find-your-role");
  // Phase A: the founding team leads /roles; the professional reads the Finance Steward's card there, tab by tab
  // (since 20 Nov 2026 five tabs: The role, Deliverables, How we co-create, You and compensation, The path in).
  await w.step("read the founding team's Finance Steward card", async () => {
    await w.goto("/roles");
    const card = await openFoundingCard(page, "Finance Steward");
    await openCardTab(card, /^The role$/, /needs from you/i);
    await openCardTab(card, /^Deliverables$/, /Deliverables|count on/i);
    if (!(await card.locator("[data-testid=words-accountabilities] li").count())) throw new Error("the Deliverables tab lists nothing");
    await openCardTab(card, /^How we co-create$/, /Holding (it|this role) well/i);
    await openCardTab(card, /^The path in$/, /chosen/i);
    await openCardTab(card, /^You and compensation$/, /Who we hope for/i);
    await card.locator("[data-testid=pay-split]").first().waitFor();
    await settle(page);
  });
  await w.look("founding-card", { next: page.locator(`[data-apply-role="${ctx.seed.roles.finance}"]`).first(), meets: page.getByRole("button", { name: /Show every piece/i }) });
  // QA2-02: no "Step one" on the founding team's page; the game's door sits inside "Other ways to join".
  await w.step("one step one only: the game's door sits inside Other ways to join", async () => {
    await page.locator("[data-other-ways] [data-game-way] [data-game-door]").waitFor({ state: "attached" });
    if (await page.locator("[data-archetype-step]").count()) throw new Error("a Step one sits on the founding team's page");
    if (await page.getByText(/^Step one$/i).count()) throw new Error("the page still reads Step one");
  });
  // QA2-01: the Finance Steward is not on the game's board; one line points back to the founding team.
  await w.step("the game's board leaves the Finance Steward off", async () => {
    await w.goto("/roles/select");
    await page.locator("[data-founding-elsewhere]").waitFor();
    if (await page.getByRole("button", { name: /Full card for Finance Steward/i }).count()) throw new Error("the Finance Steward is on the game's board");
    if (await page.getByRole("heading", { level: 3, name: /Finance Steward/ }).count()) throw new Error("the Finance Steward is on the game's board");
  });
  await w.look("select-founding-line", { next: page.locator("[data-founding-elsewhere] a") });
  // The role's own page, the address a card's "Copy link" gives: she comes back to it and proposes from there.
  await w.step("come back to the role by its own link", async () => {
    await w.goto("/roles/finance-steward");
    await page.getByRole("heading", { level: 1, name: "Finance Steward" }).waitFor({ state: "attached" });
    await page.getByRole("article", { name: "Finance Steward", exact: true }).first().waitFor();
  });
  await w.look("role-page", { next: page.getByRole("link", { name: /Make a proposal for this role/i }).first() });
  await w.step("open the application", async () => {
    await page.getByRole("link", { name: /Make a proposal for this role/i }).first().click();
    await page.locator("form[data-open-proposal]").waitFor();
    await settle(page);
  });
  await w.step("fill the application with two terms to talk about", async () => {
    await check(page, /community call/i);
    await check(page, /Visit the land/i);
    await stoneNext(page, "about");
    await page.fill("#propose-name", "Ana Whitfield");
    await page.fill("#propose-email", email);
    await page.fill("#propose-why", "Fifteen years keeping the books for cooperatives; I want my craft to hold a living place.");
    await throughAbout(page, /agree to the background check/i, { home: "I'm planning to move nearby", years: 15, live: "Maybe later" });
    await page.fill("#propose-aim", "One set of numbers every member trusts, by the end of the season.");
    await valueItem(page, "Publish the first weekly view of our money", "every circle has read it", /Clear and trusted money/);
    await stoneNext(page, "terms");
    // One row per term (`data-term`), each with an "I accept" / "Let's talk" pair; the allowance and the bonus are
    // the two to talk about, and a note field opens under a row once "Let's talk" is chosen.
    const talk = { allowance: "Could the tools allowance cover my accounting software?", bonus: "I would like to understand how the share is worked out." };
    for (const row of await page.locator("[data-term]").all()) {
      const group = row.locator("[role=radiogroup]");
      if (!(await group.count())) continue;
      const key = await row.getAttribute("data-term");
      if (key in talk) {
        await group.getByLabel(/talk/i).check();
        await row.locator("textarea").fill(talk[key]);
      } else {
        await group.getByLabel(/accept/i).check();
      }
    }
    const commit = page.locator("#propose-terms-commitment");
    if (await commit.count()) await commit.selectOption({ label: "100%" }).catch(() => {});
    await check(page, /I would like a ramp-up/i);
    await stoneNext(page, "first");
    const tz = page.getByLabel(/time zone/i).first();
    if (await tz.count()) await tz.fill("Europe/London").catch(() => {});
    await stoneNext(page, "review");
    await check(page, /I align with the Membership agreement/i);
    await check(page, /confidentiality agreement/i);
  });
  await w.look("form-filled", { next: page.locator("form[data-open-proposal] button[type=submit]") });
  await w.step("send the application", () => sendOpenForm(page));
  await w.look("sent", { full: false });
  const confirm = await w.step("the confirm email arrives", () => waitForMail(ctx.mail, email, /./));
  await w.step("open the confirm link", () => openMailLink(w, linkIn(confirm, /\/propose-a-role\/confirm/)));
  await w.look("confirmed");
  await w.step("open the status page", async () => {
    const withStatus = ctx.mail.emails().filter((e) => JSON.stringify(e.body?.to ?? "").includes(email) && /application-status/.test(String(e.body?.text ?? "")));
    if (!withStatus.length) throw new Error("no email carries a status link");
    await openMailLink(w, linkIn(withStatus.pop(), /\/application-status\//));
  });
  await w.look("status");
  ctx.carry[`professional-${w.vp}`] = { email };
  return { email };
}

// ── 3. The member ─────────────────────────────────────────────────────────

export async function member(w, ctx) {
  const page = await w.open();
  // Phase D: the season's goals are the commons, circles with moss for each goal reached. The seed reaches one.
  // The landing page let the drawing go on 24 Nov 2026 (Home.frontDoor.test.tsx), and the season's own page shows the
  // village's goals to its members, so it is a member who sees it.
  await w.step("see the season's goals as the commons", async () => {
    await w.goto("/season");
    const drawing = page.getByRole("img", { name: /goals as circles/i }).first();
    await drawing.scrollIntoViewIfNeeded();
    if ((await drawing.locator("[data-state=reached]").count()) !== 1) throw new Error("the commons should show one goal reached, with moss");
    if ((await drawing.locator("[data-state=seed]").count()) !== 3) throw new Error("the commons should show three goals still seeds");
  });
  await w.look("season");
  await w.step("open the member's door", async () => {
    await w.goto("/role-proposals/new");
    // B7 (wave 2): with this moon's roles open, the door asks which first; this member plans next season.
    const season = page.locator('[data-door="season"]');
    const questions = page.getByRole("button", { name: /^Start with three questions/i });
    await Promise.race([season.waitFor().catch(() => {}), questions.waitFor().catch(() => {})]);
    if (await season.count()) await season.click();
    await questions.waitFor();
    // Nothing to save and nowhere to go yet: the pinned bar is not drawn until it holds something.
    if (await page.locator("[data-step-bar]").count()) throw new Error("an empty bar hangs under the front door");
  });
  await w.look("door", { next: page.getByRole("button", { name: /^Start with three questions/i }) });
  await w.step("start the questions", async () => {
    await page.getByRole("button", { name: /^Start with three questions/i }).click();
    await settle(page);
  });
  // The bar pinned to the foot of the screen, where a person presses. Every way on from here is a button in it.
  const bar = page.locator("[data-step-bar]");
  let reachedShare = false;
  for (let i = 0; i < 16 && !w.stopped; i++) {
    const done = await w.step(`answer step ${i + 1}`, async () => {
      if (/step=share/.test(page.url())) return true;
      // A person passes over the seasonal goal the first time, as people did: the last step has to say so and lead back.
      const boxes = page.locator("main textarea:visible");
      for (const ta of await boxes.all()) {
        if ((await ta.inputValue()) || (await ta.evaluate((el) => !!el.closest("[data-testid=seasonal-goals]")))) continue;
        await ta.fill("We would bring care to the kitchen and the shared table.").catch(() => {});
      }
      for (const inp of await page.locator("main input[type=text]:visible").all()) if (!(await inp.inputValue())) await inp.fill("Shared meals").catch(() => {});
      const pick = page.locator("main input[type=checkbox]:visible, main input[type=radio]:visible").first();
      if ((await pick.count()) && !(await pick.isChecked())) await pick.check().catch(() => {});
      const sel = page.locator("main select:visible").first();
      if (await sel.count()) await sel.selectOption({ index: 1 }).catch(() => {});
      const next = bar.locator("button:visible").last();
      if (!(await next.count())) throw new Error("no next act on this step");
      if (await next.isDisabled()) throw new Error(`the next act is disabled: ${(await next.innerText()).trim()}`);
      await next.click();
      await settle(page);
      return /step=share/.test(page.url());
    });
    if (i === 0) await w.look("first-step");
    if (done) {
      reachedShare = true;
      break;
    }
  }
  if (!reachedShare && !w.stopped) await w.step("reach the share step", async () => { throw new Error("did not reach the share step in 16 steps"); });
  const goalButton = bar.getByRole("button", { name: /^Add a seasonal goal/i });
  await w.look("share", { next: goalButton });
  /*
   * NOBODY IS STOPPED BY A GREY BUTTON (23 Dec 2026). This walk used to write the goal by opening the season's address
   * itself, which no person does, so the night stayed green while a member met two grey buttons and no way on. Now it
   * has what a person has: what the bar says, the button beside it, the box the button leads to, and the keyboard.
   */
  await w.step("read what is missing, and write the goal where the button leads", async () => {
    await bar.getByText(/Write at least one seasonal goal/i).waitFor();
    for (const b of await page.locator("main button:visible").all()) if (await b.isDisabled()) throw new Error(`a grey button on the last step: ${(await b.innerText()).trim()}`);
    await goalButton.click();
    await page.locator("[data-step=season]").waitFor();
    await settle(page);
    const at = await page.evaluate(() => document.activeElement?.closest("[data-testid=seasonal-goals]") !== null && document.activeElement?.tagName);
    if (at !== "TEXTAREA") throw new Error("the button did not lead to the box where a goal is written");
    await page.keyboard.type("A shared meal every week");
  });
  await w.look("goal", { next: bar.getByRole("button", { name: /^Share and submit/i }) });
  await w.step("submit for next season", async () => {
    await bar.getByRole("button", { name: /^Share and submit/i }).click();
    const submit = bar.getByRole("button", { name: /^Submit for next season/i });
    await submit.waitFor();
    await settle(page);
    await sendIt(submit);
  });
  await w.look("submitted");

  /**
   * SENT, as a person sees it (24 Dec 2026): the heading that says so. No alert and no "Yes, submit it" left on the screen
   * passed as sent before, and both were just as true of a button that stood on "Sending..." for good.
   */
  async function sendIt(submit) {
    await submit.click();
    const yes = page.getByRole("button", { name: /^Yes, submit it/i }).last();
    await yes.waitFor();
    await yes.click();
    const sent = page.locator("[data-just-sent] h1");
    await sent.waitFor().catch(async () => {
      const said = await alerts(page);
      throw new Error(said.length ? `the submit was refused: ${said.join(" | ").slice(0, 200)}` : "nothing says that it was sent");
    });
    if (!(await sent.evaluate((el) => document.activeElement === el))) throw new Error("the focus is not on the words that say it was sent");
  }

  /*
   * SOMEBODY WHO HOLDS A ROLE KEEPS IT AS IT IS (24 Dec 2026): the shortest way through, and nobody walked it at night. The
   * founder gives this member a role by hand, and they carry it on with the season's words the first proposal saved.
   */
  await w.step("hold a role, and keep it as it is for next season", async () => {
    const say = async (method, route, body, token = ctx.seed.founder) => {
      const res = await fetch(ctx.base + route, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(`${method} ${route} answered ${res.status} ${JSON.stringify(json)?.slice(0, 160)}`);
      return json;
    };
    const me = await say("GET", "/api/profile", undefined, w.token);
    const role = await say("POST", "/api/admin/org/roles", { name: `Bell Keeper, ${w.vp}`, circleId: "hearth", seats: 1 });
    await say("POST", `/api/admin/org/roles/${role.id}/holders`, { userId: (me.user ?? me).id });
    await w.goto("/role-proposals/new?season=1");
    await page.getByRole("button", { name: /^Keep my role as it is/i }).click();
    await page.locator("[data-step=season]").waitFor();
    await bar.locator("button:visible").last().click();
    const submit = bar.getByRole("button", { name: /^Submit for next season/i });
    await submit.waitFor();
    await sendIt(submit);
  });
  await w.look("kept");
}

// ── 4. The steward ────────────────────────────────────────────────────────

export async function steward(w, ctx) {
  const page = await w.open();
  /** The terms sit folded under "Cards and terms" on the proposal's page: opened by its own words, as a person would. */
  const openTerms = async () => {
    const terms = page.getByRole("heading", { name: "Terms we offer" });
    if (!(await terms.isVisible())) await page.locator("summary").filter({ hasText: /^\s*Cards and terms/ }).click();
    await terms.waitFor();
  };
  /**
   * After an act, "Where this proposal stands" says what the server says (23 Dec 2026). The panel asks the server itself, so
   * an act made elsewhere on the page has to be told to it. Read here from the same route, and compared word for word.
   */
  const standsTrue = (ref, after) =>
    w.step(`after it is ${after}, the page says where it stands as the server does`, async () => {
      const res = await fetch(`${ctx.base}/api/governance/applications/${ref}/walkthrough`, { headers: { authorization: `Bearer ${ctx.seed.founder}` } });
      const next = String((await res.json()).walkthrough?.track?.next ?? "").trim();
      if (!next) throw new Error("the server says nothing about where it stands");
      const said = () => page.evaluate(() => (document.querySelector("[data-walk-what]")?.textContent ?? "").trim());
      for (let i = 0; i < 20 && (await said()) !== next; i++) await page.waitForTimeout(500);
      if ((await said()) !== next) throw new Error(`the page says "${(await said()).slice(0, 110)}", the server "${next.slice(0, 110)}"`);
    });
  // THE PEOPLE BEFORE THE TOOLS (23 Dec 2026). A founder with ten minutes opens the Gate to see who needs them, and with four
  // people in it not one stood on the first screen of a desktop. Measured here, because only a browser knows.
  const waiting = page.locator("[data-gate-first]").first();
  await w.step("the Gate opens on who waits on the steward, on the first screen", async () => {
    await w.goto("/admin?place=gate&view=board");
    await waiting.waitFor();
    await page.evaluate(() => document.fonts.ready);
    if ((await page.locator("[data-gate-first-up]").getAttribute("data-gate-first-up")) !== "yours") throw new Error("two proposals wait on the steward, and the board says none does");
    const at = await waiting.boundingBox();
    // Whole, above the phone's own foot bar, and right under the board's name with one row of tools between them.
    const foot = await page.evaluate(() => Math.min(innerHeight, ...Array.from(document.querySelectorAll("[data-kit-foot]"), (e) => e.getBoundingClientRect()).filter((r) => r.height > 1).map((r) => r.top)));
    if (at.y + at.height > foot) throw new Error(`the first person ends ${Math.round(at.y + at.height)}px down the page, and the screen ends at ${Math.round(foot)}px`);
    const under = at.y - (await page.locator("#gate-board-title").boundingBox()).y;
    if (under > 130) throw new Error(`the first person stands ${Math.round(under)}px under the board's name, and 130px is the most`);
  });
  await w.look("gate", { next: waiting, journey: false });
  // Somebody from outside: a member's proposal opens on its own page. An act opens where it is done, the part of the page its
  // address names; somebody to read opens at the top, on the person. Either way what to press, or the way to it, is on the
  // screen and nothing covers it: the buttons, "Your next step", or the head of the decision beside the person.
  const TO_PRESS = "[data-review-invite], [data-gate-your-step-link], #op-decide-panel";
  await w.step("a press on the first person from outside opens their proposal with what to do in reach", async () => {
    await page.locator('[data-gate-first^="op-"]').first().click();
    await page.waitForFunction(() => location.search.includes("view=application"));
    const parts = (await page.evaluate(() => location.hash)) || TO_PRESS;
    await page.locator(parts).first().waitFor();
    // The page lands on the part its address names, and again as it grows.
    await page.waitForTimeout(2_500);
    const seen = await page.evaluate((s) => Array.from(document.querySelectorAll(s), (el) => {
      const r = el.getBoundingClientRect();
      const over = document.elementFromPoint(r.left + r.width / 2, r.top + 4);
      return { at: Math.round(r.top), clear: r.height > 1 && !!over && el.contains(over), over: over?.closest("header, nav, section")?.id || over?.tagName || "nothing" };
    }), parts);
    if (!seen.some((x) => x.clear)) throw new Error(`nothing to press is on the screen: ${seen.map((x) => `${x.at}px under ${x.over}`).join(", ") || "none of it is on the page"}`);
  });
  await w.look("gate-application", { next: page.locator(TO_PRESS).first(), journey: false });
  const applicant = ctx.carry[`professional-${w.vp}`]?.email;
  let id;
  await w.step("find the professional's proposal", async () => {
    if (!applicant) throw new Error("persona 2 did not send a proposal at this width");
    const res = await fetch(`${ctx.base}/api/admin/open-proposals`, { headers: { authorization: `Bearer ${ctx.seed.founder}` } });
    const json = await res.json();
    id = (json.proposals ?? []).find((p) => p.email === applicant)?.id;
    if (!id) throw new Error("the proposal is not in the steward's list");
    await w.goto(`/open-proposals/${id}`);
    await page.getByRole("heading", { level: 1, name: /Finance Steward/ }).waitFor();
    await openTerms();
  });
  await w.look("reads");
  // Our review comes first (Phase A). The Finance Steward names no conversations, so the steward's yes sends the proposal
  // straight to the circle, and one letter says so. Two went until 23 Dec 2026, and they contradicted each other.
  await w.step("invite to the conversations", async () => {
    const invite = page.locator("[data-review-invite]");
    await invite.scrollIntoViewIfNeeded();
    await invite.click();
    // It waits ten seconds with an Undo beside it, as every letter pressed on this page does (23 Dec 2026).
    await page.getByRole("button", { name: /^Undo/i }).first().waitFor();
    await page.waitForFunction(() => !!document.querySelector("[data-decision-said]")?.innerText.trim(), null, { timeout: 25_000 });
    // The page's answer to the click, and nothing else on it (the open-talks warning is an alert of its own).
    const said = (await page.locator("[data-decision-said]").innerText().catch(() => "")).trim();
    if (!/^Sent to the circle/.test(said)) throw new Error(`our review's yes not answered as sent to the circle: ${said.slice(0, 200)}`);
  });
  await standsTrue(id, "invited");
  await w.look("invited");
  await w.step("the applicant hears the circle has it, in one letter", async () => {
    await waitForMail(ctx.mail, applicant, /Your proposal is with/i);
    if (await waitForMail(ctx.mail, applicant, /invitation to talk/i, 2_000).catch(() => null)) throw new Error("a second letter invited them to talk, while the first says the circle has their proposal");
  });
  await w.step("offer different terms", async () => {
    await openTerms();
    await page.locator("[data-term-row=allowance] textarea").fill("A tools allowance each moon that covers accounting software, agreed ahead of time.");
    await page.locator("[data-term-row=bonus] textarea").fill("A share of the moon's value when its goals are met; we walk you through it in our first conversation.");
    await page.getByRole("button", { name: /Save revision 1/i }).first().click();
    await page.getByText("Saved. We told the applicant.").first().waitFor();
  });
  await w.look("counter-offer", { next: page.getByRole("button", { name: /Accept the proposal/i }) });
  await w.step("the applicant hears the terms changed", () => waitForMail(ctx.mail, applicant, /We've suggested some changes/i));
  await w.step("accept the proposal", async () => {
    // What is left is named on the page, each with its own tick: a step the proposal has not been through, terms still
    // being talked about, and, for a second width whose places the first took, a place or a limit already full.
    // Whatever it asks for is ticked, by the box they stand in and not by their words.
    for (const box of await page.locator("[data-settle-first] input[type=checkbox]").all()) await box.check();
    const accept = page.getByRole("button", { name: /^Accept the proposal/i }).first();
    await accept.scrollIntoViewIfNeeded();
    if (await accept.isDisabled()) throw new Error("the page still holds Accept back after every tick it asked for");
    const wasSaid = (await page.locator("[data-decision-said]").innerText().catch(() => "")).trim();
    await accept.click();
    // The press waits ten seconds with an Undo beside it (11 Dec 2026), and leaving the page would drop it: she stays,
    // and the page must say it was accepted before she goes on.
    await page.getByRole("button", { name: /^Undo/i }).first().waitFor();
    const answer = page.locator("[data-decision-said]").filter({ hasText: /\S/ });
    // The line of the press before this one stands until this one is answered.
    await page.waitForFunction((was) => { const now = document.querySelector("[data-decision-said]")?.innerText.trim() ?? ""; return now !== "" && now !== was; }, wasSaid, { timeout: 25_000 });
    const said = (await answer.innerText()).trim();
    if (!/^Accepted/.test(said)) throw new Error(`not answered as accepted: ${said.slice(0, 200)}`);
  });
  await standsTrue(id, "accepted");
  await w.look("accepted");
  await w.step("the applicant is invited", () => waitForMail(ctx.mail, applicant, /said yes to your proposal|accepted your proposal/i));
  // The neighbour's application, answered with the not-invited letter: warm, never personal.
  const neighbour = emailFor("neighbour", w.vp);
  let nid;
  await w.step("find the neighbour's application", async () => {
    const res = await fetch(`${ctx.base}/api/admin/open-proposals`, { headers: { authorization: `Bearer ${ctx.seed.founder}` } });
    nid = ((await res.json()).proposals ?? []).find((p) => p.email === neighbour)?.id;
    if (!nid) throw new Error("the neighbour's application is not waiting");
    await w.goto(`/open-proposals/${nid}`);
    await page.locator("[data-our-review]").waitFor();
  });
  await w.look("our-review", { next: page.locator("[data-review-invite]") });
  await w.step("send the not-invited letter", async () => {
    await page.locator("[data-review-not-invite]").click();
    await page.getByRole("button", { name: /Yes, send the letter/i }).click();
    // It waits ten seconds with an Undo beside it, as every letter that ends an application does (23 Dec 2026).
    await page.getByRole("button", { name: /^Undo/i }).first().waitFor();
    await page.waitForFunction(() => !!document.querySelector("[data-decision-said]")?.innerText.trim(), null, { timeout: 25_000 });
    const said = (await page.locator("[data-decision-said]").innerText()).trim();
    if (!/not-invited letter went|Recorded as not invited/.test(said)) throw new Error(`not answered as not invited: ${said.slice(0, 200)}`);
  });
  await standsTrue(nid, "not invited");
  await w.look("not-invited");
  await w.step("the neighbour receives the not-invited letter", () => waitForMail(ctx.mail, neighbour, /Gracias por su propuesta|Thank you for your proposal/i));
}

// ── 5. The holder's first hour ────────────────────────────────────────────

export async function holder(w, ctx) {
  const page = await w.open();
  const email = ctx.carry[`professional-${w.vp}`]?.email;
  const password = "RehearsalHolder123!";
  await w.step("open the invitation", async () => {
    if (!email) throw new Error("persona 2 did not send a proposal at this width");
    const invite = await waitForMail(ctx.mail, email, /said yes to your proposal|accepted your proposal/i);
    await openMailLink(w, linkIn(invite, /\/register/));
    await page.locator("input[type=password]").first().waitFor();
  });
  await w.look("register", { next: page.locator("main button[type=submit]").first() });
  await w.step("make the account", async () => {
    const pw = page.locator("input[type=password]");
    for (let i = 0; i < (await pw.count()); i++) await pw.nth(i).fill(password);
    const boxes = page.locator("main input[type=checkbox]");
    for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).check().catch(() => {});
    await page.locator("main button[type=submit]").first().click();
    await page.waitForURL((u) => !/\/register/.test(u.pathname), { timeout: 15_000 });
    await settle(page, 1500);
  });
  await w.look("landing");
  // Presses Align on the page she is on, confirms it is her when asked, and reads that it was kept.
  const alignHere = async () => {
    const align = page.getByRole("button", { name: /^Align$/ }).locator("visible=true").first();
    await align.waitFor();
    const kept = page.locator("[data-aligned]:visible");
    const before = await kept.count();
    await align.click();
    const pw = page.locator("[data-reconfirm] input[type=password]:visible").first();
    if (await pw.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
      await pw.fill(password);
      await page.getByRole("button", { name: /Confirm it is you/i }).first().click();
    }
    // Kept: the button gives way to the day she aligned, or its card leaves the list of what waits.
    for (let n = 0; n < 40; n++) {
      if ((await kept.count()) > before || !(await align.isVisible().catch(() => false))) return;
      await page.waitForTimeout(250);
    }
    throw new Error(`the page does not say they aligned: ${(await alerts(page)).join(" | ").slice(0, 200)}`);
  };
  // The profile's one next step says what the role waits for ("Your next step"), and its button leads to it.
  const nextStep = page.locator("[data-next-act]:visible").first();
  await w.step("open the confidentiality agreement", async () => {
    await w.goto("/profile");
    await skipWelcome(page);
    await nextStep.filter({ hasText: /Read and align/i }).click();
    await page.getByRole("heading", { name: /confidentiality/i }).locator("visible=true").first().waitFor();
  });
  // The Road before her role starts: the act that opens the agreement, and the door a path with no role yet still offers.
  await w.look("agreement", { next: nextStep, meets: page.getByRole("link", { name: /The roles this village names/i }) });
  await w.step("align with confidentiality", async () => {
    await alignHere();
    // The step she just took is not asked for again: the same page moves on without a reload.
    await page.waitForFunction(() => {
      const step = document.getElementById("your-path-h");
      return step && step.offsetParent && !/confidentiality/i.test(step.innerText);
    }, null, { timeout: 10_000 });
  });
  // Her role starts with that agreement and lands on the page she is on. Nothing is reloaded here: the headline said the
  // role had taken root while the rest of the page said "No role yet", and its button led nowhere (23 Dec 2026).
  await w.step("the role lands on the open page, and its terms are the one thing left to do", async () => {
    await page.getByText("Your role has taken root.").locator("visible=true").first().waitFor();
    const roles = page.getByRole("tab", { name: /^Roles/ });
    for (let n = 0; n < 40 && !/1/.test(await roles.innerText()); n++) await page.waitForTimeout(250);
    if (!/1/.test(await roles.innerText())) throw new Error(`the Roles tab reads "${(await roles.innerText()).trim()}" with the role started`);
    const since = page.locator("[data-seat-days]:visible").first();
    await since.waitFor();
    if (!/^Held since \d/.test((await since.innerText()).trim())) throw new Error(`the role is dated "${(await since.innerText()).trim()}"`);
    for (const stale of ["No role yet", "No roles held yet"]) {
      if (await page.getByText(stale).locator("visible=true").count()) throw new Error(`the page still says "${stale}"`);
    }
    // Where she stands is one stage, and nothing is ticked that she has not done.
    const stands = page.locator("[data-stage-now]:visible").first();
    if ((await stands.getAttribute("data-stage-now")) !== "role-holder") throw new Error(`the page says she stands at ${await stands.getAttribute("data-stage-now")}`);
    if (await page.locator("section", { has: stands }).locator("li, svg").count()) throw new Error("the page ticks stages she has not walked");
    // This village starts a role before its terms are aligned with. They are named once, as her step, and by nothing beside it.
    const step = (await page.locator("#your-path-h").innerText()).trim();
    if (step !== "Align with your role's terms") throw new Error(`her step reads "${step}" while her role's terms wait`);
    if (await page.locator("[data-your-path] [data-your-move]").count()) throw new Error("the card names a second move beside her step");
  });
  await w.look("aligned", { meets: page.locator('[data-first-fourteen] button[data-day="1"]') });
  await w.step("align with the terms", async () => {
    // Her role's terms wait on her in the quest log on Today, by name, and the log never says nothing waits.
    await w.goto("/profile");
    const terms = page.getByRole("link", { name: /Align with Terms for Finance Steward/i }).locator("visible=true").first();
    await terms.waitFor();
    if (await page.getByRole("heading", { name: /^Nothing (else )?waits on you$/ }).count()) throw new Error("the quest log says nothing waits while the terms do");
    await terms.click();
    await settle(page);
    await alignHere();
    if (!(await page.getByText(/You aligned on/i).count())) throw new Error("the terms page does not say they aligned");
  });
  await w.step("nothing waits before the role starts", async () => {
    // Asked of the server as the holder, so a click that only looked done cannot pass.
    const token = await page.evaluate(() => localStorage.getItem("village-auth-token"));
    const res = await fetch(`${ctx.base}/api/profile/role-start-steps`, { headers: { authorization: `Bearer ${token}` } });
    const body = await res.json();
    const left = (body.waiting ?? []).flatMap((a) => a.steps.map((s) => s.step?.kind ?? s.step?.key ?? JSON.stringify(s.step)));
    if (left.length) throw new Error(`still waiting on: ${left.join(", ").slice(0, 200)}`);
  });
  // ONE ANSWER TO "WHAT DO I DO TODAY" (23 Dec 2026). Today, the Road and the strip under every header named three different
  // steps, and four day counts ran at once: day 61 of 121, 15 of 29, 1 of 16 and 1 of 14.
  const WELCOME = "A welcome from the Welcome Steward";
  await w.step("read on Today what the day holds, and nothing that counts another day", async () => {
    await w.goto("/profile");
    await settle(page, 1500);
    const card = page.locator("[data-next-on-road]:visible").first();
    const said = (await card.innerText()).replace(/\s+/g, " ");
    if ((await card.getByRole("heading").innerText()).trim() !== WELCOME) throw new Error(`Today names "${said.slice(0, 160)}"`);
    if (!/With \w+ today, day 1 of our first 14 days\. Then, by \w+: A conversation about the tools/.test(said)) throw new Error(`Today does not say who, when and what comes after: ${said.slice(0, 240)}`);
    await page.getByRole("heading", { name: "Nothing else waits on you" }).waitFor();
    const counted = (await page.locator("main").innerText()).match(/Day \d+ of (?!14\b)\d+|begins in \d+ days/);
    if (counted) throw new Error(`Today counts other days as well: "${counted[0]}"`);
  });
  await w.look("profile", { meets: page.locator("[data-sheet-search] p").getByRole("button") });
  // The moon garden (Phase C, lane C2): My moon opens on this moon as a golden
  // spiral of days with its four chapters and one bed per role, and the board
  // draws no ring or percent.
  await w.step("see this moon on a spiral, with a bed for the role", async () => {
    await openProfileTab(page, "Roles");
    const header = page.locator("[data-testid=moon-garden-header]");
    await header.waitFor({ timeout: 15_000 });
    await header.scrollIntoViewIfNeeded();
    const days = await page.locator("[data-testid=moon-spiral] [data-day]").count();
    if (days < 28 || days > 31) throw new Error(`the spiral draws ${days} days`);
    if (!(await page.locator("[data-testid=moon-chapter]").innerText()).trim()) throw new Error("the moon board names no chapter");
    if (!(await page.locator("[data-testid=role-bed]").count())) throw new Error("the role has no garden bed");
    // The spiral and the beds themselves (a role card's own words may carry a percent, such as a commitment).
    const drawn = [await header.innerText(), ...(await page.locator("[data-testid=role-bed]").allInnerTexts())].join(" ").replace(/\s+/g, " ");
    const band = drawn.match(/Task score|Role coverage|\d+%/);
    if (band) throw new Error(`the moon garden shows a score: "${band[0]}"`);
    if (await page.getByText("Task score", { exact: true }).count()) throw new Error("the moon board still draws the task score rings");
    // In her first days it is the moon, what she looks after and the day her recap opens. The rest waits in one fold.
    const opens = (await page.locator("[data-testid=first-recap]").innerText()).trim();
    if (!/^Your first recap opens on \d{1,2} \w+\.$/.test(opens)) throw new Error(`the moon board says "${opens}"`);
    for (const later of ["Invoice", "Role audit", "Next moon's goals", "Gather"]) {
      if (await page.getByRole("heading", { name: later, exact: true }).locator("visible=true").count()) throw new Error(`"${later}" is drawn an hour after she joined`);
    }
    const page1 = (await page.locator("#roles").innerText()).replace(/\s+/g, " ");
    const early = page1.match(/\d of 4 ready|parts of your card are not written|Day \d+ of \d+/i);
    if (early) throw new Error(`the Roles tab still tells her "${early[0]}"`);
    if (!/Your buddy is /.test(page1)) throw new Error("the Roles tab does not name her buddy");
    await page.locator("[data-testid=whole-moon] > summary").click();
    await page.getByRole("heading", { name: "Invoice", exact: true }).waitFor();
    await page.locator("[data-testid=whole-moon] > summary").click();
  });
  // What she reads about her role an hour in: her own words and the role's, no small print, and no heading over nothing.
  await w.step("her role says what she looks after, and nothing she did not agree", async () => {
    const duties = (await page.locator("[data-testid=coverage-role] li > p:first-child").allInnerTexts()).map((x) => x.trim());
    if (!duties.some((x) => /^Publish the first weekly view of our money/.test(x))) throw new Error(`her goal is not among what she looks after: ${duties.join(" | ").slice(0, 240)}`);
    const print = duties.find((x) => /^(Commitment:|Time zone:|Usual times:|Earliest start:|Wants to talk|Accepts the terms|Serves the season goal|Goal:|I'll move:|Allowance:|Bonus:|Finance Steward$)/.test(x));
    if (print) throw new Error(`her application's small print is listed as a duty: "${print}"`);
    const card = page.locator("article.pc-rolecard").first();
    await card.waitFor();
    const bare = await card.locator(".pc-box, .pc-why").evaluateAll((boxes) =>
      boxes
        .filter((b) => {
          const copy = b.cloneNode(true);
          copy.querySelectorAll(".pc-eyebrow").forEach((e) => e.remove());
          return !copy.textContent.trim();
        })
        .map((b) => b.textContent.trim()),
    );
    if (bare.length) throw new Error(`parts of her card are a heading over nothing: ${bare.join(", ")}`);
    if (await page.getByRole("link", { name: "Answer them in Waiting on you" }).count()) throw new Error("her card says tensions wait for her on her first day");
    // Handing the role over is not what she does today: one quiet line, which opens when she presses it.
    const over = card.locator("details[data-role-handover]");
    const line = (await over.locator("summary").innerText()).trim();
    if (!/^Ready to hand over: \d of 4$/.test(line)) throw new Error(`handing her role over reads "${line}"`);
    if (await over.locator("li").locator("visible=true").count()) throw new Error("what is missing for handing her role over stands open an hour after she joined");
    await over.locator("summary").click();
    await over.getByText("Card complete").waitFor();
    await over.locator("summary").click();
    const give = (await page.locator("[data-commitment-field]").innerText()).replace(/\s+/g, " ");
    if (!/100% .*From your agreement/.test(give)) throw new Error(`how much she gives does not start from what was agreed: ${give.slice(0, 240)}`);
  });
  await w.look("moon-garden");
  // The prune (11 Nov 2026): a profile wears no rung and keeps no totals beside a name.
  await w.step("the profile shows no rung, no ladder count and no stat row", async () => {
    const text = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    const rank = text.match(/Stage \d+|Stage reached|Powers open|Quests done|Paths walked/);
    if (rank) throw new Error(`the profile still ranks a person: "${rank[0]}"`);
  });
  // Phase B: the profile's Road shows someone newly seated our first 14 days as a strip
  // of days (and no week strip beside it; it moved from Today with the tabs, 8 Dec 2026). The welcome, which waits on the
  // Welcome Steward, is named next; a day opens its own steps.
  await w.step("see our first 14 days on the profile's Road", async () => {
    await openProfileTab(page, "Road");
    const strip = page.locator("[data-first-fourteen]").first();
    await strip.waitFor({ timeout: 15_000 });
    await strip.scrollIntoViewIfNeeded();
    const next = await strip.locator("[data-next-step]").getAttribute("data-next-step");
    if (next !== "welcome") throw new Error(`the next step reads ${next}, not the welcome`);
    const head = (await page.locator("#your-path-h").innerText()).trim();
    if (head !== WELCOME) throw new Error(`the path card names "${head}" and the strip of days the welcome`);
    await nextStep.filter({ hasText: /Open our first days/i }).click();
    await page.waitForFunction(() => {
      const top = document.getElementById("onboarding")?.getBoundingClientRect().top;
      return top !== undefined && top > -10 && top < window.innerHeight / 2;
    }, null, { timeout: 12_000 });
    if (await page.locator("[data-week-strip]").count()) throw new Error("the week strip shows beside the first 14 days");
    await strip.locator('button[data-day="3"]').click();
    if ((await strip.locator("[data-chosen-day]").getAttribute("data-chosen-day")) !== "3") throw new Error("day 3 did not open");
    if (!(await strip.locator('[data-step="technical-operations-conversation"]').count())) throw new Error("day 3 does not hold the Technical Operations conversation");
  });
  await w.look("first-fourteen");
  // The five archetypes as roots (11 Nov 2026): a new holder picks the roots
  // they grow from, and the quests board shows what grows from them first,
  // with one switch to see everything.
  await w.step("pick a root on the characters page", async () => {
    await w.goto("/profile/characters");
    await settle(page, 1500);
    await page.getByRole("button", { name: /Grow from this root|Save this look/ }).first().click();
    await page.waitForTimeout(1500);
    if (!(await page.getByRole("heading", { name: "Your roots" }).count())) throw new Error("the page does not show the roots just picked");
  });
  await w.look("roots");
  await w.step("see the quests that grow from those roots, and switch to all", async () => {
    await w.goto("/quests");
    await settle(page, 1500);
    const sw = page.getByRole("switch", { name: "Show only what matches my roots" });
    if ((await sw.getAttribute("aria-checked")) !== "true") throw new Error("the roots filter is not on by default once a root is picked");
    await sw.click();
    if ((await sw.getAttribute("aria-checked")) !== "false") throw new Error("the roots filter did not turn off");
    await sw.click();
  });
  await w.look("quests-by-roots");
  // The open work board (Phase C, decision 5): a plain list grouped by
  // circle, each card naming the season goal it grows with a small status
  // mark, and a goal filter that reads back the village's count of open
  // quests for that goal (the commons links here as /quests?goal=<id>). The
  // starter quests are examples, which never lead and never count, so the
  // "Fits you" card and the count are the board's own tests' to prove.
  await w.step("filter the open work by a season goal", async () => {
    await page.getByRole("heading", { name: "Quests", exact: true }).waitFor();
    if (!(await page.locator("[data-circle-group]").count())) throw new Error("the open work is not grouped by circle");
    if (!(await page.locator("article [data-status]").count())) throw new Error("the cards carry no status mark");
    const goal = page.locator("[data-goal-filter]:not([data-goal-filter=All])").first();
    await goal.click();
    await page.locator("[data-goal-thread]").waitFor();
    const cards = await page.locator("[data-circle-group] article").count();
    const growing = await page.locator("[data-circle-group] article [data-goal]").count();
    if (!cards || cards !== growing) throw new Error(`the goal filter shows ${cards} cards, ${growing} of them growing that goal`);
  });
  await w.look("open-work-goal");
  // Two training pages (the lead, 11 Nov 2026): /training chooses, and each
  // path has its own page with its own words. A holder takes the steward one
  // and marks a lesson done; the record is the server's, so it is read back.
  const doors = page.getByRole("navigation", { name: "Training pages" });
  await w.step("open the training chooser", async () => {
    await w.goto("/training");
    await doors.waitFor();
    // The strip under every header says the same step, and all of it: it used to stop at "Next in Our first 14 days: A con...".
    const strip = page.locator("[data-root-line]").first();
    const said = (await strip.innerText()).replace(/\s+/g, " ");
    if (!said.includes(WELCOME)) throw new Error(`the strip says "${said.slice(0, 160)}"`);
    const cut = await strip.locator("[data-root-phone]:visible").evaluateAll((els) =>
      els.some((el) => [...el.querySelectorAll("*")].some((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).textOverflow === "ellipsis")),
    );
    if (cut) throw new Error("the strip cuts her step off");
  });
  await w.look("training-chooser", { next: doors.locator('a[href="/training/steward"]') });
  await w.step("choose the steward training", async () => {
    await doors.locator('a[href="/training/steward"]').click();
    await page.waitForURL((u) => u.pathname === "/training/steward", { timeout: 15_000 });
    await settle(page, 1500);
  });
  await w.step("mark the first lesson done", async () => {
    await page.getByRole("button", { name: /Mark as done/ }).first().click();
    await page.getByText("Marked done.").waitFor({ timeout: 10_000 });
    const token = await page.evaluate(() => localStorage.getItem("village-auth-token"));
    const res = await fetch(`${ctx.base}/api/game/training/completed`, { headers: { authorization: `Bearer ${token}` } });
    const body = await res.json();
    if (!Array.isArray(body.completed) || body.completed.length !== 1) throw new Error(`the server holds ${JSON.stringify(body.completed)} after one lesson`);
  });
  await w.look("training-steward", { meets: page.getByRole("navigation", { name: /Breadcrumb/i }).getByRole("link") });
  await w.step("the resident training reads the same record", async () => {
    await w.goto("/training/resident");
    await page.getByText(/^1 of \d+ lessons done$/).waitFor({ timeout: 10_000 });
  });
  await w.look("training-resident");
  // The living map (Phase D, D2): her light on the map is off until she
  // chooses it, on her own settings; then the circles map glows as hearths
  // joined by threads, with today's card naming circles and never people.
  await w.step("find her light on the map off, and turn it on", async () => {
    await w.goto("/profile#map-light");
    const box = page.getByRole("checkbox", { name: "Show my light on the map" });
    await box.waitFor();
    if (await box.isChecked()) throw new Error("a new member's light on the map should be off until they choose it");
    await box.scrollIntoViewIfNeeded();
    // A click, then wait: the switch follows the server's answer, so it turns
    // on only once the save lands (check() wants the state to change at once).
    await box.click();
    await page.waitForFunction(
      () => (document.querySelector("[data-map-light-setting] input[type=checkbox]"))?.checked === true,
      null,
      { timeout: 10_000 },
    );
    // Asked of the server as the holder, so a switch that only looked on cannot pass.
    const token = await page.evaluate(() => localStorage.getItem("village-auth-token"));
    for (let i = 0; i < 10; i++) {
      const res = await fetch(`${ctx.base}/api/map/my-light`, { headers: { authorization: `Bearer ${token}` } });
      if ((await res.json()).on === true) return;
      await page.waitForTimeout(300);
    }
    throw new Error("the server does not say her light is on");
  });
  await w.look("map-light", { journey: false, full: false });
  await w.step("open the circles map and read today", async () => {
    await w.goto("/map/circles");
    await page.locator("[data-hearths]").first().waitFor({ state: "attached" });
    const card = page.locator("[data-today-on-map]:visible").first();
    await card.waitFor();
    if ((await card.locator("[data-my-light]").getAttribute("data-my-light")) !== "on") throw new Error("today's card does not say her light is on");
  });
  await w.look("living-map", { journey: false });
}

// ── 6. The reviewer ───────────────────────────────────────────────────────

/**
 * The founder on the review page (/admin/proposals): an agent's batch of three proposed changes waits; the founder
 * reads each beside what is live, edits the role's aim in place (saved as a draft), selects the batch and accepts it.
 */
export async function reviewer(w, ctx) {
  const auth = { authorization: `Bearer ${ctx.seed.founder}`, "content-type": "application/json" };
  const call = async (method, route, body) => {
    const res = await fetch(`${ctx.base}${route}`, { method, headers: auth, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  // Each width proposes its own headline: words the first width already put live are held (`already_live`), never filed.
  const headline = w.vp === "phone" ? "A village held by the people who live in it" : "A village its own people hold and tend";
  let ids = [];
  await w.step("an agent proposes a batch of three", async () => {
    const minted = await call("POST", "/api/agent/tokens", { name: `review ${w.vp}`, scopes: ["admin"] });
    if (minted.status !== 200) throw new Error(`no agent token: ${JSON.stringify(minted.json).slice(0, 200)}`);
    const res = await fetch(`${ctx.base}/api/agent/v1/mcp`, {
      method: "POST",
      headers: { authorization: `Bearer ${minted.json.token}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "propose_changes",
          arguments: {
            batch: "Phase A content",
            items: [
              { kind: "page_content", target: { section: "page-home" }, body: { hero: { headline } }, summary: "Reword the homepage headline so it says who holds the village." },
              { kind: "role_card", target: { roleId: ctx.seed.roles.finance }, body: { words: { aim: "Our money is clear, trusted and shown every moon." } }, summary: "Give the Finance Steward card an aim that says the books are shown each moon." },
              { kind: "faq_add", target: { pathway: "steward" }, body: { question: "How long does a first reply take?", answer: "We reply within a week, and the status page always says where your proposal stands." }, summary: "Add an FAQ for stewards on how long a first reply takes." },
            ],
          },
        },
      }),
    });
    const out = (await res.json()).result;
    if (out?.isError) throw new Error(`the proposal was refused: ${JSON.stringify(out.structuredContent).slice(0, 240)}`);
    ids = out.structuredContent.ids;
    if (ids?.length !== 3) throw new Error(`three changes were proposed and ${ids?.length ?? 0} wait: ${JSON.stringify(out.structuredContent.held ?? []).slice(0, 200)}`);
  });
  const page = await w.open();
  await w.step("open the review page", async () => {
    await w.goto("/admin/proposals");
    // A batch folds to one line per change while another is waiting above it; a press on a row opens them all.
    const card = page.locator(`[data-proposal="${ids[1]}"]`);
    const row = page.getByTestId(`row-${ids[1]}`);
    await card.or(row).first().waitFor();
    if (!(await card.count())) await row.click();
    await card.waitFor();
  });
  await w.look("review", { next: page.getByTestId("batch-accept-all").first() });
  const edited = w.vp === "phone" ? "Our money is clear and trusted, and the books are open to every member each moon." : "Our money is clear and trusted, and every member can read the books, in plain words, each moon.";
  await w.step("edit the role's aim in place", async () => {
    // The words open behind the card's "Edit words" button (aria-expanded), and save as they are typed.
    const toggle = page.getByTestId(`edit-${ids[1]}`);
    await toggle.scrollIntoViewIfNeeded();
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    const box = page.locator(`[data-proposal="${ids[1]}"] [data-field="words.aim"] textarea`);
    await box.scrollIntoViewIfNeeded();
    await box.fill(edited);
    await page.getByText(/Edits saved/).first().waitFor({ timeout: 8000 });
    const back = await call("GET", "/api/admin/proposals");
    const draft = back.json?.changes?.find((c) => c.id === ids[1])?.draft;
    if (draft?.words?.aim !== edited) throw new Error("the edit was not saved on the server");
  });
  await w.look("edited");
  await w.step("accept the batch", async () => {
    // Accept all, asked once on the batch's own card, which is the one holding this role card's change.
    const batch = page.locator("article").filter({ has: page.locator(`[data-proposal="${ids[1]}"]`) }).first();
    const acceptAll = batch.getByTestId("batch-accept-all");
    await acceptAll.scrollIntoViewIfNeeded();
    await acceptAll.click();
    await batch.getByTestId("batch-confirm-yes").click();
    await page.getByTestId("accept-outcome").waitFor({ timeout: 15_000 });
    const said = (await page.getByTestId("accept-outcome").innerText()).trim();
    if (!/^3 accepted/.test(said)) throw new Error(`not all three landed: ${said.slice(0, 240)}`);
  });
  await w.look("accepted");
  await w.step("the role card says what was accepted", async () => {
    const card = await call("GET", `/api/org/role-edit/${ctx.seed.roles.finance}`);
    if (card.json?.state?.words?.aim !== edited) throw new Error(`the card reads: ${card.json?.state?.words?.aim}`);
    const lessons = await call("GET", "/api/admin/proposals/lessons");
    if (!JSON.stringify(lessons.json).includes(edited)) throw new Error("the lessons do not show the edit");
  });
}

export const PERSONAS = [
  { id: "neighbour", run: neighbour, locale: "es-CR", member: null },
  { id: "professional", run: professional, locale: "en-GB", member: null },
  { id: "member", run: member, locale: "en-GB", member: (seed, vp) => (vp === "phone" ? seed.memberPhone : seed.memberDesktop) },
  { id: "steward", run: steward, locale: "en-GB", member: (seed) => seed.founder },
  { id: "holder", run: holder, locale: "en-GB", member: null },
  { id: "reviewer", run: reviewer, locale: "en-GB", member: (seed) => seed.founder },
  // Last at its width: it turns the entrance on for itself and leaves the village as it found it.
  { id: "stranger", run: stranger, locale: "es-CR", member: null, width: "phone" },
];

export { PEOPLE };
