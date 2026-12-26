/**
 * WHO IS READING, so a browser several people use offers each of them their own words and nobody else's
 * (unfinished.ts `isTheirs`), and so a form can fill in their name and address:
 *
 *   - the account signed in;
 *   - a visitor who came in through the portal: the name and the address they gave and confirmed there. The visitor
 *     profile finds an application by its address, so the same one links the two;
 *   - else nobody we know, with no address.
 *
 * `undefined` while it is asked. Null when somebody is known here and who it is could not be read: the page then says it did
 * not load, and shows no words of anybody's.
 */
import { useEffect, useRef, useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { gateHinted, readEntranceStatus } from "@/lib/entranceStatus";
import { freshPage } from "@/lib/freshPage";
import { authToken } from "@/lib/gameApi";

export interface Reader {
  name: string;
  email: string;
}
const NOBODY: Reader = { name: "", email: "" };
const readerOf = (o: { name?: unknown; email?: unknown }): Reader => ({ name: String(o.name ?? ""), email: String(o.email ?? "") });

async function visitor(): Promise<Reader | null> {
  const status = await readEntranceStatus();
  if (!status?.verifiedVisitor) return status && NOBODY;
  const res = await fetch("/api/visitor/me", { credentials: "same-origin" }).catch(() => null);
  const profile = res?.ok ? (await res.json().catch(() => null))?.profile : null;
  if (profile?.email) return readerOf(profile);
  // Told plainly that no visitor is known here: nobody. Anything else is a miss, and trying again may answer.
  return res?.status === 401 || res?.status === 404 ? NOBODY : null;
}

export function useReader(): Reader | null | undefined {
  const auth = useOptionalAuth();
  const me = auth?.user;
  // With no entrance kept, no visitor has proved an address.
  const [visiting, setVisiting] = useState<Reader | null | undefined>(() => (gateHinted() ? undefined : NOBODY));
  const askEntrance = !me && !auth?.loading;
  useEffect(() => {
    if (!askEntrance || !gateHinted()) return;
    let live = true;
    void visitor().then((v) => live && setVisiting(v));
    return () => {
      live = false;
    };
  }, [askEntrance]);
  if (me) return readerOf(me);
  // A sign-in kept through a dropped line: somebody, and we cannot say who.
  if (askEntrance && authToken()) return null;
  return askEntrance ? visiting : undefined;
}

/**
 * SIGNING OUT WITH A FORM OPEN LEAVES NOTHING OF THEIRS ON IT. True from the very draw in which the reader we knew is gone,
 * or is somebody else: the page then shows none of their words and keeps none, and is read again (lib/freshPage.ts). Until
 * the new page comes this one still runs, so everything that keeps words asks this first.
 *
 * Signing out in another tab counts, and so does coming Back to a page the browser had put aside.
 */
export function useFreshPageFor(reader: string): boolean {
  const known = useRef(reader);
  const [away, setAway] = useState(false);
  const left = away || (!!known.current && known.current !== reader);
  useEffect(() => {
    if (left) return freshPage();
    known.current = reader;
    if (!reader || !authToken()) return;
    const look = () => setAway(!authToken());
    const when = ["storage", "pageshow"];
    when.forEach((e) => window.addEventListener(e, look));
    return () => when.forEach((e) => window.removeEventListener(e, look));
  }, [left, reader]);
  return left;
}
