/**
 * THE FIX DESK'S PANEL, the lazy half of FixDeskRoot (spec 2.2 and 2.3). It presents the way the guide's panel
 * presents the form today (companionStanding.tsx's CompanionsDialog): a bottom sheet on a phone, a right-hand panel
 * from `md` up, on the sheet's night, with Escape, a close button, and Tab kept inside.
 *
 * Three views: the form (GuideFeedback), "Your reports", and one report's card. The panel takes pictures of its own,
 * so it says `data-takes-pictures` and the root's paste listener leaves a paste inside it alone.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { X } from "lucide-react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { useGuideName } from "@/hooks/useGuideName";
import { keepFocusIn, useCompanions } from "@/components/profileDash/companionStanding";
import { SCARLET_LOOK } from "@shared/companionItems";
import GuideFeedback from "./GuideFeedback";
import { ReportCard, YourReportsList, useMine } from "./YourReports";
import { clearHash, REPORT_HASH, type DeskOpen } from "./FixDeskRoot";
import { buildReportContext } from "./fixDeskContext";
import type { ReportContext } from "@shared/fixDeskContext";

type View = { at: "form" } | { at: "reports" } | { at: "report"; id: string };

/** The reports half, which reads the list once it is first shown. */
function Reports({ view, setView, onClose, onForm }: { view: Extract<View, { at: "reports" } | { at: "report" }>; setView: (v: View) => void; onClose: () => void; onForm: () => void }) {
  const { mine, reload } = useMine();
  // The door to the page of fixes closes the panel as it goes, so the page is not under it.
  if (view.at === "reports") return <YourReportsList mine={mine} reload={reload} onOpen={(id) => setView({ at: "report", id })} onLeave={onClose} onBack={onForm} />;
  const report = mine.state === "ok" ? (mine.items.find((r) => r.id === view.id) ?? null) : null;
  return (
    <ReportCard
      key={view.id}
      report={report}
      mine={mine}
      onBack={() => {
        // The card is closing: a reload must not open it again.
        if (REPORT_HASH.test(window.location.hash)) clearHash();
        setView({ at: "reports" });
      }}
      onChanged={reload}
    />
  );
}

export default function FixDeskPanel({ open, onClose }: { open: DeskOpen; onClose: () => void }) {
  const { t } = useLingui();
  const auth = useOptionalAuth();
  const signedIn = !!auth?.user;
  const { name: guide } = useGuideName();
  const { army } = useCompanions(signedIn);
  const personal = army?.find((c) => c.scope === "personal") ?? null;
  const face = personal ? { look: personal.look, url: personal.lookUrl } : { look: SCARLET_LOOK, url: null };

  // The reading taken at the press, checked and scrubbed into the report's context once, here in the lazy chunk.
  const [context] = useState<ReportContext | null>(() => (open.start === "form" ? buildReportContext(open.capture) : null));
  const [view, setView] = useState<View>(open.start === "form" ? { at: "form" } : open.report ? { at: "report", id: open.report } : { at: "reports" });
  // A notification's link to another report while the panel is open moves the card to it.
  useEffect(() => {
    if (open.start === "reports" && open.report) setView({ at: "report", id: open.report });
  }, [open]);

  const [aside, setAside] = useState<false | "pill" | "hidden">(false);
  const asideNow = useRef(aside);
  asideNow.current = aside;
  const shut = useRef(onClose);
  shut.current = onClose;
  const box = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") return keepFocusIn(box.current, e);
      if (e.key !== "Escape") return;
      // Escape while stepped aside brings the draft back; it never throws the draft away.
      if (asideNow.current) setAside(false);
      else shut.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // Focus goes back where the press came from.
      if (before && document.contains(before)) window.setTimeout(() => before.focus(), 0);
    };
  }, []);

  /*
   * BACK FROM "YOUR REPORTS" TO THE FORM (the live test of 1.4.47: the list was a dead end). The form stays mounted,
   * hidden, while the list is shown, so the picture, its marks and the words are all still there when the person comes
   * back; focus returns to the door they left by. A panel opened on a report (a notification's link) has no form yet,
   * and Back opens one, reading the page now.
   */
  const [formOn, setFormOn] = useState(open.start === "form");
  const [backToForm, setBackToForm] = useState(false);
  const toForm = () => {
    if (REPORT_HASH.test(window.location.hash)) clearHash();
    setFormOn(true);
    setView({ at: "form" });
    setBackToForm(true);
  };
  useEffect(() => {
    if (!backToForm || view.at !== "form") return;
    setBackToForm(false);
    const door = box.current?.querySelector<HTMLElement>("[data-your-reports-door]");
    (door ?? closeBtn.current)?.focus();
  }, [backToForm, view]);

  const title = t({ message: "Fixes & features", context: "fix desk: the eyebrow over its panels" });

  return (
    <div className={`fixed inset-0 z-[72] ${aside ? "pointer-events-none" : ""}`} data-fix-desk="" data-takes-pictures="">
      {/* The scrim: a click outside closes the panel. It is no button and is hidden from assistive tech, so the only
          way to close the panel read aloud is the named close button (the live test found an unnamed button here). */}
      <div aria-hidden="true" tabIndex={-1} onClick={onClose} data-fix-desk-scrim="" className={`absolute inset-0 h-full w-full cursor-default bg-black/40 ${aside ? "invisible" : ""}`} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-scene=""
        className={`sheet-night absolute inset-x-0 bottom-[var(--kb,0px)] max-h-[min(88vh,calc(var(--vvh,100vh)-1rem))] overflow-y-auto rounded-t-2xl border border-border bg-background p-4 shadow-sm sm:p-6 md:top-0 md:bottom-[var(--kb,0px)] md:left-auto md:max-h-none md:w-[34rem] md:rounded-none md:rounded-l-2xl ${aside ? "invisible" : ""}`}
      >
        <div className="mb-2 flex justify-end">
          <button
            ref={closeBtn}
            type="button"
            onClick={onClose}
            aria-label={t({ message: "Close Fixes & features", context: "fix desk: the panel's close button, read aloud" })}
            className="jw-btn inline-flex size-11 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {formOn ? (
          <div hidden={view.at !== "form"}>
            <GuideFeedback
              guide={guide}
              face={face}
              aside={aside}
              onAside={setAside}
              onClose={onClose}
              context={context}
              shot={open.start === "form" ? open.shot : null}
              prefill={open.start === "form" ? open.prefill : undefined}
              onReports={signedIn ? () => setView({ at: "reports" }) : undefined}
            />
          </div>
        ) : null}
        {view.at === "form" ? null : <Reports view={view} setView={setView} onClose={onClose} onForm={toForm} />}
      </div>
    </div>
  );
}
