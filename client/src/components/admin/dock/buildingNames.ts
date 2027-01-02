/** The garden's names for its buildings, handed to the guide's map of Admin (adminHelperTabs.ts) as the garden loads. */
import { i18n } from "@lingui/core";
import { nameBuildings } from "../adminHelperTabs";
import { GARDEN_PLACES } from "../garden/places";

nameBuildings((place) => (place in GARDEN_PLACES ? i18n._(GARDEN_PLACES[place as keyof typeof GARDEN_PLACES].name) : ""));
