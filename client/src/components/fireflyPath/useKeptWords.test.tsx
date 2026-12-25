// @vitest-environment jsdom
/**
 * THE WORDS OF EVERY ROLE ON THE PAGE (useKeptWords.ts, with applyStart.ts and unfinished.ts): written, left for another
 * role, come back to, reloaded and sent, in hundreds of orders nobody planned. Whatever the order:
 *
 *   - each role gives back the last words written for it;
 *   - a role only looked at is never a proposal, whatever words were brought to it;
 *   - "saved on this device" is said only of words this browser really holds, as they stand;
 *   - leaving asks exactly when words would go with the page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useEffect, useState } from "react";
import { draftKey, toDraft, type ApplyDraft } from "./applyDraft";
import { startFor, unfinishedHere, wordsOf } from "./applyStart";
import { forgetApplyAnswers } from "./applyRemember";
import { unfinishedOnDevice } from "./unfinished";
import { useKeptWords } from "./useKeptWords";

const ROLES = ["r-gate", "r-host", "r-well"];
const BLANK: Omit<ApplyDraft, "savedAt"> = { step: 0, reached: 0, knowUs: [], why: "", name: "", email: "", about: { based: "", languages: "", story: "" }, selfKnowledge: "", links: [], aim: "", items: [], marks: {}, terms: { answers: {}, commitmentPct: null, payAsk: null }, rampUp: false, practical: { timeZone: "", windows: [], earliestStart: "" }, pieceSuggestions: [] };
const file = (name: string) => new File([name], name, { type: "application/pdf", lastModified: 1 });

/** The form in short: one box, "why", its files and its photo, opened and left the way ProposeARole.tsx does. */
function usePage({ reader = "" }: { reader?: string }) {
  const [role, setRole] = useState<string | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const [step, setStep] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const kept = useKeptWords({ link: "", reader, role: ready === role ? role : null, draft: toDraft({ ...BLANK, step, reached: step, why, roleName: role ?? "", attached: files.map((f) => f.name) }, new Date()), files, photo, off: false });
  useEffect(() => {
    if (!role || ready === role) return;
    const start = startFor(role, { link: "", reader, lastStep: 5, server: null, held: kept.held, justSent: null });
    const left = kept.openOn(role, start);
    if (left) {
      setFiles(left.files);
      setPhoto(left.photo);
    }
    setWhy((now) => start?.draft.why || (left ? "" : now)); // on a first role, what they typed meanwhile stands
    setStep(start?.draft.step ?? 0);
    setReady(role);
  }, [role, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (id: string | null) => {
    setReady(null);
    setRole(id);
  };
  return {
    kept,
    role,
    why,
    files,
    photo,
    type: setWhy,
    walk: setStep,
    attach: setFiles,
    picture: setPhoto,
    comeBack: (f: File[]) => {
      kept.fills();
      setFiles(f);
    },
    choose(id: string | null) {
      kept.putAside();
      go(id);
    },
    send() {
      kept.forget(role as string);
      go(null);
    },
    untick() {
      kept.setRemember(false);
      void forgetApplyAnswers();
    },
    list: () => unfinishedHere("", kept.held, 5, reader),
  };
}
const openPage = (reader = "") => renderHook(usePage, { initialProps: { reader } }).result;
const stored = (id: string, reader = "") => JSON.parse(window.localStorage.getItem(draftKey(id, "", reader)) ?? "null") as ApplyDraft | null;

let clock = Date.parse("2026-12-01T09:00:00Z");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(clock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
});
/** One act of theirs, a minute after the last. */
const later = (what: () => void) => {
  vi.setSystemTime((clock += 60_000));
  act(what);
};

describe("in any order", () => {
  /** A small seeded dice, so an order that fails can be walked again. */
  const dice = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  it.each([["ticked", true], ["unticked", false]] as const)("with the box %s, each role gives back its last words, and nothing is called saved that is not", (_name, ticked) => {
    for (let seed = 1; seed <= 150; seed++) {
      const roll = dice(seed);
      const last = new Map<string, { words: string; at: number }>();
      const walked: string[] = [];
      let page = openPage();
      if (!ticked) later(() => page.current.untick());
      for (let n = 0; n < 16; n++) {
        const open = page.current.role;
        const r = roll();
        if (!open) {
          const id = ROLES[Math.floor(roll() * ROLES.length)];
          walked.push(`open ${id}`);
          const newest = Array.from(last.values()).sort((a, b) => b.at - a.at)[0];
          later(() => page.current.choose(id));
          expect(page.current.why, walked.join(", ")).toBe(last.get(id)?.words ?? newest?.words ?? "");
        } else if (r < 0.45) {
          const words = `words ${seed}.${n}`;
          walked.push(`write ${words}`);
          later(() => page.current.type(words));
          last.set(open, { words, at: clock });
        } else if (r < 0.8) {
          walked.push("the list");
          later(() => page.current.choose(null));
          // The list names every proposal with words, no other, and says the truth of where they are.
          expect(page.current.list().map((u) => [u.roleId, u.draft.why, Boolean(u.kept)]).sort(), walked.join(", ")).toEqual(Array.from(last, ([id, w]) => [id, w.words, ticked]).sort());
        } else if (r < 0.9) {
          walked.push("reload");
          expect(page.current.kept.onlyHere(), walked.join(", ")).toBe(!ticked && last.size > 0);
          cleanup();
          if (!ticked) {
            last.clear();
            window.localStorage.clear();
          }
          page = openPage();
          if (!ticked) later(() => page.current.untick());
        } else {
          walked.push("send");
          later(() => page.current.send());
          last.delete(open);
        }
        // What this browser holds is every role's last words, or nothing at all.
        expect(unfinishedOnDevice(5).map((u) => [u.roleId, u.draft.why]).sort(), walked.join(", ")).toEqual(ticked ? Array.from(last, ([id, w]) => [id, w.words]).sort() : []);
      }
      cleanup();
      window.localStorage.clear();
    }
  });
});

describe("the date on somebody's words", () => {
  const yesterday = "2026-11-30T08:00:00.000Z";
  const keep = (id: string, over: Partial<ApplyDraft> = {}) => window.localStorage.setItem(draftKey(id, ""), JSON.stringify({ ...toDraft({ ...BLANK, why: "The gate is always shut.", step: 1, reached: 1, roleName: "Gate Keeper", ...over }, new Date(yesterday)) }));

  it("is their last change: opening them, a file coming back and a walked step leave it, and a change dates them now", () => {
    keep("r-gate", { attached: ["cv.pdf"] });
    const page = openPage();
    later(() => page.current.choose("r-gate"));
    later(() => page.current.comeBack([file("cv.pdf")]));
    expect(stored("r-gate")?.savedAt).toBe(yesterday);
    expect(stored("r-gate")?.attached).toEqual(["cv.pdf"]);
    later(() => page.current.walk(3));
    expect(stored("r-gate")).toMatchObject({ savedAt: yesterday, step: 3 });
    expect(page.current.kept.dated().savedAt).toBe(yesterday);
    later(() => page.current.type("The gate opens at dawn."));
    expect(stored("r-gate")).toMatchObject({ savedAt: new Date(clock).toISOString(), why: "The gate opens at dawn." });
    expect(page.current.kept.dated().savedAt).toBe(new Date(clock).toISOString());
  });

  it("a role opened on words brought from another keeps nothing of its own until something is changed by hand", () => {
    keep("r-gate", { attached: ["cv.pdf"] });
    const page = openPage();
    later(() => page.current.choose("r-host"));
    expect(page.current.why).toBe("The gate is always shut.");
    later(() => page.current.comeBack([file("cv.pdf")]));
    later(() => page.current.walk(2));
    later(() => page.current.choose(null));
    expect(stored("r-host")).toBeNull();
    expect(page.current.list().map((u) => u.roleId)).toEqual(["r-gate"]);
    // Control: one file added by hand, and it is a proposal of its own.
    later(() => page.current.choose("r-host"));
    later(() => page.current.attach([file("cv.pdf"), file("plan.pdf")]));
    expect(stored("r-host")?.attached).toEqual(["cv.pdf", "plan.pdf"]);
  });

  it("words typed in the very moment a role opens are a change, though the page was filling itself in", () => {
    const page = openPage();
    // One moment for both: the role is chosen, the page opens it, and a hand is already at the form.
    later(() => {
      page.current.choose("r-gate");
      page.current.kept.byHand();
      page.current.type("The gate is always shut.");
    });
    expect(page.current.why).toBe("The gate is always shut.");
    expect(stored("r-gate")).toMatchObject({ why: "The gate is always shut.", savedAt: new Date(clock).toISOString() });
  });

  it("a picture is a change too, though no draft names it", () => {
    keep("r-gate");
    const page = openPage();
    later(() => page.current.choose("r-gate"));
    later(() => page.current.picture(file("me.webp")));
    expect(page.current.kept.changed).toBe(true);
    expect(stored("r-gate")?.savedAt).toBe(new Date(clock).toISOString());
  });
});

describe("each role's files and photo", () => {
  it("wait with it: another role's own proposal is never handed them, and words brought over bring theirs along", () => {
    const own = { ...BLANK, roleName: "Welcome Host", why: "I greet people well." };
    window.localStorage.setItem(draftKey("r-host", ""), JSON.stringify(toDraft(own, new Date("2026-11-20T08:00:00Z"))));
    const page = openPage();
    const [cv, me] = [file("cv.pdf"), file("me.webp")];
    later(() => page.current.choose("r-gate"));
    later(() => page.current.type("The gate is always shut."));
    later(() => page.current.attach([cv]));
    later(() => page.current.picture(me));
    later(() => page.current.choose(null));
    // Its own words, written another day, with no file: none of the first role's shows on it.
    later(() => page.current.choose("r-host"));
    expect([page.current.why, page.current.files, page.current.photo]).toEqual(["I greet people well.", [], null]);
    later(() => page.current.choose(null));
    // A role with no words of its own starts from the newest, and those words' files and photo come with them.
    later(() => page.current.choose("r-well"));
    expect([page.current.why, page.current.files, page.current.photo]).toEqual(["The gate is always shut.", [cv], me]);
    later(() => page.current.choose(null));
    later(() => page.current.choose("r-gate"));
    expect([page.current.files, page.current.photo]).toEqual([[cv], me]);
  });
});

describe("the box", () => {
  it("ticked again keeps every role on the page, so nothing is called saved that is not", () => {
    const page = openPage();
    later(() => page.current.untick());
    later(() => page.current.choose("r-gate"));
    later(() => page.current.type("For the gate."));
    later(() => page.current.choose("r-host"));
    later(() => page.current.type("For the door."));
    expect(unfinishedOnDevice(5)).toEqual([]);
    expect(page.current.kept.onlyHere()).toBe(true);
    later(() => page.current.kept.setRemember(true));
    expect(unfinishedOnDevice(5).map((u) => u.draft.why).sort()).toEqual(["For the door.", "For the gate."]);
    expect(page.current.kept.onlyHere()).toBe(false);
  });

  it("a browser that refuses keeps nothing, says so, and leaving asks", () => {
    const page = openPage();
    later(() => page.current.choose("r-gate"));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    later(() => page.current.type("For the gate."));
    expect(page.current.kept.refused).toBe(true);
    expect(page.current.kept.onlyHere()).toBe(true);
    later(() => page.current.choose(null));
    expect(page.current.list().map((u) => Boolean(u.kept))).toEqual([false]);
    vi.restoreAllMocks();
  });

  it("with a saved copy, leaving asks again once the words are no longer the ones it holds", () => {
    const page = openPage();
    later(() => page.current.untick());
    later(() => page.current.choose("r-gate"));
    later(() => page.current.type("For the gate."));
    expect(page.current.kept.onlyHere()).toBe(true);
    const saved = wordsOf(page.current.kept.dated());
    later(() => page.current.kept.savedAs("r-gate", saved));
    expect(page.current.kept.onlyHere()).toBe(false);
    later(() => page.current.type("For the gate, and the well."));
    expect(page.current.kept.onlyHere()).toBe(true);
    // On the list of roles too, where no role is open.
    later(() => page.current.choose(null));
    expect(page.current.kept.onlyHere()).toBe(true);
  });
});
