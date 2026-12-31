/**
 * THE CAMP'S PICTURES (the lead, 31 Dec 2026: "way more images of what the camp may look like"). The hosts keep them as
 * one text, a picture on each line: the day it belongs to, its address, what it shows, and the same in Spanish, with
 * `|` between them. A line with no day is for the camp as a whole. A line that names no day of the camp, or no address a
 * page may load, draws nothing. The picture itself stands where it is kept: the village's own uploads, or an https page.
 */
import type { Day } from "./camp";

export interface CampPicture {
  day: Day | "";
  url: string;
  alt: string;
  altEs: string;
}
/** How many a camp shows. */
export const PICTURES = 40;

/** An https address, or one on the village's own site. Never another scheme, and never one that breaks out of its line. */
const LOADS = /^(?:https:\/\/[^\s/|\\]+\/|\/(?!\/))[^\s|\\]*$/;

export function campPictures(text: string, days: readonly Day[]): CampPicture[] {
  return text
    .split("\n")
    .map((l) => l.split("|").map((x) => x.trim()))
    .filter(([day = "", url = ""]) => (day === "" || days.includes(day)) && LOADS.test(url))
    .map(([day = "", url = "", alt = "", altEs = ""]) => ({ day, url, alt, altEs }))
    .slice(0, PICTURES);
}
