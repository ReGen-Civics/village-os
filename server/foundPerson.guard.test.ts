/**
 * IDS ARE COMPARED AFTER THE LOOKUP.
 *
 * A payment, a seat and a title go to the person who was found (server/lib/foundPerson.ts). This reads server/index.ts and
 * every file under server/routes and server/lib with the TypeScript parser and fails on a comparison that comes before
 * the lookup:
 *
 *   - an id the request names (req.body, req.params, req.query, whatever variable it has gone through, or handed to a
 *     function of the same file) against the id of whoever asks (what a call that is handed the request answers with);
 *   - in a library function, one id it was handed against another, where the names say that one of them asks and the other
 *     is meant. Its callers hand it the person they found, and the list below says so for each.
 *
 * To satisfy it, look the person up with `findPerson` and compare `person.id`. A comparison that is right as it stands goes
 * on the list with its reason, and an entry that no longer matches anything fails as well, so the list stays short.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/** file: the comparison, word for word. Why it is right as it stands. */
const RIGHT_AS_THEY_STAND: Record<string, string> = {
  "server/routes/seatApplications.ts: candidate === String(viewer.id)": "a read, and a match only adds one's own past seatings to one's own list",
  "server/lib/companions.ts: p.toUserId === self": "a draft's own words; the wallet and the thanks look the person up and compare then",
  "server/lib/economy.ts: input.fromUserId === input.toUserId": "the thanks door hands it the recipient it found",
  "server/lib/vouches.ts: input.voucherUserId === input.vouchedUserId": "the vouch route and the invite door hand it the person they found",
  "server/lib/crowdpoolDelivery.ts: by === f.recipientUserId": "the recipient is a stored row's",
  "server/lib/hypha/bridge.ts: by !== forUserId": "the routes hand it the row's own id, from `memberNamed` or a stored ask, and the row is locked by that exact id",
  "server/lib/onboarding.ts: viewerId === p.userId": "the path is a stored row",
};

const EQUALS = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);
const EITHER_OF = new Set([ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken]);
const REQUEST = /^_?req(uest)?$/;
const ASKS = /^(self|me|meId|by|by[A-Z]\w*Id|actor|actorId|actorUserId|actingId|asker|askerId|viewerId|fromUserId|voucherUserId|requesterId|userId)$/;
const MEANT = /^(to|toId|toUserId|target(User)?Id|payee(User)?Id|recipient(User)?Id|vouchedUserId|candidate(User)?Id|subjectUserId|memberId|holder(User)?Id|forUserId|userId)$/;

/** "named": what the request says. "asker": the id of whoever asks. "askerRow": their account. "handed": an object with something named in it. */
type Kind = "named" | "asker" | "askerRow" | "handed";

/** The expression inside brackets, `as`, `!` and `await`. */
function bare(e: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e) || ts.isAwaitExpression(e)) e = e.expression;
  return e;
}

/** Every comparison that comes before the lookup, as `line` and the words of it. */
export function comparedTooEarly(file: string, text: string): Array<{ line: number; words: string }> {
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const scopes = new Map<ts.Node, Map<string, Kind>>();
  const functions = new Map<string, ts.FunctionLikeDeclaration>();
  const isRequest = (e: ts.Node) => ts.isIdentifier(e) && REQUEST.test(e.text);

  const known = (at: ts.Node, name: string): Kind | null => {
    for (let n: ts.Node | undefined = at; n; n = n.parent) {
      const k = scopes.get(n)?.get(name);
      if (k) return k;
    }
    return null;
  };
  const scopeOf = (n: ts.Node): ts.Node => {
    let at = n.parent;
    while (at && !ts.isBlock(at) && !ts.isSourceFile(at) && !ts.isFunctionLike(at)) at = at.parent;
    return at ?? src;
  };
  const bind = (name: ts.BindingName, kind: Kind | null, scope: ts.Node): void => {
    if (!kind) return;
    if (ts.isIdentifier(name)) {
      if (!scopes.has(scope)) scopes.set(scope, new Map());
      scopes.get(scope)!.set(name.text, kind);
    } else if (ts.isObjectBindingPattern(name)) {
      for (const el of name.elements) {
        const prop = (el.propertyName ?? el.name).getText(src);
        if (kind === "named" || kind === "handed") bind(el.name, "named", scope);
        else if (kind === "askerRow" && /^(id|userId)$/.test(prop)) bind(el.name, "asker", scope);
      }
    }
  };

  const kindOf = (expr: ts.Expression): Kind | null => {
    const e = bare(expr);
    if (ts.isIdentifier(e)) return known(e, e.text);
    if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) {
      const of = bare(e.expression);
      const name = ts.isPropertyAccessExpression(e) ? e.name.text : "";
      if (isRequest(of)) return /^(body|params|query)$/.test(name) ? "named" : null;
      const k = kindOf(of);
      if (k === "named" || k === "handed") return "named";
      return k === "askerRow" && /^(id|userId)$/.test(name) ? "asker" : null;
    }
    if (ts.isBinaryExpression(e) && EITHER_OF.has(e.operatorToken.kind)) return kindOf(e.left) ?? kindOf(e.right);
    if (ts.isConditionalExpression(e)) return kindOf(e.whenTrue) ?? kindOf(e.whenFalse);
    if (ts.isTemplateExpression(e)) return e.templateSpans.map((s) => kindOf(s.expression)).find(Boolean) ?? null;
    if (ts.isCallExpression(e)) {
      const called = e.expression;
      if (ts.isIdentifier(called) && /^(String|clean|text|str)$/.test(called.text)) return e.arguments[0] ? kindOf(e.arguments[0]) : null;
      if (ts.isPropertyAccessExpression(called) && /^(trim|slice|toLowerCase|toString|normalize|replace|catch)$/.test(called.name.text)) return kindOf(called.expression);
      // A call that is handed the request answers with who asks. Any other call is a lookup, and what it finds is a record.
      return e.arguments.some(isRequest) ? "askerRow" : null;
    }
    return null;
  };

  const learn = (n: ts.Node): void => {
    if (ts.isFunctionLike(n)) {
      const fn = n as ts.FunctionLikeDeclaration;
      const name = ts.isFunctionDeclaration(fn) ? fn.name?.text : ts.isVariableDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name) ? fn.parent.name.text : null;
      if (name) functions.set(name, fn);
      if (fn.parameters.some((p) => isRequest(p.name))) for (const p of fn.parameters) if (/^(user|me|actor|viewer|member)$/.test(p.name.getText(src))) bind(p.name, "askerRow", fn);
    }
    if (ts.isVariableDeclaration(n) && n.initializer) bind(n.name, kindOf(n.initializer), scopeOf(n));
    ts.forEachChild(n, learn);
  };
  /** One step into a function of the same file that is handed something the request names. */
  const follow = (n: ts.Node): void => {
    const fn = ts.isCallExpression(n) && ts.isIdentifier(n.expression) ? functions.get(n.expression.text) : undefined;
    if (fn) {
      (n as ts.CallExpression).arguments.forEach((arg, i) => {
        const to = fn.parameters[i]?.name;
        const given = bare(arg);
        if (!to) return;
        if (!ts.isObjectLiteralExpression(given)) return bind(to, kindOf(given), fn);
        const named = given.properties.some((p) => (ts.isShorthandPropertyAssignment(p) ? known(p, p.name.text) : ts.isPropertyAssignment(p) ? kindOf(p.initializer) : null) === "named");
        if (named) bind(to, "handed", fn);
      });
    }
    ts.forEachChild(n, follow);
  };
  learn(src);
  follow(src);
  learn(src);

  /** The name of an id a library function was handed: a parameter, or a field of one. */
  const handedTo = (expr: ts.Expression): string | null => {
    let e = bare(expr);
    while (ts.isCallExpression(e) || (ts.isBinaryExpression(e) && EITHER_OF.has(e.operatorToken.kind))) {
      if (ts.isBinaryExpression(e)) e = bare(e.left);
      else if (ts.isIdentifier(e.expression) && e.expression.text === "String" && e.arguments[0]) e = bare(e.arguments[0]);
      else if (ts.isPropertyAccessExpression(e.expression) && /^(trim|slice)$/.test(e.expression.name.text)) e = bare(e.expression.expression);
      else return null;
    }
    const root = ts.isPropertyAccessExpression(e) ? bare(e.expression) : e;
    if (!ts.isIdentifier(root)) return null;
    for (let n: ts.Node = root; n; n = n.parent) {
      if (ts.isBlock(n) || ts.isSourceFile(n)) {
        for (const s of n.statements) if (ts.isVariableStatement(s) && s.declarationList.declarations.some((d) => new RegExp(`\\b${root.text}\\b`).test(d.name.getText(src)))) return null;
      }
      if (!ts.isFunctionLike(n) || !(n as ts.FunctionLikeDeclaration).parameters.some((p) => new RegExp(`\\b${root.text}\\b`).test(p.name.getText(src)))) continue;
      // A callback is handed the rows it goes through.
      return ts.isCallExpression(n.parent) ? null : ts.isPropertyAccessExpression(e) ? e.name.text : root.text;
    }
    return null;
  };

  const found: Array<{ line: number; words: string }> = [];
  const look = (n: ts.Node): void => {
    if (ts.isBinaryExpression(n) && EQUALS.has(n.operatorToken.kind)) {
      const sides = [kindOf(n.left), kindOf(n.right)];
      const [a, b] = [handedTo(n.left), handedTo(n.right)];
      const handed = file.startsWith("server/lib/") && !!a && !!b && a !== b && ((ASKS.test(a) && MEANT.test(b)) || (MEANT.test(a) && ASKS.test(b)));
      if ((sides.includes("named") && sides.includes("asker")) || handed) found.push({ line: src.getLineAndCharacterOfPosition(n.getStart()).line + 1, words: n.getText(src).replace(/\s+/g, " ") });
    }
    ts.forEachChild(n, look);
  };
  look(src);
  return found;
}

const ROOT = path.resolve(import.meta.dirname, "..");
function sources(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const at = `${dir}/${e.name}`;
    return e.isDirectory() ? sources(at) : /\.ts$/.test(e.name) && !/\.(test|d)\.ts$/.test(e.name) ? [at] : [];
  });
}

describe("ids are compared after the lookup", () => {
  it("in every route and every library file", () => {
    const files = ["server/index.ts", ...sources("server/routes"), ...sources("server/lib")];
    expect(files.length, "control: the files are really read").toBeGreaterThan(500);
    const early = files.flatMap((f) => comparedTooEarly(f, fs.readFileSync(path.join(ROOT, f), "utf8")).map((x) => ({ at: `${f}:${x.line}`, key: `${f}: ${x.words}` })));
    expect(
      early.filter((x) => !(x.key in RIGHT_AS_THEY_STAND)).map((x) => `${x.at} ${x.key}`),
      "Look the person up with findPerson (server/lib/foundPerson.ts) and compare the id that was found",
    ).toEqual([]);
    expect(Object.keys(RIGHT_AS_THEY_STAND).filter((k) => !early.some((x) => x.key === k)), "entries that match nothing any more: take them off the list").toEqual([]);
  }, 60_000);
});

describe("what the reader sees", () => {
  const inRoute = (body: string) => comparedTooEarly("server/routes/x.ts", `export function register(app: any, deps: any) { const { authedUser, members } = deps;\n${body}\n}`).map((x) => x.words);

  it("follows an id from the request through variables, defaults and trims", () => {
    expect(inRoute(`app.post("/a", async (req, res) => { const user = await authedUser(req); const { toUserId } = req.body ?? {}; if (toUserId === user.id) return; });`)).toEqual(["toUserId === user.id"]);
    expect(inRoute(`app.post("/a", async (req, res) => { const me = await deps.signedIn(req, res); const asked = String(req.params.id ?? "").trim(); const mine = String(me.id); if (mine !== asked) return; });`)).toEqual(["mine !== asked"]);
    expect(inRoute(`app.post("/a", async (req, res) => { const ctx = await deps.contextOf(req); if (req.query.for === ctx.userId) return; });`)).toEqual(["req.query.for === ctx.userId"]);
  });

  it("follows it one step into a function of the same file", () => {
    expect(inRoute(`const permit = async (req, ask) => { const ctx = await deps.contextOf(req); return ask.toUserId === ctx.userId; };\napp.post("/a", async (req, res) => { const toUserId = String(req.body?.toUserId ?? ""); await permit(req, { toUserId }); });`)).toEqual(["ask.toUserId === ctx.userId"]);
  });

  it("lets the person who was found pass, and a stored row", () => {
    expect(inRoute(`app.post("/a", async (req, res) => { const user = await authedUser(req); const person = await findPerson(members, req.body?.userId); if (person?.id === user.id) return; const loan = await deps.loanById(req.params.id); if (loan.userId !== user.id) return; });`)).toEqual([]);
  });

  it("in a library, sees one id it was handed against another, and lets rows and callbacks pass", () => {
    const inLib = (code: string) => comparedTooEarly("server/lib/x.ts", code).map((x) => x.words);
    expect(inLib(`export function pay(input: any) { if (input.actorId === input.toUserId) return null; return 1; }`)).toEqual(["input.actorId === input.toUserId"]);
    expect(inLib(`export async function pay(pool: any, userId: string) { const row = await read(pool); return row.toUserId === userId || rows.some((r: any) => r.toUserId === userId); }`)).toEqual([]);
  });
});
