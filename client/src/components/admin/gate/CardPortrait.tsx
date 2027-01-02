/**
 * A BIG PICTURE ON AN APPLICANT'S CARD INSIDE A ROLE (the lead, 9 Dec 2026, Q89: "the card should have a big picture of
 * their face if they uploaded one or the animal image of the role card if they didn't so each card has this image").
 *
 * Their own photo when the desk serves one to this reader (the application's photo, read through the desk's own door
 * with the reader's headers, never a public address); otherwise the painting the village holds for that role; and for a
 * role with none, the seed drawing in the same frame. Decorative beside the name, so a screen reader skips it.
 */
import "./gate.css";
import { useEffect, useState } from "react";
import { useRoleArt } from "@/lib/natureArt";
import { SeedOfLife } from "@/components/journey/nature";

/** The photo through the desk's door, as a local address for the <img>; null until it arrives, and for good when it does not. */
function usePhoto(href: string | null, headers: Record<string, string>): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const key = JSON.stringify(headers);
  useEffect(() => {
    setUrl(null);
    if (!href || typeof URL.createObjectURL !== "function") return;
    let live = true;
    let made: string | null = null;
    fetch(href, { headers, cache: "no-store" })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!live || !b || !/^image\//.test(b.type)) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href, key]);
  return url;
}

export default function CardPortrait({ roleId, photo, headers }: { roleId: string | null; photo: string | null; headers: Record<string, string> }) {
  const own = usePhoto(photo, headers);
  const art = useRoleArt("full")(roleId);
  const [artFailed, setArtFailed] = useState(false);
  if (own) {
    return (
      <div className="gate-portrait" data-gate-portrait="photo" aria-hidden="true">
        <img src={own} alt="" />
      </div>
    );
  }
  if (art && !artFailed) {
    return (
      <div className="gate-portrait" data-gate-portrait="role" aria-hidden="true">
        <img src={art} alt="" loading="lazy" decoding="async" onError={() => setArtFailed(true)} />
      </div>
    );
  }
  return (
    <div className="gate-portrait gate-portrait-seed" data-gate-portrait="seed" aria-hidden="true">
      <SeedOfLife size="md" total={6} walked={0} label="" />
    </div>
  );
}
