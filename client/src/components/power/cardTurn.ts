/**
 * The role card's turn: edge-on over 150ms, then the other face over 190ms.
 *
 * It is the browser's own animation. It was framer-motion's `useAnimate`, whose timeline
 * and playback code (about 20 KB minified) nothing else in the app uses. These are the
 * same transforms, times and curves, measured frame by frame against it.
 *
 * The card's first turn starts from perspective(0px), as framer started it: a value with
 * no start of its own started from 0. A later turn starts from the 1200px the last one
 * left on the element. The caller skips the turn altogether under reduced motion.
 */
const turned = (deg: number, perspective = 1200) => `perspective(${perspective}px) rotateY(${deg}deg)`;
const REST = "perspective(1200px)";

export function turnFace(el: HTMLElement, half: "away" | "back"): Promise<unknown> {
  const away = half === "away";
  const from = away ? turned(0, el.style.transform ? 1200 : 0) : turned(-90);
  const to = away ? turned(90) : turned(0);
  // Written first: the running animation draws over it, and it is what stays when that ends.
  el.style.transform = away ? to : REST;
  // jsdom has no element.animate: the card simply lands.
  if (typeof el.animate !== "function") return Promise.resolve();
  return el.animate([{ transform: from }, { transform: to }], { duration: away ? 150 : 190, easing: away ? "ease-in" : "ease-out" }).finished;
}
