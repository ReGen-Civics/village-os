/** A letter to every one of them, with the camp's name on it. The guest's own mail opens it, and nothing is sent until they send it. */
export const letterTo = (to: readonly string[], subject: string): string => `mailto:${to.map((a) => a.split("@").map(encodeURIComponent).join("@")).join(",")}?subject=${encodeURIComponent(subject)}`;
