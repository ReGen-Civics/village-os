/**
 * THE VOICE BUTTON, FETCHED WHEN A BOX IS DRAWN (docs/TEXT_BOXES.md). Every text box carries the mic, so MicButton
 * may not ride any page's first view: this stand-in is all a page imports, and MicButton's own chunk arrives after the
 * page has drawn. Where the browser cannot listen, MicButton draws nothing, as before. Until it arrives nothing is
 * drawn, and the box itself works the whole time.
 *
 * Once fetched it is kept, so every later box draws its mic at once.
 */
import { useEffect, useState, type ComponentProps } from "react";
import type MicButtonType from "@/components/MicButton";

type Mic = typeof MicButtonType;
export type MicProps = ComponentProps<Mic>;

let loaded: Mic | null = null;
let loading: Promise<Mic> | null = null;

/** Fetch the mic's chunk (tests and an eager page may await it). */
export function preloadMic(): Promise<Mic> {
  if (!loading) {
    loading = import("@/components/MicButton").then(
      (m) => (loaded = m.default),
      (err) => {
        // Offline or a stale deploy: try again on the next box.
        loading = null;
        throw err;
      },
    );
  }
  return loading;
}

export default function LazyMic(props: MicProps) {
  const [Button, setButton] = useState<Mic | null>(() => loaded);
  useEffect(() => {
    if (Button) return;
    let live = true;
    preloadMic().then(
      (m) => {
        if (live) setButton(() => m);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [Button]);
  return Button ? <Button {...props} /> : null;
}
