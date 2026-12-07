/**
 * NOBODY SIGNED IN ON /profile (7 Dec 2026): a visitor who came in through the portal has a profile of their own,
 * /visitor, with their applications, so "Profile" takes them there. Anyone else goes to sign in, as before.
 */
import { useEffect } from "react";
import { useLocation } from "wouter";
import { readEntranceStatus } from "@/lib/entranceStatus";

export default function ToVisitOrSignIn() {
  const [, go] = useLocation();
  useEffect(() => {
    let live = true;
    void readEntranceStatus().then((s) => {
      if (live) go(s?.verifiedVisitor ? "/visitor" : "/login", { replace: true });
    });
    return () => {
      live = false;
    };
  }, [go]);
  return null;
}
