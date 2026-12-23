/**
 * A picture with a drawn fallback, the same promise ModuleArt makes: a missing
 * file leaves a finished-looking gradient medallion, never a broken image.
 */
import { useState } from "react";
import FramelessImg from "@/components/FramelessImg";
import { SeedOfLife } from "@/components/sacred/glyphs";

/**
 * `portrait`: character art sits over a forest gradient from the app's tokens, so the frame
 * behind it is never white. A picture painted on a paper card is cropped to its painting by
 * FramelessImg; every other picture is drawn whole, never zoomed.
 */
/** `imgPosition`: which part of the picture a cropped box keeps, as an `object-position` (bannerCrop.ts). */
/** `className` must position the box: "absolute inset-0" to fill a header, or "relative" plus a size. */
export default function ArtImage({ src, className = "", imgClassName = "", imgPosition, portrait = false }: { src: string | null; className?: string; imgClassName?: string; imgPosition?: string; portrait?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`overflow-hidden bg-gradient-to-br ${portrait ? "from-[var(--circle-ground)] via-[var(--circle-moss)] to-[var(--circle-ring)]" : "from-primary to-notice"} ${className}`}>
      {src && !failed ? (
        <FramelessImg src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className={`sel-art h-full w-full object-cover ${imgClassName}`} style={imgPosition ? { objectPosition: imgPosition } : undefined} />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-primary-foreground/80" aria-hidden="true">
          <SeedOfLife className="size-10" />
        </span>
      )}
    </div>
  );
}
