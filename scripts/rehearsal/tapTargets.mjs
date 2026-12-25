/**
 * How much of the page a finger really gets for each control, at 390.
 *
 * The drawn box is the wrong thing to measure. A touch screen gives a small button an unseen 44px box (index.css,
 * "Touch target"), a parent that clips can cut that box off again, a label answers for its radio button, and a
 * neighbour drawn on top can take part of it. So this asks the browser: from a control's middle, how far can a finger
 * move each way and still land on it? That span must be 44px both ways.
 *
 * A control that gets less FAILS the rehearsal (report.mjs). What is let off is in TAP_EXEMPT, by name and with the
 * reason, or is a link inside a running sentence (WCAG 2.5.8: its size is the line's). Keep that list short.
 */
export const TAP_MIN = 44;

export const TAP_EXEMPT = [
  {
    name: "a word that opens its own note",
    selector: ".info-word, .moon > [tabindex], .tip-word > [tabindex]",
    // The lead, 27 Nov 2026: "tooltips should be on the word not next to it". A 44px box round a word took its neighbours' taps, so
    // InfoTip.tsx opens the nearest word for a touch that lands within 12px instead.
    why: "the word is the target, and a touch that lands just off it still opens it",
  },
];

/**
 * Every control on the page that gives a finger less than 44px, as `{ what, drawn, finger }`, and every one whose unseen
 * box lies over a neighbour's drawing, as `{ what, over }`.
 */
export async function measureTapTargets(page, exempt = TAP_EXEMPT) {
  return page.evaluate(
    async ({ exempt, MIN }) => {
      const CONTROL = "button, a[href], select, summary, input[type=checkbox], input[type=radio], [role=button], [role=checkbox], [role=radio], [role=switch], [role=tab]";
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      // Two drawn frames, so a scroll has landed, or a quarter of a second, whichever is first: nothing in here waits for ever.
      const frames = () => Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), pause(250)]);
      const has = (r, x, y) => x > r.left && x < r.right && y > r.top && y < r.bottom;

      /** The control a tap at this point would reach. A label answers for its own control. */
      const reached = (node) => node?.closest(CONTROL) ?? node?.closest("label")?.control ?? null;
      const at = (x, y) => reached(document.elementFromPoint(x, y));

      /** A link with words of the same sentence before or after it on its line. */
      const inSentence = (el) => {
        if (el.tagName !== "A" || getComputedStyle(el).display !== "inline") return false;
        let words = "";
        for (let n = el; n && getComputedStyle(n).display === "inline"; n = n.parentElement) {
          for (const side of ["previousSibling", "nextSibling"]) {
            for (let s = n[side]; s; s = s[side]) {
              if (s.nodeType === 1 && (s.matches(CONTROL) || getComputedStyle(s).display !== "inline")) break;
              words += ` ${s.textContent ?? ""}`;
            }
          }
        }
        return /\p{L}{2,}/u.test(words);
      };

      const measure = (el) => {
        // A phrase that wraps has a box per line: the largest is the one a finger aims at.
        const box = [...el.getClientRects()].sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? el.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const drawn = { width: box.width, height: box.height };
        const top = document.elementFromPoint(x, y);
        if (reached(top) !== el) return { drawn, width: 0, height: 0, by: top };
        const arm = (dx, dy) => {
          const point = (d) => [x + dx * d, y + dy * d];
          let d = 0;
          for (const step of [0.5, 0.1]) while (d < MIN && at(...point(d + step)) === el) d += step;
          // The browser takes a touch as one whole pixel with its top left corner on the point. So it finds a control up
          // to a pixel before its first edge, and what comes next up to a pixel before the control's last. `under` is how
          // much of that pixel is still this control, beneath whatever the browser found on top of it.
          let under = 0;
          while (under < 1 && document.elementsFromPoint(...point(d + under + 0.1)).some((n) => reached(n) === el)) under += 0.1;
          return Math.max(0, d + under - (dx + dy < 0 ? 1 : 0));
        };
        const [left, right, up, down] = [arm(-1, 0), arm(1, 0), arm(0, -1), arm(0, 1)];
        const over = new Set();
        for (const [px, py] of [[x - left + 1, y], [x + right - 1, y], [x, y - up + 1], [x, y + down - 1], [x - left + 1, y - up + 1], [x + right - 1, y - up + 1], [x - left + 1, y + down - 1], [x + right - 1, y + down - 1]]) {
          if (has(box, px, py) || at(px, py) !== el) continue;
          for (const n of document.elementsFromPoint(px, py)) {
            const other = n.matches(CONTROL) ? n : null;
            if (other && other !== el && !other.contains(el) && !el.contains(other) && has(other.getBoundingClientRect(), px, py)) over.add(other);
          }
        }
        return { drawn, width: left + right, height: up + down, over: [...over] };
      };

      const name = (el) => {
        const words = (el.innerText || el.getAttribute("aria-label") || el.labels?.[0]?.innerText || el.getAttribute("name") || el.id || "").trim().replace(/\s+/g, " ").slice(0, 40);
        return `${el.tagName.toLowerCase()} "${words}"`;
      };
      if (!matchMedia("(pointer: coarse)").matches) throw new Error("this page is not a touch screen, so its tap targets cannot be measured");
      const small = [];
      const overlaps = [];
      let measured = 0;
      for (const el of document.querySelectorAll(CONTROL)) {
        const r = el.getBoundingClientRect();
        // Zero or one pixel is a visually hidden skip link, which grows when focused.
        if (r.width <= 2 || r.height <= 2 || getComputedStyle(el).visibility !== "visible") continue;
        // What sits in a closed panel keeps its size and is not drawn: nobody can press it until it is opened.
        if (!el.checkVisibility()) continue;
        if (el.matches(":disabled, [aria-disabled=true]") || el.closest("[inert]")) continue;
        measured++;
        if (r.width >= MIN && r.height >= MIN) continue;
        if (exempt.some((e) => el.matches(e.selector)) || inSentence(el)) continue;
        el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
        await frames();
        let m = measure(el);
        const short = () => m.width < MIN - 0.5 || m.height < MIN - 0.5;
        // A card that has just come into view is still growing to its size (`.m-germ`): ask again once it has settled.
        if (short()) {
          await pause(700);
          m = measure(el);
        }
        // A message that closed by itself meanwhile: there is nothing left to press.
        if (!el.isConnected) continue;
        const lacks = ["width", "height"].filter((side) => m[side] < MIN - 0.5).map((side) => `${Math.round(m[side])}px of ${side}`);
        const finger = m.by === undefined ? `only ${lacks.join(" and ")}` : `nothing: it lies under ${m.by ? name(m.by) : "the edge of the screen"}`;
        if (short()) small.push({ what: name(el), drawn: `${Math.round(m.drawn.width)}x${Math.round(m.drawn.height)}`, finger });
        else for (const o of m.over) overlaps.push({ what: name(el), over: name(o) });
      }
      return { measured, small, overlaps };
    },
    { exempt: exempt.map(({ selector }) => ({ selector })), MIN: TAP_MIN },
  );
}

/** One of `measureTapTargets`' findings as a line of the report. */
export const tapLine = (t) => (t.over ? `${t.what} lies over ${t.over}` : `${t.what} is drawn ${t.drawn} and gives a finger ${t.finger}`);

/**
 * A page whose answers are known. The rehearsal measures it before anybody walks, so a ruler that has stopped seeing
 * small targets, or has started seeing them everywhere, stops the run and says so.
 */
const RULER_PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><style>
  body { margin: 60px 20px; font: 16px/20px sans-serif } .gap { height: 80px }
  .grown { position: relative } .grown::after { content: ""; position: absolute; inset: 50% auto auto 50%; width: 100%; min-width: 44px; height: 44px; transform: translate(-50%, -50%) }
  button { height: 24px; width: 90px; padding: 0; border: 0 } .clip { overflow: hidden; height: 24px }
</style>
<button>bare</button><div class="gap"></div>
<button class="grown">grown</button><div class="gap"></div>
<div class="clip"><button class="grown">clipped</button></div><div class="gap"></div>
<label><input type="radio" name="bare radio"></label><div class="gap"></div>
<label style="display:flex;min-height:44px;align-items:center"><input type="radio" name="row radio"> the whole row</label><div class="gap"></div>
<p>A sentence with <a href="#a">a link</a> in it.</p><div class="gap"></div>
<ul><li><a href="#b">alone in a list</a></li></ul><div class="gap"></div>
<div><button class="grown">upper</button></div><div style="height:4px"></div><div><button class="grown">lower</button></div><div class="gap"></div>
<select style="height:35px;width:130px"><option>choice</option></select><div class="gap"></div>
<button style="height:44px">tall enough</button><div class="gap"></div>
<button style="height:43px">one short</button><div class="gap"></div>
<details><summary style="height:44px">a closed panel</summary><button>shut away</button></details><div style="height:3000px"></div>
<button id="leaves">leaves as it is looked at</button>
<script>{ const b = document.getElementById("leaves"); new IntersectionObserver((s) => s.some((e) => e.isIntersecting) && setTimeout(() => b.remove(), 300)).observe(b); }</script>`;

export async function checkTheRuler(browser, phone) {
  const ctx = await browser.newContext(phone);
  try {
    const page = await ctx.newPage();
    await page.setContent(RULER_PAGE);
    const { measured, small } = await measureTapTargets(page);
    const found = small.map((t) => t.what.replace(/^\w+ "|"$/g, ""));
    // "upper" has a 44px box of its own, and "lower" lies over the foot of it.
    const want = ["bare", "clipped", "bare radio", "alone in a list", "upper", "choice", "one short"];
    if (JSON.stringify(found) !== JSON.stringify(want) || measured !== 14) {
      throw new Error(`the tap target ruler is wrong: of ${measured} controls it calls ${JSON.stringify(found)} small, and should call ${JSON.stringify(want)}`);
    }
  } finally {
    await ctx.close();
  }
}
