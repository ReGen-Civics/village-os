/**
 * THE GREENHOUSE, the garden's place for every game control (design\GREENHOUSE.md, section 5.3).
 *
 * Drawn only in the garden: Admin renders it on `?tab=modules` for a person in the garden, where the old shell sends
 * the same address out to the public library. With the village's garden dial off this file is never fetched.
 *
 * Step 1 of the build: the door opens the Greenhouse and stays in the garden. The body is the public library's own
 * (pages/Modules.tsx, split into a body and its Layout with nothing visible changed), drawn inside the frame.
 */
import { ModuleLibraryBody } from "@/pages/Modules";

export default function GreenhousePlace() {
  return (
    <div data-greenhouse="">
      <ModuleLibraryBody />
    </div>
  );
}

/** The row of views and rooms, from this same chunk so the Greenhouse is one fetch. */
export { default as GreenhouseViews } from "./GreenhouseViews";
