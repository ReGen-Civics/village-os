/**
 * THE CO-FOUNDER LINE AND THE INVESTOR DOOR (R16, R28, R29 item 8; research REC-02, REC-21, REC-24).
 *
 * Rye, 2026-12-12: "At the gate to mention those wanting to invest go a different route this is for those bringing
 * all forms of value and mandatory to bring a minimum amount of time so that everyone is a co-founder not passive
 * investors", and "this is at the pop up for crowdpooling ... investors go a different route this is for those who
 * are joining as co founders of the village and going to be part of making this all happen."
 *
 * So three things live here:
 *   - `CofounderPopup`: the notice that opens when someone opens crowdpooling, once per visit to a campaign;
 *   - `CofounderLine`: the same words, always on the page, never inside a collapsed block;
 *   - `DoorPair`: the co-founder door and the investor door at exactly the same size (the UK regulator's review asks
 *     that going on and leaving carry equal weight, research REC-21). The investor door is never an error colour.
 *
 * The words are the village's own when it wrote them (`disclaimer.text`), the platform's default otherwise
 * (words.ts `cofounderLine`).
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight, Users } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EYEBROW, NOTE } from "@/components/journey/look";
import { INVESTOR_ROUTE } from "./api";
import { cofounderLine } from "./words";

/**
 * The two doors' shared size. Both buttons take exactly these classes for their box and type, and differ only in
 * fill: the co-founder door gold, the investor door edged in the same gold. Tested by `Cofounder.test.tsx`.
 */
export const DOOR_SIZE = "jw-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-5 py-2 text-base font-semibold";
export const DOOR_FILLED = `${DOOR_SIZE} bg-notice text-background hover:bg-notice/90 disabled:opacity-50`;
export const DOOR_EDGED = `${DOOR_SIZE} border border-notice/70 text-notice hover:bg-notice/10 disabled:opacity-50`;

export function investorHref(url: string | null | undefined): string {
  return url && url.trim() ? url.trim() : INVESTOR_ROUTE;
}

/** The investor door. An outside address opens as a link; the platform's own page through the router. */
export function InvestorDoor({ url, label }: { url: string | null | undefined; label?: string }) {
  const { t } = useLingui();
  const href = investorHref(url);
  const words = label ?? t({ message: "Go to the investor route", context: "crowdpool: the investor door, research section 13" });
  return /^https?:\/\//.test(href) ? (
    <a href={href} className={DOOR_EDGED} data-investor-door="">
      {words}
    </a>
  ) : (
    <Link href={href} className={DOOR_EDGED} data-investor-door="">
      {words}
    </Link>
  );
}

/** Two doors side by side on a wide screen, stacked on a phone, always the same size. */
export function DoorPair({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-door-pair="">
      {children}
    </div>
  );
}

/** The words, always on the page. */
export function CofounderLine({ text, investorUrl, atSend = false }: { text: string | null; investorUrl: string | null; atSend?: boolean }) {
  const { i18n } = useLingui();
  const own = cofounderLine(i18n);
  const body = atSend ? own.atSend : text && text.trim() ? text.trim() : own.body;
  return (
    <p className={NOTE} data-cofounder-line={atSend ? "send" : "page"}>
      {body}
    </p>
  );
}

const seenKey = (slug: string) => `crowdpool-cofounder-notice:${slug}`;

function seenThisVisit(slug: string): boolean {
  try {
    return window.sessionStorage.getItem(seenKey(slug)) === "1";
  } catch {
    return false;
  }
}

/**
 * The notice that opens with crowdpooling. Once per visit (the browser tab's session), so a person building an offer
 * is not stopped again on every return to the campaign; the same words stay on the page and come back at Send.
 */
export function CofounderPopup({ slug, text, investorUrl }: { slug: string; text: string | null; investorUrl: string | null }) {
  const { t, i18n } = useLingui();
  const own = cofounderLine(i18n);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!seenThisVisit(slug)) setOpen(true);
  }, [slug]);
  const close = () => {
    try {
      window.sessionStorage.setItem(seenKey(slug), "1");
    } catch {
      /* private mode: the notice shows again next time, which is the safe side */
    }
    setOpen(false);
  };
  const body = text && text.trim() ? text.trim() : own.body;
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <DialogContent className="sheet-night max-h-[90vh] overflow-y-auto rounded-2xl border-border bg-card p-6 text-card-foreground shadow-sm sm:max-w-md sm:p-8" data-cofounder-popup="">
        <DialogHeader className="text-left">
          <p className={`${EYEBROW} inline-flex items-center gap-2`}>
            <Users className="size-4" aria-hidden="true" />
            {t({ message: "Before you start", context: "crowdpool co-founder pop-up: eyebrow" })}
          </p>
          <DialogTitle className="font-display text-2xl text-card-foreground">{own.heading}</DialogTitle>
          <DialogDescription className="text-base leading-relaxed text-card-foreground" data-cofounder-lead="">
            {own.lead}
          </DialogDescription>
          <p className="text-base leading-relaxed text-muted-foreground">{body}</p>
        </DialogHeader>
        <DoorPair>
          <button type="button" className={DOOR_FILLED} onClick={close} data-cofounder-continue="">
            {t({ message: "I'm joining as a co-founder", context: "crowdpool co-founder pop-up: the co-founder door" })}
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
          <InvestorDoor url={investorUrl} />
        </DoorPair>
      </DialogContent>
    </Dialog>
  );
}
