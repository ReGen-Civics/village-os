/**
 * The top of your own profile: who you are playing, before anything else.
 *
 * The character comes FIRST because it is the answer to "whose sheet is this".
 * A profile that opens with settings and mentions your characters two screens
 * down is a settings page wearing a character sheet's name. The primary
 * character's art is the hero, the rest of the party sits directly under it,
 * and switching who fronts the sheet is one tap from the top of the page.
 *
 * Medallion when there is no art, and never a broken image: the server returns
 * null for an avatar it does not have rather than a path that might 404, and
 * the img carries onError as well, because a file can go missing after the
 * server answered.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useArchetypesInLanguage } from "@/hooks/useArchetypeWords";
import FramelessImg from "@/components/FramelessImg";
import { m } from "framer-motion";
import { authToken, useGameConfig } from "@/lib/gameApi";
import { Link } from "wouter";
import { announceProfileChange, onProfileRefresh } from "@/lib/profileRefresh";
import { moonsOnLandPhrase } from "@shared/villageMoon";
import { MyGeneKeysSeal } from "@/components/geneKeys/ProfileGeneKeys";
import BadgeFlower, { type FlowerBadge } from "@/components/badges/BadgeFlower";
import BadgeRoster from "@/components/badges/BadgeRoster";
import MoonString from "@/components/profile/MoonString";
import { SeedOfLife } from "@/components/journey/nature";
import { Trans, useLingui } from "@lingui/react/macro";

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
};

interface Character {
  id: string;
  archetypeKey: string;
  avatar: string | null;
  isPrimary: boolean;
}

interface Archetype {
  key: string;
  name: string;
  subtitle: string;
}

/**
 * NO RUNG ON THE FACE (the prune, waves 1 and 2, display only). The pill under
 * the portrait used to read "Stage 10 · Role Holder", a rank worn on the face.
 * It is gone, and nothing replaces it: the badge flower, the title a member
 * chose and the moons they have spent on the land already say who they are.
 */

export default function ProfileHero({
  name,
  handle,
  season,
  rolesLine,
  actions,
  about,
  keys,
  stats,
  seed,
  footer,
  badges,
  maxFeatured,
}: {
  name: string;
  handle?: string | null;
  /** "Season of Roots · day 41 of 92", added after the village's name when the season is known. */
  season?: string | null;
  /** The roles held, each as "Role (FirstName)". */
  rolesLine?: string | null;
  /** Invite and sign out, beside the eyebrow (approved design, 2026-10-30). */
  actions?: ReactNode;
  /** The about line and the path chips, under the identity. */
  about?: ReactNode;
  /** The groups this member is in ("Keys you carry"), on the plate under the identity. */
  keys?: ReactNode;
  /** The plate's small figures: seats held, paths walked, how much you give. */
  stats?: ReactNode;
  /** The walk so far, drawn as the seed of life in the portrait until the member sets a picture. */
  seed?: { total: number; walked: number; label: string } | null;
  /** The next-rung bar, under the party. */
  footer?: ReactNode;
  /** Every badge held, featured first, drawn as the flower round the portrait. Off /api/badges/of, which the page already reads. */
  badges?: FlowerBadge[] | null;
  /** The featured cap that came with them, for the roster's picker. */
  maxFeatured?: number | null;
}) {
  const { t } = useLingui();
  const [party, setParty] = useState<Character[]>([]);
  const [archetypesServed, setArchetypes] = useState<Archetype[]>([]);
  const archetypes = useArchetypesInLanguage(archetypesServed); // the village's class words in the reader's language
  const [title, setTitle] = useState<string | null>(null);
  const [moons, setMoons] = useState<number | null>(null);
  const [joined, setJoined] = useState<string | null>(null);
  const village = useGameConfig()?.project;

  /*
   * THE VILLAGE'S NAME, AND NOT ITS TAGLINE.
   *
   * This joined name and tagline, the way the mockup did. The platform's
   * DEFAULT tagline is "healing the land and ourselves, together"
   * (shared/gameConfig.ts) and it is not empty, so every fork that had not
   * written its own printed Amora's words across the top of its members'
   * profiles. The QA screenshot said "UNNAMED VILLAGE - HEALING THE LAND AND
   * OURSELVES, TOGETHER", a village with no name of its own wearing somebody
   * else's motto, and it took an adversarial reader to notice.
   *
   * The name is always the village's own. A tagline is marketing copy and this
   * is an identity line, so dropping it costs nothing and leaks nothing.
   */
  const eyebrow = [String(village?.name ?? "").trim(), season ?? ""].filter(Boolean).join(" · ");

  /*
   * "Joined March 2026". Month and year, never a day: the exact date is not
   * something anybody needs off a profile, and a bare month reads as a season
   * rather than as a record.
   */
  const joinedLine = (() => {
    if (!joined) return "";
    const d = new Date(joined);
    if (!Number.isFinite(d.getTime())) return "";
    try {
      const when = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(d);
      return t({ message: `Joined ${when}`, context: "profile hero, when the member joined" });
    } catch {
      return "";
    }
  })();
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  /**
   * AN EMPTY PARTY IS A CLAIM, so it waits for an answer.
   *
   * `party` starts `[]` and the sentence under the name reads off its length,
   * so before the fetch landed, and forever after it failed, a member with
   * six characters was told "No path chosen yet. Choose who you will be." The
   * empty state is now gated on `status === "ready"`, and a failure says it
   * failed. Same three-state shape as WalletCard.
   */
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [roster, setRoster] = useState(false);
  const flower = badges ?? [];
  /** One polite region for this page's mutations. See `front` below. */
  const [said, setSaid] = useState("");

  // `quiet` re-reads without blanking what is already drawn, which is what a
  // refresh after a write wants: the sheet is correct, it is just one write
  // behind. Only the first read, and an explicit Retry, show the loading line.
  const load = (quiet = false) => {
    if (!quiet) setStatus("loading");
    fetch("/api/me/profile", { headers: headers() })
      .then((r) => {
        if (!r.ok) throw new Error(`me/profile ${r.status}`);
        return r.json();
      })
      .then((d) => {
        setParty(d?.party ?? []);
        setTitle(d?.title ?? null);
        setMoons(typeof d?.moonsOnTheLand === "number" ? d.moonsOnTheLand : null);
        // Already in this payload and never read until now: server/lib/profile.ts
        // puts `joinedAt` in the profile lens. No new request for the join line.
        setJoined(typeof d?.joinedAt === "string" ? d.joinedAt : null);
        setStatus("ready");
      })
      .catch(() => setStatus("failed"));
  };
  useEffect(() => {
    load();
  }, []);
  // A character walked or left on /profile/characters, or fronted here.
  useEffect(() => onProfileRefresh(() => load(true)), []);
  useEffect(() => {
    fetch("/api/archetypes")
      .then((r) => (r.ok ? r.json() : []))
      .then(setArchetypes)
      .catch(() => {});
  }, []);

  const nameOf = (key: string) => archetypes.find((a) => a.key === key)?.name ?? key;
  const frontLabel = (key: string) => {
    const who = nameOf(key);
    return t({ message: `Front ${who}`, context: "profile hero, button that puts a character in front" });
  };
  const heldCount = flower.length;
  const subtitleOf = (key: string) => archetypes.find((a) => a.key === key)?.subtitle ?? "";
  const initial = (key: string) => nameOf(key).replace(/^The\s+/i, "").slice(0, 1);

  const primary = party.find((c) => c.isPrimary) ?? party[0] ?? null;

  /**
   * Fronting swaps the hero art, the name and the subtitle at once, and did
   * it in complete silence for a screen reader. It also had no else branch,
   * so a refusal changed nothing and said nothing.
   */
  const front = async (id: string) => {
    const label = nameOf(party.find((c) => c.id === id)?.archetypeKey ?? "");
    try {
      const res = await fetch(`/api/me/characters/${id}/primary`, { method: "POST", headers: headers() });
      if (!res.ok) throw new Error(`primary ${res.status}`);
      const d = await res.json().catch(() => null);
      if (d?.party) setParty(d.party);
      else load();
      setSaid(t({ message: `${label} now fronts your sheet.`, context: "profile hero, after a character is put in front" }));
      // The quest chips, the balance and the journey below all describe this
      // profile, and all three read once on mount. See lib/profileRefresh.ts.
      announceProfileChange();
    } catch {
      setSaid(t({ message: "That didn't go through. Try again.", context: "profile hero, when putting a character in front failed" }));
    }
  };

  /* A character's art, or its initial when there is none or the file went missing. */
  const portrait = (size: "hero" | "card", c: Character | null) =>
    c?.avatar && !broken[c.id] ? (
      <FramelessImg
        src={c.avatar}
        alt={nameOf(c.archetypeKey)}
        onError={() => setBroken((b) => ({ ...b, [c.id]: true }))}
        className="h-full w-full object-cover object-top"
      />
    ) : size === "hero" && seed ? (
      /* NO PICTURE YET: the partial seed of life, one circle per step walked, stands in until a member sets one (the
         lead, 8 Dec 2026: "I like the current standard image of the partial seed of life for the profile"). */
      <span className="flex h-full w-full items-center justify-center p-3" data-plate-seed="">
        <SeedOfLife size="fill" total={seed.total} walked={seed.walked} label={seed.label} />
      </span>
    ) : (
      <span className={`flex h-full w-full items-center justify-center font-display text-foreground ${size === "hero" ? "text-5xl" : "text-lg"}`}>
        {c ? initial(c.archetypeKey) : name.slice(0, 1)}
      </span>
    );

  /*
   * THE PLATE (B+, the lead's pick, 8 Dec 2026). The hero used to run the width of the page beside the portrait; it is
   * now a framed plate standing in front of the horizon, beside the quest log, at every width: the portrait and its
   * badge flower, who you are here, the groups you carry, a few figures, your line, and the characters you play.
   * Everything it held it still holds; only the shape changed.
   */
  return (
    <m.section
      aria-labelledby="hero-name"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative rounded-2xl border border-dash-gold/50 bg-card/95 p-5 shadow-sm ring-1 ring-inset ring-dash-gold/10 sm:p-7"
      data-sheet-plate=""
    >
      <div className="flex flex-col items-center gap-2.5 text-center">
        {/*
          THE PORTRAIT, ROUND (approved design, 2026-10-30).

          `object-top` is load-bearing. Every portrait in this system is 3:4
          body art, and a circle centred on a 3:4 figure is a crop of their
          torso. Anchoring to the top puts the head in the circle, which is the
          same crop server/lib/characterPortraits.ts applies to the bytes.
        */}
        {/*
          THE BADGE FLOWER (Rye, 2026-10-30) sits behind the ring and the face,
          its petals overhanging the square, so the square gains a margin while
          there are petals to hold. The ring and the portrait let a click fall
          through to it, and the seal and the stage chip stay on top.
        */}
        <div className={`relative h-[128px] w-[128px] shrink-0 sm:h-[150px] sm:w-[150px] ${flower.length ? "my-6 sm:my-8" : "mb-2"}`}>
          <div className="absolute inset-0 rounded-full shadow-[0_0_40px_color-mix(in_srgb,var(--color-dash-gold)_25%,transparent)]" aria-hidden="true" />
          <BadgeFlower
            badges={flower}
            label={t({ message: `Your badges, ${heldCount} held. Open the roster and pick which show on your card.`, context: "profile hero, screen reader label of the badge flower" })}
            onOpen={() => setRoster(true)}
          />
          {/* A plain gold edge round the face. It measures nothing: a person's walk is the seed under the plate. */}
          <div className="pointer-events-none absolute inset-0 rounded-full border-[3px] border-dash-gold/70" aria-hidden="true" />
          <div className="pointer-events-none absolute inset-[6px] overflow-hidden rounded-full border-4 border-background bg-muted">
            {portrait("hero", primary)}
          </div>
          {/* Their Gene Keys seal, top right. Nothing while the module is off or nothing is saved. */}
          <MyGeneKeysSeal />
        </div>

        {/* The village's own name, and the season when it is known. A fork reads its own, or nothing. */}
        {eyebrow ? <p className="m-0 text-xs font-semibold uppercase tracking-widest text-dash-gold-lit">{eyebrow}</p> : null}
        <h1 id="hero-name" className="m-0 break-words font-display text-[40px] leading-[1.05] text-foreground sm:text-[52px]">
          {name}
        </h1>
        {primary ? (
          <p className="m-0 break-words text-[17px] font-medium text-dash-gold-lit sm:text-[19px]">
            {nameOf(primary.archetypeKey)}
            {subtitleOf(primary.archetypeKey) ? ` · ${subtitleOf(primary.archetypeKey)}` : ""}
          </p>
        ) : status === "loading" ? (
          <p role="status" className="m-0 text-base text-muted-foreground">
            <Trans context="ProfileHero, p">Reading your characters…
          </Trans></p>
        ) : status === "failed" ? (
          /* The failure branch that used to be the empty branch. Retry, and
             never the sentence that tells a member with six characters that
             they have none. */
          <p role="status" className="m-0 text-base text-muted-foreground">
            <Trans context="profile hero, when the characters failed to load">Your characters didn't load.</Trans>{" "}
            <button
              type="button"
              onClick={() => load()}
              className="min-h-11 font-medium text-foreground underline underline-offset-2"
            >
              <Trans context="ProfileHero, button">Retry
            </Trans></button>
          </p>
        ) : (
          <p className="m-0 text-base text-muted-foreground">
            <Trans context="ProfileHero, p">No character chosen yet.{" "}
            <Link href="/profile/characters" className="font-medium text-foreground underline underline-offset-2">
              Choose who you will be
            </Link></Trans>
          </p>
        )}
        {title ? <p className="m-0 font-medium break-words text-foreground">{title}</p> : null}
        <p className="m-0 break-words text-[15px] text-muted-foreground">
          {/* Every part is optional and the separators are joined, so a
              missing join date never leaves a stray middle dot. */}
          {[handle ? `@${handle}` : "", joinedLine, moonsOnLandPhrase(moons), rolesLine ?? ""].filter(Boolean).join(" · ")}
        </p>
        <MoonString moons={moons} className="justify-center" />
        {actions}
      </div>

      {keys ? <div className="mt-5">{keys}</div> : null}
      {stats ? <div className="mt-5">{stats}</div> : null}
      {about ? <div className="mt-5">{about}</div> : null}

      {/* The party: every character a member plays, one tap to put another in front. */}
      {party.length > 0 ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {party.map((c) => (
            /* The name is on the BUTTON, not inherited from the image's
               `alt`. `onError` replaces that image with a single letter,
               and `title` is only consulted when there is no content at
               all, so a portrait that failed to load used to rename this
               control to "S". */
            <button
              key={c.id}
              type="button"
              onClick={() => front(c.id)}
              aria-label={frontLabel(c.archetypeKey)}
              aria-pressed={c.isPrimary}
              title={frontLabel(c.archetypeKey)}
              className={`relative h-20 w-16 shrink-0 overflow-hidden rounded-xl border-[3px] bg-muted p-0 transition ${
                c.isPrimary
                  ? "border-dash-gold shadow-[0_0_18px_color-mix(in_srgb,var(--color-dash-gold)_60%,transparent)]"
                  : "border-foreground hover:border-dash-gold"
              }`}
            >
              {portrait("card", c)}
            </button>
          ))}
          <Link
            href="/profile/characters"
            className="flex h-20 flex-col items-center justify-center rounded-xl border-[1.5px] border-dashed border-border px-4 text-sm font-medium text-foreground hover:bg-muted"
          >
            <Trans context="ProfileHero, Link">Forge a character
            <span className="text-xs text-muted-foreground">Play as many as you like</span></Trans>
          </Link>
        </div>
      ) : null}
      {footer ? <div className="mt-4 flex justify-center">{footer}</div> : null}

      {/* ONE POLITE REGION FOR THIS PAGE. Fronting a character swaps the hero
          art, the name and the subtitle, and none of that was announced. The
          region is always in the DOM so a change to its text is spoken;
          rendering it only when there is something to say gives a reader
          nothing, because an inserted live region announces nothing. */}
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      <BadgeRoster
        open={roster}
        onOpenChange={setRoster}
        badges={flower}
        maxFeatured={maxFeatured ?? null}
        whose={null}
        editable
        onChanged={announceProfileChange}
      />
    </m.section>
  );
}
