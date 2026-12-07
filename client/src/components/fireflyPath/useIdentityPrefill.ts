/**
 * WHO IS APPLYING, ALREADY FILLED IN, AND STILL THEIRS TO CHANGE.
 *
 *   - a guest who is signed in: their own name and address
 *   - a visitor who came in through the portal (7 Dec 2026): the name and the address they gave and confirmed there.
 *     The visitor profile finds an application by its address, so the same one links the two.
 *
 * Only an empty field is filled, so a restored draft or what they typed always wins.
 */
import { useEffect } from "react";
import { readEntranceStatus } from "@/lib/entranceStatus";

type Setter = (f: (now: string) => string) => void;

export function useIdentityPrefill(me: { name?: unknown; email?: unknown } | null, setName: Setter, setEmail: Setter): void {
  useEffect(() => {
    if (me) {
      setName((n) => n || String(me.name ?? ""));
      setEmail((e) => e || String(me.email ?? ""));
      return;
    }
    let live = true;
    void readEntranceStatus()
      .then((s) => (s?.verifiedVisitor ? fetch("/api/visitor/me", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)) : null))
      .then((v) => {
        if (!live || !v) return;
        const p = v.profile ?? v;
        if (typeof p?.name === "string") setName((n) => n || p.name);
        if (typeof p?.email === "string") setEmail((e) => e || p.email);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
}
