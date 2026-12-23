/**
 * AN ICON FOR EVERY PAGE IN THE MENU (the lead, 25 Nov 2026: "just do the top pages, get some icons for them now,
 * and also consider putting these icons in the menu"; 27 Nov 2026: "getting each of the pages their own Menu icon
 * too ... regen, nature, animals, organic, regenerative, healing, family, future, sexy, clean").
 *
 * Keyed by the page's address, exactly as the menu and the bar name it, so the responsive bar and every menu read
 * the same one (routeIcons.ts). A folder of the menu (config/navNest.ts) is keyed `folder:<its name>` and a group
 * `group:<its glyph key>` (config/nav.ts, NavGroup `glyph`), so the folder and group rows draw a glyph too.
 *
 * The lead's picks of 25 Nov 2026 keep their places (Home, Quests, Roles, Circles, Gratitude, Events, Festivals,
 * Your path, the profile, Messages, the Feed, the map, Decisions and How we work together). Everything else is
 * the 27 Nov design pass, docs/MENU_GLYPHS.md, drawn in the living family's hand (components/sacred/living.tsx
 * and menuGlyphs.tsx). The four paths carry their glyphs on their menu entries (config/nav.ts) and need no row.
 * Loaded after the first paint (routeIcons.ts), so none of this is on the first page.
 */
import { createElement } from "react";
import { Settings2 } from "lucide-react";
import { TASK_BOARD_PATH } from "@shared/taskMenu";
import { Labyrinth, Lotus, Triad, Vesica, GoldenSpiral, SeedOfLife } from "@/components/sacred/glyphs";
import {
  Bloom,
  Canopy,
  Cell,
  CellRing,
  CouncilCircle,
  EarthshipDome,
  Feather,
  Firefly,
  Gathering,
  Gourd,
  GrowthRings,
  HeartLeaf,
  Held,
  LeafCompass,
  MushroomNetwork,
  OfferingHands,
  Pines,
  Seed,
  SeedEye,
  SeedGlint,
  SeedHand,
  SeedPin,
  SeedPod,
  SeedPodHome,
  Songbird,
  Splash,
  Sprout,
  SteppingStones,
  Sunrise,
  Taproot,
  TendingHands,
  TreeCrown,
  WovenBasket,
} from "@/components/sacred/living";
import { LIVING_STROKE } from "@/components/sacred/livingCore";
import {
  Constellation,
  FallingLeaf,
  Flock,
  Footprints,
  Graft,
  Hammock,
  HandDrum,
  HealingLeaf,
  KnotCord,
  Lantern,
  LeafBook,
  LeafLens,
  LeafSpeech,
  MapLeaf,
  MoonArc,
  Nest,
  OpenGate,
  PairedBirds,
  PoolDrops,
  Sapling,
  SealedLetter,
  SeedJars,
  SproutRow,
  Terraces,
  TreasureMap,
  Trowel,
  WingedLetter,
} from "@/components/sacred/menuGlyphs";
import type { RouteIcon } from "./routeIcons";

/** A sacred glyph (glyphs.tsx, a 1.5 line) drawn at the living family's 1.75, so a menu row of the two is one weight. */
const sacred = (Glyph: (p: { className?: string; strokeWidth?: number }) => unknown): RouteIcon => {
  const Icon = ({ className }: { className?: string }) => createElement(Glyph as never, { className, strokeWidth: LIVING_STROKE });
  return Icon;
};

export const ROUTE_ICON_SET: Readonly<Record<string, RouteIcon>> = {
  // The lead's picks, 25 Nov 2026.
  "/": EarthshipDome,
  "/quests": LeafCompass,
  "/roles": Cell,
  "/circles": CellRing,
  "/map/circles": CellRing,
  "/gratitude": HeartLeaf,
  "/events": Gathering,
  "/seasonal-festivals": Sunrise,
  "/profile": Sprout,
  "/path": SteppingStones,
  "/governance/how": CouncilCircle,
  "/governance/decisions": CouncilCircle,
  "/messages": Songbird,
  "/feed": Splash,
  "/map": SeedPin,

  // Village.
  "/places": MapLeaf,
  "/photographs": LeafLens,
  "/hidden-map": TreasureMap,
  "/housing": SeedPodHome,
  "/stay": Hammock,
  "/library": LeafBook,
  "/tools": Trowel,
  "/wallet": SeedPod,
  "/village-health": HealingLeaf,

  // Community.
  "/forum": LeafSpeech,
  "/sessions": HandDrum,
  "/rites": sacred(Lotus),
  "/introductions": PairedBirds,

  // Governance.
  "/governance": sacred(Vesica),
  "/governance/treasury": Gourd,
  "/season-plans": MoonArc,
  "/season-places": Sprout,
  "/funding-rounds": Pines,
  "/aligned": sacred(Triad),
  "/governance/work": TendingHands,
  "/propose": Seed,
  "/changes": Graft,
  "/powers": Nest,

  // Join.
  "/visit": Footprints,
  "/love-letter": SealedLetter,
  "/partner": OfferingHands,
  "/propose-quest": LeafCompass,
  "/opportunities": WovenBasket,
  "/work-with-us": SeedGlint,
  "/contribute": SeedHand,
  "/campaigns": PoolDrops,

  // About.
  "/how-we-create": sacred(GoldenSpiral),
  "/master-plan": Terraces,
  "/team": Flock,
  "/network": Constellation,
  "/game-mechanics": sacred(Labyrinth),
  "/village-email": WingedLetter,
  "/good-neighbor": Canopy,
  "/co-creators-guide": SeedEye,
  "/training": Sapling,
  "/resident-rights": Held,
  "/steward-rights": TreeCrown,
  "/exit-policy": FallingLeaf,
  "/feedback": Feather,
  "/modules": SeedJars,

  // Your account.
  "/journal": Feather,
  "/protocols": KnotCord,
  "/badges": Bloom,
  "/profile/settings": Settings2,
  "/journey-to-launch": GrowthRings,
  "/treasury": Gourd,
  "/project-history": Firefly,
  "/admin/review": sacred(SeedOfLife),
  "/admin": Settings2,
  [TASK_BOARD_PATH]: SproutRow,

  // The menu's folders, by name (config/nav.ts `sub`).
  "folder:Places and homes": EarthshipDome,
  "folder:Shared things": WovenBasket,
  "folder:Gatherings": Gathering,
  "folder:Welcoming": PairedBirds,
  "folder:This season": MoonArc,
  "folder:More in Governance": CouncilCircle,
  "folder:Choose your path": SteppingStones,
  "folder:Come and see": Footprints,
  "folder:Build with us": TendingHands,
  "folder:Fund the village": PoolDrops,
  "folder:Our story": Taproot,
  "folder:How we work": sacred(Labyrinth),
  "folder:Guides": Lantern,
  "folder:Your things": Seed,
  "folder:Running the village": sacred(SeedOfLife),

  // The menu's groups, by their glyph key (config/nav.ts, NavGroup `glyph`).
  "group:village": sacred(SeedOfLife),
  "group:community": MushroomNetwork,
  "group:governance": sacred(Triad),
  "group:join": OpenGate,
  "group:about": Taproot,
};
