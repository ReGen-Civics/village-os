/**
 * THE GREENHOUSE, the garden's place for every game control (design GREENHOUSE.md).
 *
 * Drawn only in the garden: Admin renders it on `?tab=modules` for a person in the garden, where the old shell sends
 * the same address out to the public library. With the village's garden dial off this file is never fetched.
 *
 * The shelf (step 3): what the village runs, in four rows, with the count line and the Next card.
 */
import Shelf from "./Shelf";
import { useGreenhouseWords } from "./greenhouseWords";

export default function GreenhousePlace() {
  const words = useGreenhouseWords();
  return (
    <div data-greenhouse="" className="flex flex-col gap-6">
      <Shelf words={words} hrefOf={(id) => `/modules/${encodeURIComponent(id)}`} />
    </div>
  );
}

/** The row of views and rooms, from this same chunk so the Greenhouse is one fetch. */
export { default as GreenhouseViews } from "./GreenhouseViews";
