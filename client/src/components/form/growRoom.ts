/**
 * HOW TALL A TEXT BOX MAY GROW, for every box on the site (the lead, 27 and 28 Nov 2026: a box "should grow as I'm
 * filling it out so I can see it until it takes up 2/3 the screen", then the same "in all dialogue boxes ... or all
 * of them in general"). docs/TEXT_BOXES.md is the standard; ChatComposer.tsx and GrowingTextField.tsx draw it.
 *
 * - A box starts at the rows its page gives it, never under a finger's 44px, and grows with each line until it holds
 *   two thirds of what is still visible: the VISUAL viewport, so a phone's keyboard and the tab bar count, inside the
 *   box that scrolls it.
 * - Inside a panel or a dialog it takes at most half of that panel (0.4 on a phone), so the panel's title, the
 *   conversation and its buttons stay on screen.
 * - Past that it scrolls inside itself and keeps the newest line in sight.
 */

/** One line, never under a finger's 44px. */
export const MIN_HEIGHT = 44;
/** How much of the visible screen a box may take before it scrolls. */
export const SHARE = 2 / 3;
/**
 * Inside a corner panel or a dialog the box takes at most half of it: the panel also holds its title and the
 * conversation, and two thirds of a panel that is itself 70% of the screen left the last reply one line tall
 * (screenshots, 27 Nov 2026).
 */
export const PANEL_SHARE = 1 / 2;
/** On a phone a panel is narrower and taller per line: 0.4 keeps the last reply readable (QA round 1, 27 Nov 2026). */
export const PANEL_SHARE_NARROW = 0.4;
/** Narrower than this is a phone, for the panel share and the full-screen button. */
export const NARROW_PX = 640;

/** Layout classes that belong on the box's outer frame (its place in a row or a grid, its display), not on the box inside. */
const LAYOUT = /^(?:[a-z0-9-]+:)*-?(?:flex-1|flex-auto|flex-none|grow|grow-0|shrink|shrink-0|basis-\S+|col-\S+|row-\S+|self-\S+|justify-self-\S+|order-\S+|m[trblxyse]?-\S+|w-\S+|min-w-\S+|max-w-\S+|hidden|block|inline|inline-block)$/;
/** Classes that give the box a width of its own, so the frame takes it and the box fills the frame. */
const SIZED = /^(?:[a-z0-9-]+:)*(?:flex-1|flex-auto|grow|basis-\S+|col-\S+|w-\S+|min-w-\S+)$/;

/**
 * Split a box's classes: its place in the page goes on the frame, its look stays on the box. `sized` says whether the
 * page gave it a width (then the frame takes that width and the box fills it); without one the frame shrinks to the box.
 * A resize handle is dropped: the box sizes itself.
 */
export function splitLayout(className = ""): { outer: string; inner: string; sized: boolean } {
  const outer: string[] = [];
  const inner: string[] = [];
  let sized = false;
  for (const c of className.split(/\s+/).filter(Boolean)) {
    if (/^(?:[a-z0-9-]+:)*resize(?:-\S+)?$/.test(c)) continue;
    if (LAYOUT.test(c)) {
      outer.push(c);
      if (SIZED.test(c)) sized = true;
    } else inner.push(c);
  }
  return { outer: outer.join(" "), inner: inner.join(" "), sized };
}

/** Classes whose variant reaches the field itself (its placeholder, its disabled state), and its own text handling. */
const FIELD_ONLY = /^(?:[a-z0-9-]+:)*(?:placeholder|file|selection|disabled|enabled|aria-invalid|invalid|read-only|autofill):|^(?:[a-z0-9-]+:)*(?:text-(?:left|center|right|start|end|justify)|whitespace-\S+|break-\S+|caret-\S+|uppercase|lowercase|capitalize|normal-case|tabular-nums|font-mono|tracking-\S+)$/;
/** A focus style on the field: the frame draws focus instead (FOCUS_RING), so a ring is never drawn inside the frame. */
const FIELD_FOCUS = /^(?:[a-z0-9-]+:)*(?:focus|focus-visible):/;

/** What the frame draws while the field inside it has focus: the ring the field itself used to draw. */
export const FOCUS_RING = "focus-within:ring-2 focus-within:ring-ring focus-within:outline-none";

/**
 * Split a field's classes three ways (the browser-smoke finding on train 151, 28 Nov 2026: the voice button lay over the
 * field's own box). The FRAME takes the field's place in the page and its whole look (border, corners, fill, padding,
 * height, text size), so it draws as the one field the page asked for; the FIELD inside it is bare, carrying only what
 * reaches the field itself (placeholder and disabled styles, its own text handling); and the buttons sit BESIDE the
 * field in the frame's padding, so no part of a button lies over the field. Focus styles are dropped: the frame draws
 * FOCUS_RING while the field has focus. The page's text styles reach the field because form fields inherit their font
 * and colour (the base stylesheet).
 */
export function splitField(className = ""): { outer: string; look: string; field: string; sized: boolean } {
  const { outer, inner, sized } = splitLayout(className);
  const look: string[] = [];
  const field: string[] = [];
  for (const c of inner.split(/\s+/).filter(Boolean)) {
    if (FIELD_FOCUS.test(c)) continue;
    (FIELD_ONLY.test(c) ? field : look).push(c);
  }
  return { outer, look: look.join(" "), field: field.join(" "), sized };
}

/**
 * The display of a frame that lays its field and buttons in a row: the page's own `hidden` when it gave one, a flex
 * row where the field has a width, and otherwise an inline flex row that shrinks to the field. A plain display class on
 * the field (`block`, `inline-block`) is taken off, because the frame is a row.
 */
export function frameRow(outer: string, sized: boolean, align = "align-top"): { display: string; outer: string } {
  const rest = outer.replace(/(?:^|\s)(?:block|inline|inline-block)(?=\s|$)/g, " ").trim();
  if (/(?:^|\s)hidden(?=\s|$)/.test(rest)) return { display: "", outer: rest };
  return { display: sized ? "flex" : `inline-flex max-w-full ${align}`, outer: rest };
}

/**
 * The frame's display: the page's own when it gave one (`hidden sm:block`), a block where the box has a width, and
 * otherwise an inline block that shrinks to the box, as the bare box sat before.
 */
export function frameDisplay(outer: string, sized: boolean, align = "align-top"): string {
  if (/(?:^|\s)(?:hidden|block|inline|inline-block)(?=\s|$)/.test(outer)) return "";
  return sized ? "block" : `inline-block max-w-full ${align}`;
}

/** The height that shows every line of a border-box textarea: its content's height plus its own borders. */
export function growHeight(scrollHeight: number, offsetHeight: number, clientHeight: number): number {
  return scrollHeight + Math.max(0, offsetHeight - clientHeight);
}

/** The tallest a box may grow: two thirds of what is visible, or a share of its panel when that is less. */
export function composerCap(visible: number, panel?: number, share = SHARE, panelShare = PANEL_SHARE): number {
  const room = panel && panel > 0 ? Math.min(visible * share, panel * panelShare) : visible * share;
  return Math.max(MIN_HEIGHT, Math.floor(room));
}

/** The height to draw for a box whose text needs `natural` pixels, and whether it must scroll inside. */
export function fitTo(natural: number, cap: number): { height: number; scrolls: boolean } {
  const height = Math.min(Math.max(natural, MIN_HEIGHT), cap);
  return { height, scrolls: natural > cap };
}

let probe: HTMLElement | undefined;
/**
 * The phone's tab bar, measured from its own height (`--tabbar-h` in index.css, 0 from md up), or the save banner's top
 * while that shows and stands higher (`--save-bar-top`, components/SaveBar.tsx).
 *
 * ONE PROBE THAT STAYS IN THE PAGE, and is only read. It was put in and taken out again on every key, and each time the
 * browser worked out the style of every element on the page anew: five times a key, over 2,170 elements, on an
 * application's page (traced 23 Dec 2026). On a slow phone that was seconds for one letter. Read where it stands, its
 * height is still the one of this moment, after a turned phone and on the next page too. Gone from the page, it is made
 * again.
 */
export function tabBarHeight(): number {
  if (!probe?.isConnected) {
    probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.setAttribute("data-tabbar-probe", "");
    // Fixed at the top, so it adds nothing to the page's length.
    probe.style.cssText = "position:fixed;top:0;visibility:hidden;pointer-events:none;width:0;height:max(var(--tabbar-h, 0px), var(--save-bar-top, 0px))";
    document.body.appendChild(probe);
  }
  return probe.offsetHeight;
}

/** The nearest box that scrolls this one (a sheet, a panel's body), or null where the page itself scrolls. */
export function scrollBox(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if (y === "auto" || y === "scroll") return p;
  }
  return null;
}

/**
 * The part of the screen a box can be seen in, top and bottom in viewport pixels: the visual viewport (so a phone's
 * keyboard is taken off), above the tab bar, and inside the box that scrolls it.
 */
export function visibleRoom(el: HTMLElement): { top: number; bottom: number } {
  const vv = window.visualViewport;
  let top = vv?.offsetTop || 0;
  // The visual viewport's foot, or the tab bar's top when that is higher. With a keyboard up the bar is under it.
  let bottom = Math.min(top + (vv?.height || window.innerHeight || 0), (window.innerHeight || 0) - tabBarHeight());
  const box = scrollBox(el);
  if (box) {
    const r = box.getBoundingClientRect();
    if (r.height > 0) {
      top = Math.max(top, r.top);
      bottom = Math.min(bottom, r.bottom);
    }
  }
  return { top, bottom: Math.max(top, bottom) };
}

/** The panel or dialog a box sits in, when it sits in one. */
export function findPanel(el: HTMLElement): HTMLElement | null {
  return el.closest<HTMLElement>('[role="dialog"],[role="alertdialog"],dialog,[data-text-panel]');
}

/**
 * A panel's own ceiling: its max-height when it has one, else the visible screen. Never its drawn height: a dialog
 * that grows with the box would let the box grow with the dialog.
 */
export function panelRoom(panel: HTMLElement, visible: number): number {
  const max = parseFloat(getComputedStyle(panel).maxHeight);
  return max > 0 ? Math.min(max, visible) : visible;
}

/** Room left under a box's row, so it never sits flush on the tab bar or the keyboard (0.5rem). */
const SEND_MARGIN = 8;

/** Whether an element sits in a panel pinned to the screen, where scrolling the page behind could only move the page. */
function insideFixed(el: HTMLElement): boolean {
  for (let p: HTMLElement | null = el; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).position === "fixed") return true;
  }
  return false;
}

/**
 * Bring a box's row, its Send or Save included, into sight above the keyboard and the tab bar, by exactly as much as
 * it is hidden. The nearest box that scrolls moves (a sheet, a panel's body); the page moves only where the page itself
 * is what scrolls it, and never behind a pinned panel (QA round 1 on #1885).
 *
 * A page that draws its Save in a row of its own under the box marks what holds both `data-text-whole`, and the foot of
 * that is brought into sight instead.
 */
export function keepSendInView(row: HTMLElement): void {
  const over = (row.closest("[data-text-whole]") ?? row).getBoundingClientRect().bottom - (visibleRoom(row).bottom - SEND_MARGIN);
  if (over <= 0) return;
  const box = scrollBox(row);
  if (box) box.scrollTop += over;
  else if (!insideFixed(row)) window.scrollBy?.(0, over);
}

/**
 * Keep the caret's line in sight inside a box that scrolls. At the end, the box scrolls to its foot (the newest line);
 * mid-text, a hidden copy of the box measures how far down the caret sits.
 */
export function revealCaret(el: HTMLTextAreaElement): void {
  if (el.scrollHeight <= el.clientHeight) return;
  const at = el.selectionEnd ?? el.value.length;
  if (at >= el.value.length) {
    el.scrollTop = el.scrollHeight;
    return;
  }
  try {
    const css = getComputedStyle(el);
    const copy = document.createElement("textarea");
    copy.setAttribute("aria-hidden", "true");
    copy.tabIndex = -1;
    for (const k of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "paddingTop", "paddingBottom", "paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth", "boxSizing", "whiteSpace", "wordBreak", "overflowWrap"] as const) {
      copy.style[k] = css[k];
    }
    copy.style.cssText += `;position:absolute;visibility:hidden;left:-9999px;top:0;height:0;overflow:hidden;width:${el.clientWidth}px`;
    copy.value = el.value.slice(0, at);
    document.body.appendChild(copy);
    const caretFoot = copy.scrollHeight;
    copy.remove();
    const line = parseFloat(css.lineHeight) || 20;
    if (caretFoot > el.scrollTop + el.clientHeight) el.scrollTop = caretFoot - el.clientHeight + line / 2;
    else if (caretFoot - line < el.scrollTop) el.scrollTop = Math.max(0, caretFoot - line * 1.5);
  } catch {
    // Nothing to measure with: the browser's own caret scrolling stands.
  }
}
