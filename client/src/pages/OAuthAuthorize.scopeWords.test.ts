/**
 * THE CONSENT PAGE NAMES EVERY SCOPE IN WORDS (the Macaw Nest audit, F1, 8 Dec 2026).
 *
 * The server offers a connector OAUTH_SCOPES plus OAUTH_EXTRA_SCOPES (server/lib/agentOAuth.ts). The page kept its own
 * hand list of 8, and the other nine reached the member as machine words such as `roles.propose`, on the page where they
 * decide what an agent may do for them. This holds the page's words to the server's list, both ways.
 */
import { describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { OAUTH_EXTRA_SCOPES, OAUTH_SCOPES } from "../../../server/lib/agentOAuth";
import { SCOPE_WORDS } from "./OAuthAuthorize";

describe("the connector consent page's words", () => {
  const offered = [...OAUTH_SCOPES, ...OAUTH_EXTRA_SCOPES];

  it("has a sentence for every scope the server may offer", () => {
    const missing = offered.filter((s) => !(s in SCOPE_WORDS));
    expect(missing).toEqual([]);
  });

  it("has no words for a scope the server never offers", () => {
    const extra = Object.keys(SCOPE_WORDS).filter((s) => !(offered as readonly string[]).includes(s));
    expect(extra).toEqual([]);
  });

  it("never shows a scope id as its own sentence", () => {
    for (const s of offered) {
      const words = SCOPE_WORDS[s as keyof typeof SCOPE_WORDS];
      const said = words ? i18n._(words) : "";
      expect(said, s).not.toBe(s);
      expect(said.length, s).toBeGreaterThan(20);
    }
  });
});
