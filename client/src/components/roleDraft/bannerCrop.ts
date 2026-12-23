/**
 * WHERE A PAINTING SITS IN A WIDE BANNER (23 Dec 2026): the board's cards on /roles/select show a strip about a quarter
 * of a painting's height, with the role's name over its lower half. The paintings are whole portraits, so the head is
 * near the top of one and near the foot of the next, and no single crop keeps every face. Each band is the
 * `object-position` height, in percent, that puts the head or the flower above the name, chosen by eye; a painting not
 * listed takes DEFAULT, which suits most. A role's own upload or its character's art keeps the top, where a face is.
 */
const DEFAULT = 20;
const BANDS: Record<number, string> = {
  10: "resplendent-quetzal great-green-macaw king-vulture montezuma-oropendola turquoise-browed-motmot brown-pelican boat-billed-heron guaria-morada",
  14: "white-tailed-deer",
  25: "ocelot turquoise-cotinga green-iguana green-sea-turtle northern-tamandua",
  30: "blue-morpho squirrel-monkey octopus eyelash-viper orange-collared-manakin red-eyed-tree-frog hawksbill-turtle leatherback-turtle bairds-tapir coffee-plant peach-palm",
  38: "hammerhead-shark green-and-black-poison-frog strawberry-poison-dart-frog violet-sabrewing hot-lips passion-flower heliconia",
  46: "three-toed-sloth jaguar jaguarundi magnificent-frigatebird",
  54: "central-american-spider-monkey tayra leafcutter-ants spotted-dolphin nine-banded-armadillo sea-star roosterfish sally-lightfoot-crab",
  60: "bottlenose-dolphin manta-ray",
  67: "collared-peccary spectacled-caiman spotted-eagle-ray parrotfish",
  72: "kinkajou",
  77: "american-crocodile olive-ridley-turtle yellow-bellied-sea-snake",
  88: "white-nosed-coati",
};
const HEIGHT = new Map(Object.entries(BANDS).flatMap(([y, slugs]) => slugs.split(" ").map((s) => [s, Number(y)] as const)));

/** The paintings with a height of their own, for the test. */
export const PLACED = Array.from(HEIGHT.keys());

/** The `object-position` for a painting's address in a wide banner. */
export function bannerCrop(paintingUrl: string): string {
  const slug = /([\w-]+)\.webp/.exec(paintingUrl)?.[1] ?? "";
  return `50% ${HEIGHT.get(slug) ?? DEFAULT}%`;
}
