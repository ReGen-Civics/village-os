/**
 * A PAYMENT, A SEAT AND A TITLE GO TO THE PERSON WHO WAS FOUND.
 *
 * A route that is told whom something is for looks that person up first. From there on the person is the record: its id is
 * the one the route compares, stores and pays. Ids are compared after the lookup, and server/foundPerson.guard.test.ts
 * reads the routes for it.
 *
 * Null when nobody was named or nobody was found. Whether a member who left, or a standing example, may be meant is each
 * route's own question.
 */
export async function findPerson<P extends { id: string }>(members: { byId(id: string): Promise<P | null | undefined> }, named: unknown): Promise<P | null> {
  const id = typeof named === "string" ? named.trim() : "";
  return (id && (await members.byId(id))) || null;
}
