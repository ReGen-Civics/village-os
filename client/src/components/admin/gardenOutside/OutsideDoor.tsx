/**
 * THE ONE DOOR THE MAIN CHUNK HOLDS TO THE OUTSIDE PLACES (client/src/lib/inGarden.tsx imports this, lazily).
 *
 * It holds nothing but a second lazy import, on purpose. The build writes, into the chunk that asks for a lazy
 * module, the list of every file that module needs, so they can be fetched together. Asked for from the main chunk,
 * OutsidePlace's list (the garden, its stylesheet, the story-page switches) landed in the main chunk every visitor
 * downloads and took the front door's first view over its budget. Asked for from here, that list lives in this
 * small chunk, which only an admin's browser ever fetches.
 */
import { lazy } from "react";

export default lazy(() => import("./OutsidePlace"));
