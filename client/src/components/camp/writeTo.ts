import { cleanAddress } from "@shared/camp";

/** The email addresses in the hosts' own words, in the order they wrote them, each once. What only looks like one is left out, and so is a web link: a map or a profile may hold an "@". */
export function emailsIn(words: string): string[] {
  const found = words.replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ").split(/[\s<>",;:()[\]\\]+/).map((w) => cleanAddress(w.replace(/^[.'\u2018\u201c]+|[.!?'\u2019\u201d]+$/g, "")));
  return found.filter((a, i) => a && !a.includes("/") && found.indexOf(a) === i);
}

/** A letter to every one of them, with the camp's name on it. The guest's own mail opens it, and nothing is sent until they send it. */
export const letterTo = (to: readonly string[], subject: string): string => `mailto:${to.map((a) => a.split("@").map(encodeURIComponent).join("@")).join(",")}?subject=${encodeURIComponent(subject)}`;
