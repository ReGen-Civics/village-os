/** The name a file somebody sent is saved under: their own when it ends as the file we kept does, else with that ending added, so the name always says what the file is. */
export function savedFileName(kept: string, sent: unknown): string {
  const ending = /\.[a-z0-9]+$/i.exec(kept)?.[0].toLowerCase();
  const name = String(sent ?? "").trim();
  if (!name || !ending) return kept;
  return name.toLowerCase().endsWith(ending) ? name : `${name}${ending}`;
}
