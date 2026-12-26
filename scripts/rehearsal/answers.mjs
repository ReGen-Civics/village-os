/**
 * WHAT THE PAGE ANSWERS IS WHERE THE PERSON IS LOOKING (23 Dec 2026).
 *
 * Somebody presses a button that sends something: a proposal, a letter, a form, a yes. What the page then says about it
 * has to be on their screen without scrolling. Our pictures are of the whole page, so they show the answer wherever it
 * stands; a person sees one screen of it. So after every act that sends something, the walk asks the page what it has
 * drawn since the press, and whether the beginning of any of it is on the screen.
 *
 * REPORTED, NOT FAILING, until what it finds has been looked at.
 *
 * What counts: a press of a button (a tick or a link sends nothing of its own) followed by a request that writes. What
 * was drawn since: the pieces of the page added or reworded after that press, each judged by its first line of words,
 * because a long piece that begins above the screen has its news up there. A page that loaded afresh stands at its top
 * and says nothing here.
 */

/** Runs in every page before its own scripts: remembers the last press of a button and everything drawn after it. */
export function watchForAnswers() {
  const seen = (window.__sinceThePress = { pressed: false, drawn: new Set() });
  const press = (e) => {
    if (!e.target?.closest?.("button, [type=submit], [role=button]")) return;
    seen.pressed = true;
    seen.drawn.clear();
  };
  addEventListener("click", press, true);
  addEventListener("submit", () => (seen.pressed = true), true);
  new MutationObserver((list) => {
    if (!seen.pressed) return;
    for (const m of list) for (const n of m.type === "characterData" ? [m.target] : m.addedNodes) seen.drawn.add(n);
  }).observe(document, { childList: true, subtree: true, characterData: true });
}

/** Runs in the page: what it has drawn since the press, and where the first line of each piece stands. */
export function whatThePageSaid() {
  const seen = window.__sinceThePress;
  if (!seen?.pressed) return null;
  const element = (n) => (n.nodeType === 1 ? n : n.parentElement);
  const here = [...seen.drawn].filter((n) => n.isConnected && element(n) && !element(n).closest("[aria-hidden=true], script, style, head"));
  const pieces = here.filter((n) => !here.some((o) => o !== n && o.contains(n)));
  const bar = document.querySelector("[data-mobile-tabbar]");
  const foot = bar?.getClientRects().length ? bar.getBoundingClientRect().top : innerHeight;
  const firstLine = (piece) => {
    const texts = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT);
    // A piece that is itself a line of words is where the walker already stands.
    for (let n = piece.nodeType === 3 ? piece : texts.nextNode(); n; n = texts.nextNode()) {
      const box = n.parentElement.getBoundingClientRect();
      // Words for a screen reader alone, in a box of one pixel, are not on anybody's screen.
      if (!n.data.trim() || box.width <= 1 || box.height <= 1) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const line = range.getClientRects()[0];
      if (line?.width && line.height) return { words: n.data.trim().slice(0, 60), top: Math.round(line.top), bottom: Math.round(line.bottom) };
    }
    return null;
  };
  const said = pieces.map(firstLine).filter(Boolean);
  return { said, inSight: said.some((l) => l.bottom > 0 && l.top < foot), foot: Math.round(foot) };
}

/** One line about an answer nobody can see, or null when the page answered on the screen. */
export function answerLine(answer) {
  if (!answer || answer.inSight) return null;
  if (!answer.said.length) return "nothing on the page changed";
  const { words, top } = answer.said[0];
  return top < 0 ? `"${words}" stands ${-top}px above the screen` : `"${words}" stands ${top - answer.foot}px below the screen`;
}

/** Asks the page, for as long as an answer may still be on its way. */
export async function answerAfter(page, wait = 1500) {
  for (const until = Date.now() + wait; ; await page.waitForTimeout(100)) {
    const answer = await page.evaluate(whatThePageSaid);
    if (!answer || answer.inSight || Date.now() > until) return answer;
  }
}

/** Requests that write by themselves, whatever the person pressed: what is typed is kept, a page is noted. */
const QUIET = [/^\/api\/entrance\/view$/, /^\/api\/client-crash$/, /\/(draft|autosave|seen|read|viewed)s?(\/|$)/];
export const sends = (method, pathname) => !/^(GET|HEAD|OPTIONS)$/.test(method) && pathname.startsWith("/api/") && !QUIET.some((re) => re.test(pathname));

/** The rule, held to a page whose answers are known, before anybody walks. */
const KNOWN = `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0"><div id="top"></div><div style="height:3000px">a long form</div>
<button id="far" onclick="top_.innerHTML='<p>It is sent</p>'">far</button><button id="near" onclick="this.after(' Saved')">near</button><button id="mute">mute</button>
<script>const top_ = document.getElementById("top");</script></body>`;
export async function checkTheAnswers(browser, phone) {
  const ctx = await browser.newContext(phone);
  try {
    await ctx.addInitScript(watchForAnswers);
    const said = {};
    for (const id of ["far", "near", "mute"]) {
      const page = await ctx.newPage();
      await page.route("http://localhost/known", (r) => r.fulfill({ contentType: "text/html", body: KNOWN }));
      await page.goto("http://localhost/known");
      await page.locator(`#${id}`).click();
      said[id] = answerLine(await answerAfter(page, 200));
      await page.close();
    }
    const right = /^"It is sent" stands \d{4}px above the screen$/.test(said.far ?? "") && said.near === null && said.mute === "nothing on the page changed";
    if (!right) throw new Error(`the rule about answers is wrong: ${JSON.stringify(said)}`);
  } finally {
    await ctx.close();
  }
}
