/**
 * "WHAT GOES WITH THIS" (the fix desk, spec 2.2 step 4): every field of the page's state the report carries, in plain
 * words, one line each, read off the very object that is sent. A field added to ReportContext without a line here is a
 * compile error (`lines` below names each key), so the list can never say less than the report holds.
 */
import { useLingui } from "@lingui/react/macro";
import type { ReportContext } from "@shared/fixDeskContext";
import { HINT } from "@/components/journey/look";

type Line = { key: keyof ReportContext | "view"; text: string; more?: string[] };

export default function ContextList({ context }: { context: ReportContext }) {
  const { t } = useLingui();
  const c = context;
  const path = c.path;
  const w = c.viewport.w;
  const h = c.viewport.h;
  const dpr = c.viewport.dpr;
  const scrolled = c.scrollY;
  const errorCount = c.errors.length;
  const at = new Date(c.capturedAt).toLocaleString();
  const place = c.view?.place ?? "";
  const view = c.view?.view ?? "";
  const tab = c.view?.tab ?? "";
  const viewWords = [place, view, tab].filter(Boolean).join(", ");
  const none = t({ message: "not known", context: "fix desk, what goes with this: a detail the page could not read" });
  const browser = c.browser || none;
  const bundle = c.bundle || none;
  const locale = c.locale && c.locale !== "und" ? c.locale : none;

  // Keyed by every field of the context: one missing is a compile error.
  const lines: Record<keyof ReportContext, Line | null> = {
    v: null,
    path: { key: "path", text: t({ message: `The page: ${path}`, context: "fix desk, what goes with this: the page's address, without anything after it" }) },
    view: viewWords ? { key: "view", text: t({ message: `The Admin view: ${viewWords}`, context: "fix desk, what goes with this: the place, view and tab on Admin" }) } : null,
    viewport: { key: "viewport", text: t({ message: `Your window: ${w} by ${h} pixels, screen sharpness ${dpr}`, context: "fix desk, what goes with this: the window's size, and how many screen dots make one pixel (the device pixel ratio)" }) },
    touch: { key: "touch", text: c.touch ? t({ message: "You use a touch screen", context: "fix desk, what goes with this" }) : t({ message: "You use a mouse or a trackpad", context: "fix desk, what goes with this" }) },
    theme: { key: "theme", text: c.theme === "dark" ? t({ message: "The page is dark", context: "fix desk, what goes with this: the colour mode" }) : t({ message: "The page is light", context: "fix desk, what goes with this: the colour mode" }) },
    locale: { key: "locale", text: t({ message: `Your language: ${locale}`, context: "fix desk, what goes with this" }) },
    browser: { key: "browser", text: t({ message: `Your browser: ${browser}`, context: "fix desk, what goes with this: the browser's name, version and system" }) },
    bundle: { key: "bundle", text: t({ message: `The version of the site you loaded: ${bundle}`, context: "fix desk, what goes with this" }) },
    scrollY: { key: "scrollY", text: t({ message: `How far down the page you were: ${scrolled} pixels`, context: "fix desk, what goes with this" }) },
    errors: {
      key: "errors",
      text:
        errorCount === 0
          ? t({ message: "Errors on this page: none", context: "fix desk, what goes with this" })
          : t({ message: `Errors on this page, the last ${errorCount}:`, context: "fix desk, what goes with this: the page's recent error messages follow" }),
      more: c.errors.map((e) => e.message),
    },
    failed: {
      key: "failed",
      text:
        c.failed.length === 0
          ? t({ message: "Requests to the village that failed: none recorded", context: "fix desk, what goes with this" })
          : t({ message: "Requests to the village that failed:", context: "fix desk, what goes with this: a list of addresses follows" }),
      more: c.failed.map((f) => `${f.method} ${f.path} ${f.status}`),
    },
    trail: {
      key: "trail",
      text: t({ message: "The pages you opened, the last five:", context: "fix desk, what goes with this: a list of page addresses follows" }),
      more: c.trail,
    },
    capturedAt: { key: "capturedAt", text: t({ message: `When: ${at}`, context: "fix desk, what goes with this: the moment the details were read" }) },
  };

  return (
    <details className="rounded-xl border border-border bg-card p-3" data-fix-desk-context="">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-card-foreground">
        {t({ message: "What goes with this", context: "fix desk: opens the list of page details sent with a report" })}
      </summary>
      <ul className="mt-2 list-none space-y-1.5 p-0 text-sm text-card-foreground">
        {Object.values(lines).map((l) =>
          l ? (
            <li key={l.key} data-context-line={l.key}>
              {l.text}
              {l.more?.length ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
                  {l.more.map((m, i) => (
                    <li key={i} className="break-words">
                      {m}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ) : null,
        )}
      </ul>
      <p className={`${HINT} mt-2`}>
        {t({ message: "Never your name, what you typed anywhere else, or anything stored on this device.", context: "fix desk, what goes with this: what is never sent" })}
      </p>
    </details>
  );
}
