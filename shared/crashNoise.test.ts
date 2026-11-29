/**
 * The noise and signature rules the crash route applies (the lead, 25 Nov 2026). Every message here is one a
 * browser really sends; the noise ones came in by email before this.
 */
import { describe, expect, it } from "vitest";
import { EXTENSION_SCHEMES, INJECTED_GLOBALS, browserKind, crashSignature, framesAreOurs, isCrashLineNoise, isCrashNoise, isRecordedNoise, stableFrame } from "./crashNoise";
import { isNoise } from "../client/src/lib/crashReport";

const OURS = ["render@/assets/Roles-B6yHa53f.js:12:345"];
const THEIRS = ["@https://cdn.example.test/widget.js:3:4"];

describe("isCrashNoise", () => {
  it("drops what nobody can act on", () => {
    for (const m of ["", "Script error.", "ResizeObserver loop limit exceeded", "ResizeObserver loop completed with undelivered notifications.", "Failed to fetch", "TypeError: Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "The network connection was lost."]) {
      expect(isCrashNoise(m, []), m).toBe(true);
    }
    expect(isCrashNoise("x is not a function", ["run@safari-web-extension://abc/content.js:1:2"])).toBe(true);
    for (const m of ["Cannot read properties of undefined (reading 'ethereum')", "Can't find variable: __firefox__", "undefined is not an object (evaluating 'window.webkit.messageHandlers')", "__gCrWeb is not defined"]) {
      expect(isCrashNoise(m, THEIRS), m).toBe(true);
    }
  });

  it("keeps a real error, including one that only mentions a fetch, and an injected global our code reached for", () => {
    expect(isCrashNoise("Cannot access uninitialized variable.", [])).toBe(false);
    expect(isCrashNoise("Failed to fetch the role list: 500", [])).toBe(false);
    expect(isCrashNoise("window.ethereum is undefined", OURS)).toBe(false);
  });

  it("agrees with the page's own filter on everything the page already drops", () => {
    for (const [m, stack] of [["Script error.", ""], ["Load failed", ""], ["x", "chrome-extension://a/b.js"], ["ResizeObserver loop limit exceeded", ""]] as const) {
      expect(isNoise(m, stack)).toBe(true);
      expect(isCrashNoise(m, stack)).toBe(true);
    }
  });
});

/**
 * AN ADD-ON'S INJECTED SCRIPT IS NOISE, BY TWO NAMED PATTERNS, AND OUR OWN CODE NEVER IS (the coordinator's live pass,
 * 28 Nov 2026: `window.ethereum` and `window.__firefox__` errors counted on /roles).
 */
describe("an add-on's injected script", () => {
  it("names its patterns: every extension scheme and every injected global is noise on its own", () => {
    expect([...EXTENSION_SCHEMES]).toEqual(expect.arrayContaining(["chrome-extension:", "moz-extension:", "safari-web-extension:"]));
    expect([...INJECTED_GLOBALS]).toEqual(expect.arrayContaining(["ethereum", "__firefox__"]));
    for (const scheme of EXTENSION_SCHEMES) expect(isCrashNoise("x is not a function", [`run@${scheme}//abcdef/content.js:1:2`]), scheme).toBe(true);
    for (const g of INJECTED_GLOBALS) expect(isCrashNoise(`undefined is not an object (evaluating 'window.${g}.selectedAddress')`, []), g).toBe(true);
  });

  it("is noise in the two shapes the coordinator saw, with no frame of ours", () => {
    expect(isCrashNoise("undefined is not an object (evaluating 'window.ethereum.selectedAddress')", [])).toBe(true);
    expect(isCrashNoise("undefined is not an object (evaluating 'window.__firefox__.reader.checkReadability')", [])).toBe(true);
    expect(isCrashNoise("Can't find variable: __firefox__", ["global code@"])).toBe(true);
  });

  it("is never noise when our own code threw: an app error stays, even with an add-on's frame lower in the stack", () => {
    const ext = "wrap@chrome-extension://abcdef/content.js:1:2";
    expect(isCrashNoise("n is null", [OURS[0], ext])).toBe(false);
    expect(isCrashNoise("n is null", [ext, OURS[0]])).toBe(true);
    // the page hands its stack whole, the error's own line first
    expect(isCrashNoise("n is null", `TypeError: n is null\n    at render (/assets/Roles-B6yHa53f.js:12:345)\n    at wrap (moz-extension://abcdef/content.js:1:2)`)).toBe(false);
    expect(isCrashNoise("n is null", `TypeError: n is null\n    at wrap (moz-extension://abcdef/content.js:1:2)\n    at render (/assets/Roles-B6yHa53f.js:12:345)`)).toBe(true);
    expect(isCrashNoise("window.ethereum.selectedAddress is undefined", OURS)).toBe(false);
    expect(isCrashNoise("n is null", OURS)).toBe(false);
  });
});

describe("a row an older rule let in, read back by the crash list and the Spring's count", () => {
  it("leaves an add-on's signature out, and keeps one whose frame was ours", () => {
    const fox = "undefined is not an object (evaluating 'window.__firefox__.reader.checkReadability')";
    expect(isRecordedNoise({ message: fox, topFrame: "", ours: false })).toBe(true);
    expect(isRecordedNoise({ message: fox, topFrame: "global code@", ours: false })).toBe(true);
    expect(isRecordedNoise({ message: "x is not a function", topFrame: "run@chrome-extension://abcdef/content.js", ours: false })).toBe(true);
    expect(isRecordedNoise({ message: fox, topFrame: "connect@/assets/wallet.js", ours: true })).toBe(false);
    expect(isRecordedNoise({ message: "n is null", topFrame: "render@/assets/Roles.js", ours: true })).toBe(false);
    expect(isRecordedNoise({ message: "n is null", topFrame: "", ours: false })).toBe(false);
  });

  it("leaves an add-on's line out of the plain list, whatever the error's name, and keeps a line our code owns", () => {
    const tail = "(on /roles, Chrome 131 Android, build 2026-11-19 abc1234, index-B6yHa53f)";
    const never = () => false;
    expect(isCrashLineNoise(`TypeError: undefined is not an object (evaluating 'window.ethereum.selectedAddress') ${tail}`, never)).toBe(true);
    expect(isCrashLineNoise(`undefined is not an object (evaluating 'window.__firefox__.reader.checkReadability') ${tail}`, never)).toBe(true);
    expect(isCrashLineNoise(`TypeError: Failed to fetch ${tail}`, never)).toBe(true);
    expect(isCrashLineNoise(`Error: Script error. ${tail}`, never)).toBe(true);
    expect(isCrashLineNoise(`ReferenceError: Cannot access uninitialized variable. ${tail}`, never)).toBe(false);
    const asked: string[] = [];
    expect(isCrashLineNoise(`TypeError: window.ethereum is undefined ${tail}`, (m) => (asked.push(m), true))).toBe(false);
    expect(asked).toEqual(["window.ethereum is undefined"]);
  });
});

describe("framesAreOurs", () => {
  it("is a frame from our /assets/ bundle, anywhere in the stack", () => {
    expect(framesAreOurs(OURS)).toBe(true);
    expect(framesAreOurs([...THEIRS, ...OURS])).toBe(true);
    expect(framesAreOurs(THEIRS)).toBe(false);
    expect(framesAreOurs([])).toBe(false);
  });
});

describe("crashSignature", () => {
  it("is stable across a deploy: the chunk's hash and the line and column come out", () => {
    expect(stableFrame("render@/assets/Roles-B6yHa53f.js:12:345")).toBe("render@/assets/Roles.js");
    expect(stableFrame("at render (/assets/Roles-Zz_9-8Yy.js:1:9)")).toBe("at render (/assets/Roles.js)");
    expect(crashSignature("n is null", ["render@/assets/Roles-B6yHa53f.js:12:345"])).toBe(crashSignature("n is null", ["render@/assets/Roles-Q1w2E3r4.js:99:1"]));
  });

  it("tells two different bugs apart, and the same message from two functions apart", () => {
    expect(crashSignature("n is null", OURS)).not.toBe(crashSignature("m is null", OURS));
    expect(crashSignature("n is null", ["a@/assets/X-B6yHa53f.js:1:1"])).not.toBe(crashSignature("n is null", ["b@/assets/X-B6yHa53f.js:1:1"]));
  });

  it("numbers in the message do not split one bug into many", () => {
    expect(crashSignature("Index 12 out of range", [])).toBe(crashSignature("Index 40 out of range", []));
  });
});

describe("browserKind", () => {
  it("names the kind a person triages by", () => {
    expect(browserKind("Safari 17 iOS")).toBe("Safari iOS");
    expect(browserKind("WebKit iOS")).toBe("in-app browser (iOS)");
    expect(browserKind("Chrome 131 Android")).toBe("Chrome Android");
    expect(browserKind("other Linux")).toBe("other browser (Linux)");
    expect(browserKind("")).toBe("unknown browser");
  });
});
