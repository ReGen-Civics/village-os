/**
 * The role card's turn: edge-on over 150ms, then the other face over 190ms.
 *
 * It is the browser's own animation. It was framer-motion's `useAnimate`, whose timeline
 * and playback code (about 20 KB minified) nothing else in the app uses. These are the
 * same transforms, times and curves, measured frame by frame against it.
 *
 * Every turn is seen from the same 1200px, the card's first one too. That one used to start
 * from perspective(0px), as framer starts a value with no start of its own, and the card
 * stretched across the page for the first half of the turn (the lead, 24 Dec 2026: fix it).
 * The caller skips the turn altogether under reduced motion.
 */
const REST = "perspective(1200px)";
const turned = (deg: number) => `${REST} rotateY(${deg}deg)`;

export function turnFace(el: HTMLElement, half: "away" | "back"): Promise<unknown> {
  const away = half === "away";
  const from = turned(away ? 0 : -90);
  const to = turned(away ? 90 : 0);
  // Written first: the running animation draws over it, and it is what stays when that ends.
  el.style.transform = away ? to : REST;
  // jsdom has no element.animate: the card simply lands.
  if (typeof el.animate !== "function") return Promise.resolve();
  return el.animate([{ transform: from }, { transform: to }], { duration: away ? 150 : 190, easing: away ? "ease-in" : "ease-out" }).finished;
}
