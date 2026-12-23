/**
 * WHERE A PAINTING SITS IN A WIDE BANNER (23 Dec 2026): the board's cards on /roles/select show a strip about a quarter
 * of a painting's height, with the role's name over its lower half. The paintings are whole portraits, so the head is
 * near the top of one and near the foot of the next, and no single crop keeps every face. Each band is the
 * `object-position` height, in percent, that puts the head or the flower above the name, chosen by eye; a painting not
 * listed takes DEFAULT, which suits most. A role's own upload or its character's art keeps the top, where a face is.
 */
const DEFAULT = 20;
const BANDS: Record<number, string> = {
  10: "white-tailed-deer resplendent-quetzal great-green-macaw king-vulture montezuma-oropendola turquoise-browed-motmot brown-pelican boat-billed-heron guaria-morada",
  25: "bairds-tapir",
  30: "blue-morpho squirrel-monkey violet-sabrewing strawberry-poison-dart-frog octopus eyelash-viper orange-collared-manakin red-eyed-tree-frog hawksbill-turtle coffee-plant peach-palm",
  38: "hammerhead-shark green-and-black-poison-frog hot-lips passion-flower heliconia",
  46: "three-toed-sloth central-american-spider-monkey leafcutter-ants spotted-dolphin tayra jaguar jaguarundi magnificent-frigatebird",
  54: "nine-banded-armadillo sea-star roosterfish sally-lightfoot-crab",
  60: "collared-peccary kinkajou bottlenose-dolphin manta-ray spotted-eagle-ray parrotfish spectacled-caiman",
  70: "olive-ridley-turtle american-crocodile yellow-bellied-sea-snake",
  78: "white-nosed-coati",
};
const HEIGHT = new Map(Object.entries(BANDS).flatMap(([y, slugs]) => slugs.split(" ").map((s) => [s, Number(y)] as const)));

/** The paintings with a height of their own, for the test. */
export const PLACED = Array.from(HEIGHT.keys());

/** The `object-position` for a painting's address in a wide banner. */
export function bannerCrop(paintingUrl: string): string {
  const slug = /([\w-]+)\.webp/.exec(paintingUrl)?.[1] ?? "";
  return `50% ${HEIGHT.get(slug) ?? DEFAULT}%`;
}
