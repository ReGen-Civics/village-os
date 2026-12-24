/**
 * THE VIDEO BEHIND THE ENTRANCE (dials `entrance.background_*`, shared/entrance.ts `backdropOf`).
 *
 * The lead's pick (26 Nov 2026, "go with B", with a glassy card): the first screen is the video itself,
 * with the welcome on a soft shade at the bottom and one "Come in" door; the form follows on a glass
 * card that rises into view over the same video, which stays in place while the page scrolls. A device
 * that asks for less motion gets the still image and no rise. Every text colour here was measured
 * against the poster and four frames of a real video at AA or better (the PR says how).
 */
import { useEffect, useRef, useState } from "react";
import type { EntranceBackdrop as Backdrop } from "@shared/entrance";
import { afterFirstDraw, holdFirstView } from "@/lib/afterFirstView";

/** Whether the device asks for less motion, read once and kept current. */
export function useReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduce, setReduce] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const on = () => setReduce(m.matches);
    m.addEventListener?.("change", on);
    return () => m.removeEventListener?.("change", on);
  }, []);
  return reduce;
}

/** The world around the video: `flow-root` keeps the card's margin inside it, so no plain band opens under the header. */
export const VIDEO_WORLD = "flow-root";

/**
 * The first screen: the video, and a shade that deepens toward the words at the bottom. Its foot clears the phone's
 * tab bar (`--tabbar-h`, 0 on a wide screen), or "Come in" sits under the bar and a tap on it lands on the bar
 * (iPhone 13, 1.3.77: the door at 580 to 624 of 664 and the bar from 599). Where the words are taller than the
 * screen, DOOR_SHEET holds the door at its foot.
 */
export const HERO =
  "entrance-hero relative z-10 flex min-h-[calc(100svh-6rem)] flex-col justify-end pb-[calc(var(--tabbar-h,0px)+8svh)] pt-8 sm:pt-24 bg-[linear-gradient(to_top,rgba(10,22,20,0.86)_0%,rgba(10,22,20,0.76)_50%,rgba(10,22,20,0.5)_76%,rgba(10,22,20,0)_100%)]"; // theme-ok: a shade over the village's own video, dark in every palette so the white words on it hold AA

/**
 * THE FIRST SCREEN'S OWN SHEET, in the page and not in index.css, which is every page's first download (23 Dec 2026).
 *
 * THE SHADE BEGINS WHERE THE WORDS BEGIN. HERO's shade deepens toward the foot of the screen and is thin at its top. How
 * high the words reach depends on the language, the village's name, the role whose link was opened and the reader's text
 * size, so `.entrance-words` carries a shade of its own that starts just above them, and white words read over any film.
 *
 * "COME IN" IS ALWAYS ON A PHONE'S FIRST SCREEN. The words can be taller than the screen between its bars, so the door
 * holds to the foot of the screen, above the tab bar, on a band the words pass under. Where they fit, it stands in its
 * own place and the band runs down to the foot of the film. `--foot` is the room HERO leaves under the door: on a short
 * phone that room goes to the words, and so does the ring's, which is only a drawing.
 *
 * A very low screen (a phone on its side, a page at 200%) is left as it is: a held door would leave no room to read.
 */
// theme-ok: the shade over the village's own film, HERO's own colour
export const DOOR_SHEET = `.entrance-words{margin-top:-5rem;padding-top:5rem;background:linear-gradient(rgba(10,22,20,0),rgba(10,22,20,.6) 5rem,rgba(10,22,20,0) 22rem)}@media (max-width:767px) and (min-height:480px){.entrance-hero{--foot:8svh}.entrance-hero a{scroll-margin-bottom:6rem}.entrance-come-in{position:sticky;bottom:calc(0px - var(--foot));margin:-1rem -1rem calc(-1rem - var(--foot) - var(--tabbar-h));padding:1rem 1rem calc(1rem + var(--foot) + var(--tabbar-h));background:linear-gradient(rgba(10,22,20,0),rgba(10,22,20,.95) 1rem)}}@media (max-width:767px) and (min-height:480px) and (max-height:740px){.entrance-hero{--foot:0px;padding-bottom:var(--tabbar-h)}.entrance-ring{display:none}}`;

/** The words on the first screen, white on the shade. */
export const ON_VIDEO = {
  ring: "entrance-ring inline-flex size-12 items-center justify-center rounded-full border-2 border-white text-white",
  eyebrow: "text-xs font-semibold uppercase tracking-widest text-white",
  h1: "font-display text-4xl leading-tight text-white sm:text-6xl",
  lede: "max-w-2xl text-lg leading-relaxed text-white",
  hint: "text-sm leading-relaxed text-white",
  link: "font-medium text-white underline underline-offset-4",
} as const;

/**
 * The glass card the form sits on: the video shows through it, softened, and it rises into view. On a phone the card
 * is a near-solid wash with no blur, and it does not rise (index.css): a full-height blur over a playing video,
 * repainted on every scroll frame, is what made scrolling the gate jerky on a phone (the lead, 26 Nov 2026).
 */
export const GLASS =
  "entrance-rise entrance-card relative z-10 mx-3 mb-[10svh] w-auto rounded-2xl border border-border bg-card/95 px-5 shadow-sm sm:mx-auto sm:w-full sm:bg-card/80 sm:px-10 sm:backdrop-blur-xl";

/** The form's own panel on the glass: an edge and a lighter wash, so the glass reads through it. */
export const GLASS_PANEL = "rounded-2xl border-2 border-notice/60 bg-card/50 p-5 sm:p-8";

/**
 * Start the background video, and keep trying until the browser lets it play.
 *
 * Safari decides whether a video may play by itself from the `muted` ATTRIBUTE, and React sets only the `muted`
 * property (its long-standing gap), so Safari saw a video with sound, refused it, and drew its own play button over
 * the welcome (a visitor's screen, 26 Nov 2026). This writes the attribute, starts the video from code, and, when a
 * browser still refuses (Low Power Mode, a "never autoplay" setting), tries again on the visitor's first touch,
 * scroll or key. Until then the still image shows, never a play button.
 */
export function startBackgroundVideo(v: HTMLVideoElement): () => void {
  v.muted = true;
  v.defaultMuted = true;
  v.setAttribute("muted", "");
  v.setAttribute("playsinline", "");
  v.setAttribute("webkit-playsinline", "");
  const events = ["pointerdown", "touchstart", "keydown", "scroll", "visibilitychange"] as const;
  let done = false;
  const stop = () => {
    for (const e of events) (e === "visibilitychange" ? document : window).removeEventListener(e, retry, true);
  };
  const tryPlay = () => {
    if (done) return;
    let attempt: Promise<void> | undefined;
    try {
      attempt = v.play();
    } catch {
      attempt = undefined;
    }
    if (attempt && typeof attempt.then === "function") {
      attempt.then(
        () => {
          done = true;
          stop();
        },
        () => {},
      );
    }
  };
  function retry() {
    if (document.visibilityState === "hidden") return;
    tryPlay();
  }
  for (const e of events) (e === "visibilitychange" ? document : window).addEventListener(e, retry, { capture: true, passive: true });
  tryPlay();
  return () => {
    done = true;
    stop();
  };
}

/**
 * THE STILL IMAGE FIRST, THE VIDEO ONCE THE PAGE IS UP (page speed, 18 Dec 2026).
 *
 * The video is megabytes and it used to start downloading the moment the entrance drew, on the same connection the
 * page's own scripts, words and still image were coming down. The still image is what a visitor sees first either
 * way, so the element is drawn with it alone, and the video's sources are added once the first view is done
 * (lib/afterFirstView.ts). Sources added to an element that is already on the page are not picked up by themselves:
 * `load()` asks the browser to choose again. A village with no still image starts its video at once, as before, so
 * its first screen is never left dark waiting.
 */
export default function EntranceBackdrop({ backdrop }: { backdrop: Backdrop }) {
  const reduce = useReducedMotion();
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(!backdrop.poster);
  // The still image is this screen's main picture, and it comes from the village's own address, which may answer
  // after the page has loaded. The shell's extras, and the video below, wait until it is on the screen.
  useEffect(() => {
    if (!backdrop.poster || typeof Image !== "function") return;
    const release = holdFirstView();
    const still = new Image();
    still.onload = () => requestAnimationFrame(() => requestAnimationFrame(release));
    still.onerror = release;
    still.src = backdrop.poster;
    return release;
  }, [backdrop.poster]);
  useEffect(() => {
    if (reduce || playing) return;
    let live = true;
    afterFirstDraw(() => live && setPlaying(true));
    return () => {
      live = false;
    };
  }, [reduce, playing]);
  useEffect(() => {
    const v = video.current;
    if (reduce || !playing || !v) return;
    // The sources arrived after the element did: without this the browser never looks at them.
    if (backdrop.poster) {
      try {
        v.load();
      } catch {
        /* The still image stays. */
      }
    }
    return startBackgroundVideo(v);
  }, [reduce, playing, backdrop.video, backdrop.mobile, backdrop.poster]);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-clip" aria-hidden="true" data-entrance-backdrop="">
      <div className="sticky top-0 h-svh w-full">
        {/*
          The still image as an image of its own, under the video. The page asks for this file as it starts
          (client/index.html), and an <img> is drawn from that same answer the moment it is here. A video's
          `poster` is asked for again, by the video, after the page has drawn, and the first screen's main
          picture waited for that second answer. The video keeps its poster, so nothing changes where a browser
          will not play it.
        */}
        {backdrop.poster ? <img src={backdrop.poster} alt="" fetchPriority="high" className="absolute inset-0 size-full object-cover" data-entrance-still="" /> : null}
        {reduce ? null : (
          <video ref={video} className="entrance-video absolute inset-0 size-full object-cover" autoPlay muted loop playsInline disablePictureInPicture disableRemotePlayback preload={playing ? "auto" : "none"} poster={backdrop.poster || undefined} tabIndex={-1}>
            {playing && backdrop.mobile && <source src={backdrop.mobile} media="(max-width: 768px)" />}
            {playing && <source src={backdrop.video} />}
          </video>
        )}
      </div>
    </div>
  );
}
