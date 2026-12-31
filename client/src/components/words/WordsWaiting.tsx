/**
 * WORDS WAITING (docs/EDIT_WORDS_SPEC.md 2.4): one list, drawn in two places. As a sheet it opens from the bar's count on
 * any page (so it works for an admin whose device still uses the old admin); as a view it is the Greenhouse's "Words".
 * The Greenhouse file only mounts it.
 *
 *   Waiting       what goes live at the publish hour, each with Undo; a drafted translation with Yes and a way to change it
 *   Live          every change in force, each with Put back the platform's words
 *   Needs a look  changes whose sentence no longer exists after an update, each with Dismiss
 *   History       who changed what and when, newest first
 *   Your own words  the same for the words the village writes itself, with Put back, and its library of writing choices
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { X } from "lucide-react";
import BreathingLoader from "@/components/natural/BreathingLoader";
import {
  BTN_NOTICE,
  BTN_PRIMARY,
  BTN_SECONDARY,
  CHIP_SOFT,
  EYEBROW,
  H2,
  HINT,
  LABEL,
  NOTE,
  TAB,
  TAB_ON,
  TILE,
} from "@/components/journey/look";
import {
  dismissChange,
  publishNow,
  saveWords,
  undoChange,
  yesChange,
  type WordsDesk,
  type WordsRow,
} from "./wordsApi";
import { useHolder } from "@/i18n/holderWords";
import { useWordsDesk } from "./wordsDesk";
import { useEscape, useFocusBack } from "./wordsKeys";
import WordsEditor, { type EditorTarget } from "./WordsEditor";
import VillageHistory from "./VillageHistory";

type Tab = "waiting" | "live" | "lost" | "history" | "village";

/** The hour as a person reads it: 04:00. */
export const hourText = (hour: number): string =>
  `${String(hour).padStart(2, "0")}:00`;

/**
 * Does the next publish fall on the village's own today? The daily publish takes a change made before today's hour and
 * leaves one made after it for the next day, so the sentence over the list says "today" or "tomorrow" from the server's
 * own `nextPublishAt`, never from the hour alone. Anything it cannot tell reads as the day it names no day for.
 */
export function publishDay(
  next: string | null | undefined,
  timezone: string,
  now: Date = new Date()
): "today" | "tomorrow" | "unknown" {
  if (!next) return "unknown";
  try {
    const day = (d: Date) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(d);
    const at = new Date(next);
    if (Number.isNaN(at.getTime())) return "unknown";
    return day(at) === day(now) ? "today" : "tomorrow";
  } catch {
    return "unknown";
  }
}

/**
 * A sentence as a person reads it in the list: a part the app fills in (`{0}`, `{name}`) is a small "…" mark with its
 * meaning read aloud, so "{0} quest{1} shown" reads as "… quest… shown". The box in the editor keeps the real names,
 * because there they must be typed back.
 */
export function WithParts({ text, label }: { text: string; label: string }) {
  const pieces = text.split(/(\{[A-Za-z0-9_]+\})/);
  return (
    <>
      {pieces.map((p, i) =>
        i % 2 === 1 ? (
          <span key={i} role="img" aria-label={label} title={label} className="mx-0.5 rounded-full bg-muted px-1.5 text-muted-foreground" data-words-part="">
            …
          </span>
        ) : (
          p
        ),
      )}
    </>
  );
}

function Row({
  row,
  children,
  extra,
}: {
  row: WordsRow;
  children?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  const { t, i18n } = useLingui();
  // A drafted translation has no person behind it: the model wrote it from the English change. It read "a former
  // member" until 7 Dec 2026, which named nobody who had left.
  const who =
    row.madeBy?.name ??
    (row.drafted
      ? t({
          message: "Drafted from the English change",
          context: "edit words: who made a change, for a translation a model drafted",
        })
      : t({
          message: "a former member",
          context: "edit words: who made a change, when they have left",
        }));
  const when = new Date(row.madeAt).toLocaleString(i18n.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const back = t({
    message: "The platform's words go back.",
    context: "edit words: a change that puts the platform's words back",
  });
  const part = t({
    message: "a part the app fills in",
    context: "edit words: read aloud for a fixed part in the list of changes",
  });
  return (
    <li className={`${TILE} flex flex-col gap-2`} data-words-row={row.state}>
      {row.pagePath ? <p className={HINT}>{row.pagePath}</p> : null}
      <div>
        <p className={HINT}>
          {t({
            message: "The platform's words",
            context: "edit words: the label over the platform's own words",
          })}
        </p>
        <p className="text-sm text-muted-foreground">
          <WithParts text={row.sourceText} label={part} />
        </p>
      </div>
      <div>
        <p className={HINT}>
          {t({
            message: "The new words",
            context: "edit words: the label over the words the change makes",
          })}
        </p>
        <p className="text-base font-semibold text-foreground">
          {row.wordsText === null ? back : <WithParts text={row.wordsText} label={part} />}
        </p>
      </div>
      <p className={HINT}>
        {who}, {when}
      </p>
      {extra}
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </li>
  );
}

export function WordsWaitingList({
  desk,
  reload,
  onChange,
}: {
  desk: WordsDesk;
  reload: () => Promise<unknown>;
  onChange: (row: WordsRow) => void;
}) {
  const { t } = useLingui();
  const [tab, setTab] = useState<Tab>("waiting");
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [said, setSaid] = useState("");

  const act = async (
    key: string,
    run: () => Promise<
      { ok: true; data?: unknown } | { ok: false; error: string }
    >,
    done?: string
  ) => {
    setBusy(key);
    setProblem("");
    setSaid("");
    const r = await run();
    if (!r.ok) setProblem(r.error);
    else if (done) setSaid(done);
    await reload();
    setBusy(null);
  };

  const stateWords = (state: string): string => {
    switch (state) {
      case "waiting":
        return t({
          message: "Waiting",
          context: "edit words: the list's tab of changes not yet live",
        });
      case "live":
        return t({
          message: "Live",
          context: "edit words: the list's tab of changes in force",
        });
      case "withdrawn":
        return t({
          message: "Withdrawn",
          context: "edit words: a change someone took back before it went live",
        });
      case "replaced":
        return t({
          message: "Replaced by a newer change",
          context: "edit words: a change a later one took the place of",
        });
      case "lost":
        return t({
          message: "Needs a look",
          context:
            "edit words: the list's tab of changes whose sentence is gone",
        });
      case "dismissed":
        return t({
          message: "Dismissed",
          context: "edit words: a lost change someone let go",
        });
      default:
        return state;
    }
  };

  // A put-back that was published ends as `replaced` with the time it went live: the platform's words came back.
  // It read "Replaced by a newer change" until 7 Dec 2026, when nothing newer existed.
  const historyWords = (row: WordsRow): string =>
    row.state === "replaced" && row.wordsText === null && row.liveAt
      ? t({
          message: "The platform's words are back",
          context: "edit words: a put-back that went live, in the history",
        })
      : stateWords(row.state);

  const hour = hourText(desk.publishHour);
  const day = publishDay(desk.nextPublishAt, desk.timezone);
  const offersSpanish = "es" in (desk.mine ?? {});
  const tabs: Array<[Tab, string, number | null]> = [
    [
      "waiting",
      t({
        message: "Waiting",
        context: "edit words: the list's tab of changes not yet live",
      }),
      desk.waiting.length,
    ],
    [
      "live",
      t({
        message: "Live",
        context: "edit words: the list's tab of changes in force",
      }),
      desk.live.length,
    ],
    [
      "lost",
      t({
        message: "Needs a look",
        context: "edit words: the list's tab of changes whose sentence is gone",
      }),
      desk.lost.length,
    ],
    [
      "history",
      t({
        message: "History",
        context: "edit words: the list's tab of everything that happened",
      }),
      desk.history.length,
    ],
    [
      "village",
      t({
        message: "Your own words",
        context: "edit words: the list's tab of changes to the words the village writes itself",
      }),
      null,
    ],
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* When the waiting changes go live, and the founder's Publish now, only while something waits (mobile pass,
          7 Dec 2026: "These go live today" stood over an empty list). */}
      {desk.waiting.length > 0 ? (
      <div className="flex flex-col gap-2">
        <p className={NOTE} data-words-golive={day}>
          {day === "today"
            ? t({
                message: `These go live for everyone today at ${hour}`,
                context: "edit words: when waiting changes go live, later today",
              })
            : day === "tomorrow"
              ? t({
                  message: `These go live for everyone tomorrow at ${hour}`,
                  context:
                    "edit words: when waiting changes go live, after today's publish hour has passed",
                })
              : t({
                  message: `These go live for everyone at ${hour}`,
                  context: "edit words: when waiting changes go live",
                })}
        </p>
        {desk.canPublishNow ? (
          <button
            type="button"
            className={`${BTN_PRIMARY} self-start`}
            disabled={busy !== null || desk.waiting.every(r => r.drafted)}
            onClick={() =>
              void act("publish", async () => {
                const r = await publishNow();
                if (r.ok) {
                  const published = r.data.published;
                  setSaid(
                    t({
                      message: `Published. ${published} now live.`,
                      context: "edit words: said after Publish now",
                    })
                  );
                }
                return r;
              })
            }
          >
            {t({
              message: "Publish now",
              context:
                "edit words: a founder makes every waiting change live at once",
            })}
          </button>
        ) : null}
      </div>
      ) : null}

      <div
        role="tablist"
        aria-label={t({
          message: "Words lists",
          context: "edit words: the list's tabs, read aloud",
        })}
        className="grid grid-cols-2 gap-1 sm:flex sm:flex-wrap"
      >
        {tabs.map(([key, label, n]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`words-tab-${key}`}
            aria-selected={tab === key}
            aria-controls="words-panel"
            onClick={() => setTab(key)}
            className={tab === key ? TAB_ON : TAB}
          >
            {label}
            {n === null ? null : <span className={CHIP_SOFT}>{n}</span>}
          </button>
        ))}
      </div>

      <div
        role="status"
        aria-live="polite"
        className={said || problem ? "flex flex-col gap-1" : "sr-only"}
      >
        {said ? <p className={NOTE}>{said}</p> : null}
        {problem ? <p className="text-sm text-destructive">{problem}</p> : null}
      </div>

      <div
        role="tabpanel"
        id="words-panel"
        aria-labelledby={`words-tab-${tab}`}
      >
        {tab === "waiting" ? (
          desk.waiting.length === 0 ? (
            <p className={NOTE}>
              {t({
                message: "Nothing is waiting.",
                context: "edit words: the list when no change is waiting",
              })}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {desk.waiting.map(row => (
                <Row
                  key={row.id}
                  row={row}
                  extra={
                    row.drafted ? (
                      <p className={HINT}>
                        {t({
                          message:
                            "Drafted for you. It does not go live until you say yes.",
                          context: "edit words: a translation a model drafted",
                        })}
                      </p>
                    ) : offersSpanish &&
                      row.locale === "en" &&
                      !desk.waiting.some(
                        r => r.msgId === row.msgId && r.locale !== "en"
                      ) ? (
                      <p className={HINT}>
                        {t({
                          message: "Spanish keeps its old words.",
                          context:
                            "edit words: no Spanish was drafted for this change",
                        })}
                      </p>
                    ) : null
                  }
                >
                  {row.drafted ? (
                    <>
                      <button
                        type="button"
                        disabled={busy !== null}
                        className={BTN_PRIMARY}
                        onClick={() =>
                          void act(row.id, () => yesChange(row.id))
                        }
                      >
                        {t({
                          message: "Yes",
                          context: "edit words: accepts a drafted translation",
                        })}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        className={BTN_SECONDARY}
                        onClick={() => onChange(row)}
                      >
                        {t({
                          message: "Change",
                          context:
                            "edit words: opens the editor on a drafted translation",
                        })}
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy !== null}
                    className={BTN_SECONDARY}
                    onClick={() => void act(row.id, () => undoChange(row.id))}
                  >
                    {t({
                      message: "Undo",
                      context: "edit words: withdraws a waiting change",
                    })}
                  </button>
                </Row>
              ))}
            </ul>
          )
        ) : null}

        {tab === "live" ? (
          desk.live.length === 0 ? (
            <p className={NOTE}>
              {t({
                message: "Nothing of yours is live yet.",
                context: "edit words: the list when no change is live",
              })}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {desk.live.map(row => (
                <Row key={row.id} row={row}>
                  <button
                    type="button"
                    disabled={busy !== null}
                    className={BTN_SECONDARY}
                    onClick={() =>
                      void act(row.id, () =>
                        saveWords({
                          id: row.msgId,
                          locale: row.locale,
                          words: null,
                          pagePath: row.pagePath,
                        })
                      )
                    }
                  >
                    {t({
                      message: "Put back the platform's words",
                      context: "edit words: removes the village's change",
                    })}
                  </button>
                </Row>
              ))}
            </ul>
          )
        ) : null}

        {tab === "lost" ? (
          desk.lost.length === 0 ? (
            <p className={NOTE}>
              {t({
                message: "Nothing needs a look.",
                context:
                  "edit words: the list when no change was lost to an update",
              })}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {desk.lost.map(row => (
                <Row
                  key={row.id}
                  row={row}
                  extra={
                    <p className={HINT}>
                      {t({
                        message:
                          "The platform changed this sentence, so your words no longer fit it.",
                        context: "edit words: why a change needs a look",
                      })}
                    </p>
                  }
                >
                  <button
                    type="button"
                    disabled={busy !== null}
                    className={BTN_NOTICE}
                    onClick={() =>
                      void act(row.id, () => dismissChange(row.id))
                    }
                  >
                    {t({
                      message: "Dismiss",
                      context: "edit words: lets a lost change go",
                    })}
                  </button>
                </Row>
              ))}
            </ul>
          )
        ) : null}

        {tab === "village" ? <VillageHistory /> : null}

        {tab === "history" ? (
          desk.history.length === 0 ? (
            <p className={NOTE}>
              {t({
                message: "Nothing has changed yet.",
                context: "edit words: the list when there is no history",
              })}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {desk.history.map(row => (
                <Row
                  key={row.id}
                  row={row}
                  extra={<p className={LABEL}>{historyWords(row)}</p>}
                />
              ))}
            </ul>
          )
        ) : null}
      </div>
    </div>
  );
}

/** The list with its own data and its own editor: what the sheet and the Greenhouse view both draw. */
export default function WordsWaiting({
  variant,
  onClose,
}: {
  variant: "sheet" | "view";
  onClose?: () => void;
}) {
  const { t } = useLingui();
  const { desk, failed, reload } = useWordsDesk();
  const holder = useHolder();
  const [editing, setEditing] = useState<EditorTarget | null>(null);
  const [said, setSaid] = useState("");

  const body = !desk ? (
    failed || holder.may === "no" ? (
      <p role="alert" className="text-destructive">
        {holder.may === "no"
          ? t({
              message:
                "Changing words is not open to you here, or it is switched off for this village.",
              context: "edit words: the list when the server says no",
            })
          : t({
              message: "The list did not load. Reload the page and try again.",
              context: "edit words: the list when the desk did not answer",
            })}
      </p>
    ) : (
      <BreathingLoader />
    )
  ) : (
    <WordsWaitingList
      desk={desk}
      reload={reload}
      onChange={row =>
        setEditing({
          matches: [{ id: row.msgId, values: {}, text: row.sourceText }],
          text: row.sourceText,
          el: null,
          locale: row.locale,
          pagePath: row.pagePath,
        })
      }
    />
  );
  const editor = editing ? (
    <WordsEditor
      target={editing}
      onClose={() => setEditing(null)}
      onSaved={setSaid}
    />
  ) : null;

  if (variant === "view") {
    return (
      <section
        aria-labelledby="words-waiting-title"
        className="flex max-w-3xl flex-col gap-4"
        data-words-ui=""
        data-words-waiting="view"
      >
        <h2 id="words-waiting-title" className={H2}>
          {t({
            message: "Words waiting",
            context: "edit words: the title of the list",
          })}
        </h2>
        {body}
        <p role="status" className="sr-only">
          {said}
        </p>
        {editor}
      </section>
    );
  }
  return (
    <WordsSheet onClose={onClose ?? (() => {})}>
      {body}
      {editor}
    </WordsSheet>
  );
}

/** The sheet: the same shell the fix desk's panel wears (a bottom sheet on a phone, a side panel from md up). */
function WordsSheet({
  onClose,
  children,
}: {
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { t } = useLingui();
  useEscape(onClose);
  useFocusBack();
  const title = t({
    message: "Words waiting",
    context: "edit words: the title of the list",
  });
  return (
    <div className="pointer-events-auto fixed inset-0 z-[111]" data-words-ui="" data-words-sheet="">
      <div
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-scene=""
        className="sheet-night absolute inset-x-0 bottom-[var(--kb,0px)] max-h-[min(88vh,calc(var(--vvh,100vh)-1rem))] overflow-y-auto rounded-t-2xl border border-border bg-background p-4 shadow-sm sm:p-6 md:top-0 md:bottom-[var(--kb,0px)] md:left-auto md:max-h-none md:w-[34rem] md:rounded-none md:rounded-l-2xl"
      >
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <p className={EYEBROW}>
              {t({
                message: "Edit words",
                context: "edit words: the switch's name over the editor",
              })}
            </p>
            <h2 className="font-display text-2xl font-bold text-card-foreground">
              {title}
            </h2>
          </div>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label={t({
              message: "Close",
              context: "edit words: the editor's close button, read aloud",
            })}
            className="jw-btn inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
