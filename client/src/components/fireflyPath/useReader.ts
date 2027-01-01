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

/** Signing out with a form open reads the page again, so nothing they wrote stays on it for whoever comes next. */
export function useFreshPageFor(reader: string): void {
  const before = useRef(reader);
  useEffect(() => {
    if (before.current && before.current !== reader) window.location.reload();
    before.current = reader;
  }, [reader]);
}
