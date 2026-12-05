/**
 * THE BUILDER'S BEFORE AND AFTER PICTURES, ON A CARD BEING BUILT (docs/FIX_DESK_SPEC.md 7b), with the desk's two acts.
 *
 * Rye, 4 Dec 2026: "4. yes go with all of them" (before-and-after pictures on the card, so he can approve from the
 * board on his phone), and "5. Yes this and one more pass on this process for how we can get the work done quickly
 * with only involving me where needed."
 *
 * Drawn only inside an OPEN card (FixCard.tsx), so nothing here is fetched on the board's first draw. When the card
 * opens it asks the admin-only list (`GET /api/admin/feedback/:id/pictures`), and only then each picture's bytes, with
 * the admin's own sign-in, drawn from a blob as FeedbackShot does. No picture: nothing is drawn at all.
 *
 * A press on a picture opens it larger; Previous and Next, or a swipe, go through them; on a phone the strip stacks.
 * Captions are text. Under them, Looks right and Not yet (Not yet asks for one sentence, in the standard box with
 * voice). What the card says after a press is read off the server's answer, and nothing is said before it arrives.
 *
 * Beside the pictures, the builder's own measure of its change in plain words ("The builder says: 3 files, ..."): it is
 * what the builder counted, never checked here, and a person reads it before anything is decided from it. The sentence
 * with Not yet is read by the builder and by anyone reading the public issue on GitHub (decision A, 4 Dec 2026), and
 * never by the reporter (decision B), and the hint under the buttons says so.
 */
import { useEffect, useId, useRef, useState } from "react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import GrowingTextField from "@/components/form/GrowingTextField";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, HINT } from "@/components/journey/look";
import { DESK_REVIEW_NOTE_MAX, type FixMeasure } from "@shared/fixDeskOrders";
import { readPictures, reviewSaid, type BoardPicture, type BoardReview } from "./fixPicturesModel";

type Load = { state: "loading" } | { state: "failed" } | { state: "ready"; pictures: BoardPicture[]; review: BoardReview | null; measure: FixMeasure | null; claimedBy: string | null };

/** The builder's own measure, in plain words. The numbers are the builder's count, shown as the builder's word. */
function MeasureLine({ measure }: { measure: FixMeasure }) {
  const { t } = useLingui();
  const files = measure.files;
  const lines = measure.lines;
  return (
    <p className="fx-meta" data-fixes-measure="">
      <Trans context="the Fire, fixes board: the builder's own measure of its change follows">The builder says:</Trans>{" "}
      <Plural context="the Fire, fixes board: how many files the builder says it changed" value={files} one="# file" other="# files" />
      {", "}
      <Plural context="the Fire, fixes board: how many lines the builder says it changed" value={lines} one="# changed line" other="# changed lines" />
      {", "}
      {measure.migration
        ? t({ message: "with a change to the database.", context: "the Fire, fixes board: the builder says its change alters the database" })
        : t({ message: "no change to the database.", context: "the Fire, fixes board: the builder says its change leaves the database as it is" })}
    </p>
  );
}

export default function FixPictures({ reportId, token }: { reportId: string; token: string }) {
  const { t } = useLingui();
  const ids = useId();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [urls, setUrls] = useState<Record<string, string | "failed">>({});
  const [large, setLarge] = useState<number | null>(null);
  const [box, setBox] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const made = useRef<string[]>([]);
  const swipeFrom = useRef<number | null>(null);
  const id = encodeURIComponent(reportId);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await fetch(`${API_BASE}/admin/feedback/${id}/pictures`, { headers: authHeaders(token) });
        const body = r.ok ? readPictures(await r.json()) : null;
        if (!live) return;
        if (!body) return setLoad({ state: "failed" });
        setLoad({ state: "ready", ...body });
        for (const p of body.pictures) {
          try {
            const img = await fetch(`${API_BASE}/admin/feedback/${id}/pictures/${encodeURIComponent(p.id)}`, { headers: authHeaders(token) });
            if (!img.ok) throw new Error(String(img.status));
            const url = URL.createObjectURL(await img.blob());
            if (!live) {
              URL.revokeObjectURL(url);
              return;
            }
            made.current.push(url);
            setUrls((u) => ({ ...u, [p.id]: url }));
          } catch {
            if (live) setUrls((u) => ({ ...u, [p.id]: "failed" }));
          }
        }
      } catch {
        if (live) setLoad({ state: "failed" });
      }
    })();
    return () => {
      live = false;
      for (const u of made.current) URL.revokeObjectURL(u);
      made.current = [];
    };
  }, [id, token]);

  if (load.state === "loading") return null;
  if (load.state === "failed") {
    return (
      <p className={HINT} data-fixes-pictures="failed">
        <Trans context="the Fire, fixes board: the builder's pictures did not load">The builder's pictures did not load. Close the card and open it again to try once more.</Trans>
      </p>
    );
  }
  const { pictures, review, measure, claimedBy } = load;
  if (pictures.length === 0) {
    // No picture: nothing to judge, so no act is offered. A measure the builder sent is still shown.
    return measure ? (
      <section className="fx-section" data-fixes-pictures={0}>
        <MeasureLine measure={measure} />
      </section>
    ) : null;
  }

  const whichWord = (w: BoardPicture["which"]) =>
    w === "before" ? t({ message: "Before", context: "the Fire, fixes board: a builder's picture of the page before the change" }) : t({ message: "After", context: "the Fire, fixes board: a builder's picture of the page after the change" });
  const altOf = (p: BoardPicture) => (p.caption ? `${whichWord(p.which)}: ${p.caption}` : whichWord(p.which));

  async function send(verdict: "looks_right" | "not_yet") {
    setBusy(true);
    setSaid(null);
    let answer: { ok: boolean; json: Record<string, unknown> };
    try {
      const res = await fetch(`${API_BASE}/admin/feedback/${id}/review`, {
        method: "POST",
        headers: authHeaders(token, { "Content-Type": "application/json" }),
        body: JSON.stringify(verdict === "not_yet" ? { verdict, note: note.trim() } : { verdict }),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      answer = { ok: res.ok, json: json && typeof json === "object" ? json : {} };
    } catch {
      answer = { ok: false, json: {} };
    }
    setBusy(false);
    const kept = answer.ok ? reviewSaid(answer.json) : null;
    if (kept) {
      setSaid({
        ok: true,
        text:
          kept.verdict === "looks_right"
            ? t({ message: "Kept: Looks right. The builder reads it on its order.", context: "the Fire, fixes board: the desk's word was kept, looks right" })
            : t({ message: "Kept: Not yet, with your sentence. The builder reads it on its order.", context: "the Fire, fixes board: the desk's word was kept, not yet" }),
      });
      setLoad({ state: "ready", pictures, review: kept, measure, claimedBy });
      setBox(false);
      setNote("");
      return;
    }
    const why = typeof answer.json.error === "string" && answer.json.error.trim() ? answer.json.error : null;
    setSaid({
      ok: false,
      text: why ?? t({ message: "That did not reach the village, so nothing was kept. Check your connection and press it again.", context: "the Fire, fixes board: the desk's word never arrived" }),
    });
  }

  const shown = large !== null ? pictures[Math.max(0, Math.min(large, pictures.length - 1))] : null;
  const step = (by: number) => setLarge((i) => (i === null ? i : (i + by + pictures.length) % pictures.length));

  return (
    <section className="fx-section" data-fixes-pictures={pictures.length} aria-labelledby={`${ids}-pics`}>
      <h4 id={`${ids}-pics`} className="fx-section-head">
        <Trans context="the Fire, fixes board: the builder's before and after pictures, a heading">Before and after</Trans>
      </h4>
      <p className={HINT}>
        <Trans context="the Fire, fixes board: what the builder's pictures are">Pictures the builder took of a test village, the same page before the change and after it.</Trans>
      </p>
      {claimedBy ? (
        <p className="fx-meta" data-fixes-claimed="">
          <Trans context="the Fire, fixes board: the label of the builder who claimed this order follows">The builder who claimed it:</Trans> {claimedBy}
        </p>
      ) : null}
      {measure ? <MeasureLine measure={measure} /> : null}
      <ol className="fx-pics" data-fixes-strip="">
        {pictures.map((p, i) => {
          const url = urls[p.id];
          return (
            <li key={p.id} className="fx-pic" data-side={p.which}>
              <span className="fx-label">{whichWord(p.which)}</span>
              {url && url !== "failed" ? (
                <button type="button" className="fx-pic-press" onClick={() => setLarge(i)} aria-label={t({ message: `Open it larger: ${altOf(p)}`, context: "the Fire, fixes board: open a builder's picture larger" })} data-fixes-pic={p.id}>
                  <img src={url} alt={altOf(p)} className="fx-pic-img" />
                </button>
              ) : (
                <span className="fx-pic-wait">
                  {url === "failed" ? t({ message: "This picture did not load.", context: "the Fire, fixes board: one builder's picture failed" }) : t({ message: "Loading the picture", context: "the Fire, fixes board: a builder's picture is loading" })}
                </span>
              )}
              {p.caption ? <span className="fx-pic-caption">{p.caption}</span> : null}
            </li>
          );
        })}
      </ol>

      {shown ? (
        <figure
          className="fx-pic-large"
          data-fixes-pic-large={shown.id}
          onPointerDown={(e) => {
            swipeFrom.current = e.clientX;
          }}
          onPointerUp={(e) => {
            const from = swipeFrom.current;
            swipeFrom.current = null;
            if (from !== null && Math.abs(e.clientX - from) > 48) step(e.clientX < from ? 1 : -1);
          }}
        >
          {urls[shown.id] && urls[shown.id] !== "failed" ? <img src={urls[shown.id]} alt={altOf(shown)} className="fx-pic-large-img" draggable={false} /> : null}
          <figcaption className="fx-meta">
            <span className="fx-label">{whichWord(shown.which)}</span>
            {shown.caption ? ` ${shown.caption}` : ""}
          </figcaption>
          <div className="fx-acts">
            {pictures.length > 1 ? (
              <>
                <button type="button" className={BTN_SECONDARY} onClick={() => step(-1)} data-fixes-pic-step="back">
                  <Trans context="the Fire, fixes board: the picture before this one">Previous</Trans>
                </button>
                <button type="button" className={BTN_SECONDARY} onClick={() => step(1)} data-fixes-pic-step="next">
                  <Trans context="the Fire, fixes board: the picture after this one">Next</Trans>
                </button>
              </>
            ) : null}
            <button type="button" className={BTN_SECONDARY} onClick={() => setLarge(null)} data-fixes-pic-close="">
              <Trans context="the Fire, fixes board: close the large picture">Close the picture</Trans>
            </button>
          </div>
        </figure>
      ) : null}

      {review ? (
        <p className="fx-meta" data-fixes-review={review.verdict}>
          <span className="fx-label">
            {review.verdict === "looks_right"
              ? t({ message: "The desk said: Looks right.", context: "the Fire, fixes board: the stored word on the pictures, looks right" })
              : t({ message: "The desk said: Not yet.", context: "the Fire, fixes board: the stored word on the pictures, not yet" })}
          </span>
          {review.note ? ` ${review.note}` : ""}
        </p>
      ) : null}

      {said ? (
        <p className={said.ok ? "fx-said" : "fx-said fx-said-no"} role={said.ok ? "status" : "alert"} data-fixes-review-said={said.ok ? "ok" : "no"}>
          {said.text}
        </p>
      ) : null}

      <div className="fx-acts">
        <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void send("looks_right")} data-fixes-act="looks-right">
          <Trans context="the Fire, fixes board: the builder's pictures look right">Looks right</Trans>
        </button>
        <button type="button" className={BTN_SECONDARY} aria-expanded={box} disabled={busy} onClick={() => setBox(!box)} data-fixes-act="not-yet">
          <Trans context="the Fire, fixes board: open the box to say what is not right yet">Not yet...</Trans>
        </button>
      </div>
      <p className={HINT} data-fixes-review-hint="">
        <Trans context="the Fire, fixes board: what the desk's word on the pictures does">This tells the builder what you saw. Landing the work is a separate step.</Trans>{" "}
        <Trans context="the Fire, fixes board: who reads the desk's sentence on the pictures">The builder reads it, and so does anyone reading the public issue on GitHub, so leave out anyone's name.</Trans>
      </p>
      {box ? (
        <div className="fx-box" data-fixes-box="not-yet">
          <label htmlFor={`${ids}-not-yet`} className="fx-label">
            <Trans context="the Fire, fixes board: the not-yet box's label">In one sentence, what is not right yet?</Trans>
          </label>
          <GrowingTextField id={`${ids}-not-yet`} className={FIELD} rows={2} maxLength={DESK_REVIEW_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} data-fixes-not-yet="" />
          <div className="fx-acts">
            <button type="button" className={BTN_PRIMARY} disabled={busy || !note.trim()} onClick={() => void send("not_yet")} data-fixes-send="not-yet">
              <Trans context="the Fire, fixes board: send not yet with the sentence">Send Not yet</Trans>
            </button>
            <button type="button" className={BTN_SECONDARY} onClick={() => setBox(false)}>
              <Trans context="the Fire, fixes board: close a box without sending">Not now</Trans>
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
