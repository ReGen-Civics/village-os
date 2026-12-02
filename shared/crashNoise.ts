/**
 * WHICH BROWSER CRASH REPORTS ARE NOISE, AND WHICH ARE OURS (the lead, 25 Nov 2026: "we're getting noise for crash
 * logs ... fix that so we're not bogged down in noise").
 *
 * Shared, so the crash route applies the same rules the page does (client/src/lib/crashReport.ts, `isNoise`, reads
 * them from here). A
 * filter in the page alone can never catch a tab still running the bundle from before a deploy, and every release
 * that taught the page a new kind of noise left the old tabs sending it for days. The server reads these now.
 *
 * AN ADD-ON'S OR AN IN-APP BROWSER'S INJECTED SCRIPT is noise by two named patterns (EXTENSION_SCHEMES, INJECTED_GLOBALS
 * below), and never when the error came from our own code: an error thrown from a frame in our `/assets/` bundle is ours
 * to look at, whatever else the stack passed through. The same rule reads what the route had already recorded
 * (`isRecordedNoise`, `isCrashLineNoise`), so the crash list and the Spring's count leave out what an older page or an
 * older rule let in (the coordinator's live pass, 28 Nov 2026: `window.ethereum` and `window.__firefox__` errors on /roles).
 *
 * Questions, each a pure function:
 *   - `isCrashNoise`: something the page cannot act on at all. Dropped on arrival, never recorded.
 *   - `framesAreOurs`: a stack with at least one frame from our own `/assets/` bundle. Our code was running, so it
 *     is worth an email the first time it is seen.
 *   - `crashSignature`: message plus top frame, with the build's hash and line numbers taken out, so one bug keeps
 *     one signature across deploys and one email a day says how many times it happened.
 */

/** A cross-origin script that hides its message. */
const OPAQUE = /^Script error\.?$/;
/** ResizeObserver's harmless notice, in any engine's words. */
const RESIZE_LOOP = /ResizeObserver loop/;

/**
 * A fetch the network dropped: each engine's whole message for it, and nothing about the page. Matched whole, so a
 * real error that merely mentions a fetch is still told.
 */
const NETWORK_DROP = /^(?:TypeError: )?(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?|The network connection was lost\.?)$/;

/**
 * THE SCHEMES A BROWSER EXTENSION'S OWN FILES ARE SERVED UNDER: Chrome and Edge, Firefox, and Safari's two. A frame that
 * starts with one of these ran inside an add-on, never in our bundle.
 */
export const EXTENSION_SCHEMES = ["chrome-extension:", "moz-extension:", "safari-extension:", "safari-web-extension:"] as const;
// Written out, so the page every visitor loads builds no pattern at runtime (its first view has a fixed budget);
// crashNoise.test.ts holds it to every scheme in the list above.
const EXTENSION_FRAME = /(?:chrome-extension|moz-extension|safari-extension|safari-web-extension):\/\//;

/**
 * THE GLOBALS A WALLET EXTENSION OR AN IN-APP BROWSER PUTS ON THE PAGE, never ours: `window.ethereum` (wallets),
 * `__firefox__` (Firefox iOS, its reader mode), `__gCrWeb` and `__crWeb` (Chrome iOS), `webkit.messageHandlers` (in-app
 * browsers). Noise only while no frame is from our bundle: if our code reached for one of them, that is ours to fix.
 */
export const INJECTED_GLOBALS = ["ethereum", "__firefox__", "__gCrWeb", "__crWeb", "webkit.messageHandlers"] as const;
// Written out for the same reason; crashNoise.test.ts holds it to every global in the list above.
const INJECTED_GLOBAL = /\b(?:window\.)?(?:ethereum|__firefox__|__gCrWeb|__crWeb|webkit\.messageHandlers)\b/;

/** True when a message names one of the injected globals (what `isCrashNoise` weighs against our own frames). */
export function mentionsInjectedGlobal(message: string): boolean {
  return INJECTED_GLOBAL.test(message ?? "");
}

/** A frame from our own built bundle: `/assets/<name>-<hash>.js`, as the page reduces a frame's URL to its path. */
const OUR_BUNDLE = /\/assets\/[\w.-]+\.js/;

function joined(frames: string | readonly string[]): string {
  return typeof frames === "string" ? frames : frames.join("\n");
}

/** True when at least one frame ran in our own bundle. */
export function framesAreOurs(frames: string | readonly string[]): boolean {
  return OUR_BUNDLE.test(joined(frames));
}

/** Any frame from an extension's own files (the page's coarse form of EXTENSION_FRAME above). */
const ANY_EXTENSION_FRAME = /(?:chrome|moz|safari(?:-web)?)-extension:\/\//;

/**
 * THE PAGE'S OWN FILTER, as small as it was before the finer rule below: client/src/lib/crashReport.ts loads it on
 * every visitor's first view, which has a fixed budget (scripts/route-first-view.json; train 155's CI found the finer
 * rule 41 bytes gzipped over it). It drops the same noise, with one coarser edge: any extension frame drops the report.
 * The server reads every report it is sent with `isCrashNoise`, the finer rule, and the crash list with
 * `isRecordedNoise` and `isCrashLineNoise`.
 */
export function isPageNoise(message: string, frames: string | readonly string[]): boolean {
  const msg = (message ?? "").trim();
  if (!msg || OPAQUE.test(msg) || RESIZE_LOOP.test(msg) || NETWORK_DROP.test(msg)) return true;
  const stack = joined(frames);
  if (ANY_EXTENSION_FRAME.test(stack)) return true;
  if (INJECTED_GLOBAL.test(msg) && !OUR_BUNDLE.test(stack)) return true;
  return false;
}

/**
 * True for a report nobody can act on: dropped by the server (the page uses `isPageNoise`, above).
 *
 * `ours` is whether any frame ran in our bundle, when the caller already knows it (a stored signature keeps only its top
 * frame and this flag); left out, it is read from the frames.
 *
 * OUR OWN CODE IS NEVER NOISE. An extension frame makes a report noise only when the error was thrown outside our bundle
 * (the first frame is not ours): an add-on that wraps `fetch` and calls into our code leaves its frames in the stack, and
 * if our code is what threw, that is ours. An injected global in the message is noise only when no frame is ours.
 */
export function isCrashNoise(message: string, frames: string | readonly string[], ours?: boolean): boolean {
  const msg = (message ?? "").trim();
  if (!msg || OPAQUE.test(msg) || RESIZE_LOOP.test(msg) || NETWORK_DROP.test(msg)) return true;
  const stack = joined(frames);
  // Where it was thrown: the stack's first line that is not only the message again.
  const top = stack.split("\n").find((l) => (l = l.trim()) && l !== msg && !l.endsWith(`: ${msg}`)) ?? "";
  if (EXTENSION_FRAME.test(stack) && !OUR_BUNDLE.test(top)) return true;
  if (INJECTED_GLOBAL.test(msg) && !(ours ?? OUR_BUNDLE.test(stack))) return true;
  return false;
}

/**
 * A crash signature as the list keeps it (server/repos/clientCrashes.ts `SignatureView`): the message, the top frame, and
 * whether any frame was ours. The same rule the route applied on arrival, so a row an older page or an older rule let in
 * is left out of the crash list and out of the Spring's count.
 */
export function isRecordedNoise(sig: { message: string; topFrame?: string; ours?: boolean }): boolean {
  return isCrashNoise(sig.message, sig.topFrame ? [sig.topFrame] : [], !!sig.ours);
}

/** What a stored crash line (`crashLine`, server/routes/clientCrash.ts) tells: the message, and the message without the error's name. */
export function messagesOfCrashLine(text: string): { whole: string; bare: string } {
  const whole = String(text ?? "").replace(/ \(on [^()]*\)$/, "").trim();
  return { whole, bare: whole.replace(/^[A-Za-z]{1,40}: /, "") };
}

/**
 * A line of the plain crash list, which keeps no frames: its message against the same rule. `oursMessage` says whether a
 * signature with this message had a frame of ours (the list asks the signatures table); a message nothing knows is not ours.
 */
export function isCrashLineNoise(text: string, oursMessage: (bareMessage: string) => boolean): boolean {
  const { whole, bare } = messagesOfCrashLine(text);
  const ours = oursMessage(bare);
  return isCrashNoise(whole, [], ours) || isCrashNoise(bare, [], ours);
}

/**
 * One frame with the build taken out: the content hash of the chunk (`index-B6yHa53f.js` reads `index.js`) and the
 * line and column, which move with every release. What is left is which function, in which of our files.
 *
 * The hash is the chunk name's LAST eight characters after a hyphen (Rollup's default, and every chunk this build
 * names), so a hyphenated name keeps all of itself: `first-page-CfZwuCSr.js` reads `first-page.js` (crash-signature
 * fix, 2 Dec 2026). The rule before cut the name at its FIRST hyphen, so `first-page` read `first` and every
 * `keyset-<pages>` chunk read `keyset`, one signature for crashes in different files. The hash may hold hyphens
 * itself (`index-B3WVS-_-.js`), which is why the name is matched greedily and the hash by its length.
 */
export function stableFrame(frame: string | undefined): string {
  return String(frame ?? "")
    .trim()
    .replace(/(\/assets\/[\w.-]+)-[\w-]{8}(\.js)/g, "$1$2")
    .replace(/:\d+(?::\d+)?(?=\)?$)/, "")
    .slice(0, 200);
}

/** A frame's place in our bundle as the browser gave it: path with the chunk's hash, line and column. */
const OUR_PLACE = /\/assets\/[\w.-]+\.js(?::\d+){1,2}/;

/**
 * THE RAW FRAME, for a person mapping a crash to a statement (2 Dec 2026). The first frame from our own bundle, reduced
 * to its file (hash kept), line and column: `/assets/first-page-CfZwuCSr.js:2:41873`. The signature drops all three so
 * one bug stays one signature across releases; this keeps them, beside the build that served them, so the statement
 * can be found in that build's chunk. Only a path, a line and a column: no origin, no query, no hash fragment, nothing
 * about the visitor. Null when no frame is ours or none carries a line.
 */
export function rawOurFrame(frames: readonly string[]): string | null {
  for (const f of frames) {
    const m = OUR_PLACE.exec(String(f ?? ""));
    if (m) return m[0].slice(0, 120);
  }
  return null;
}

/**
 * A frame scrubbed of personal shapes, except its SOURCE POSITIONS (2 Dec 2026). The scrubbers turn any run of five
 * or more digits into `<number>`, and almost every column in a minified one-line chunk has five digits, so the column
 * a person needs to find the statement was the first thing lost. The digits right after `.js:` are a line and a
 * column, never anybody's details, so only they are kept; everything else in the frame is scrubbed as before.
 */
export function scrubFrame(frame: string, scrub: (text: string) => string): string {
  return String(frame ?? "")
    .split(/(\.js(?::\d+){1,2})/)
    .map((part, i) => (i % 2 ? part : scrub(part)))
    .join("");
}

/**
 * A frame's URLs reduced to their paths, with any query or fragment taken off: what the page does (crashReport.ts,
 * `framePath`) done again on the server, because a tab running an older bundle sends whatever it sends.
 */
export function framePathsOnly(frame: string): string {
  return String(frame ?? "")
    .replace(/(?:https?|blob|webpack|file):\/\/[^/\s)]*/g, "")
    .replace(/([^\s?#()]+)[?#][^\s:)]*/g, "$1");
}

/** The message with what varies between visitors taken out: numbers, and the scrubber's markers stay as they are. */
export function stableMessage(message: string): string {
  return String(message ?? "")
    .trim()
    .replace(/\b\d+(?:\.\d+)?\b/g, "N")
    .slice(0, 300);
}

/** The words a signature is made of. Hashed by the server into a short id (`crashSignatureId`). */
export function crashSignature(message: string, frames: readonly string[]): string {
  return `${stableMessage(message)}\n${stableFrame(frames[0])}`;
}

/**
 * The browser KIND for a person reading an alert, from the family the page sends ("Safari 17 iOS", "WebKit iOS",
 * "Chrome 131 Android"). A WebKit page on iOS with no Safari version is an app's own browser (Instagram, Facebook,
 * Gmail and the rest), which is where most noise has come from, so it says so.
 */
export function browserKind(browser: string): string {
  const b = String(browser ?? "").trim();
  if (!b) return "unknown browser";
  if (/^WebKit iOS$/.test(b)) return "in-app browser (iOS)";
  const m = /^(Edge|Firefox|Chrome|Safari|other)(?: \d+)? (iOS|Android|macOS|Windows|Linux|other)$/.exec(b);
  if (!m) return b.slice(0, 40);
  if (m[1] === "other") return `other browser (${m[2]})`;
  return `${m[1]} ${m[2]}`;
}
