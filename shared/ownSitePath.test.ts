import { describe, expect, it } from "vitest";
import { ownSitePath } from "./ownSitePath";


describe("a page link is only ever a path on the village's own site", () => {
  it("accepts a path with a query", () => {
    for (const ok of ["/events", "/events?e=abc.def", "/events/ev-1?x=1&y=2", "/"]) expect(ownSitePath(ok), ok).toBe(true);
  });
  it("refuses another host, a scheme, a protocol-relative address and anything with a space or control character", () => {
    for (const bad of ["//elsewhere", "//elsewhere/events", "https://village.example/events", "http:x", "javascript:alert(1)", "data:text/html,x", "/\\evil", "\\\\evil", "events", "", " /events", "/ev ents", "/events\n", "/events\u0000", null, undefined, 7, {}])
      expect(ownSitePath(bad), String(bad)).toBe(false);
  });
});
