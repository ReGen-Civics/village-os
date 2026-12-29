/**
 * THE ONE ADDRESS A VILLAGE'S PAGES ARE NAMED AT (server/lib/pageAddress.ts).
 *
 * Pure: which values of FRONTEND_URL are taken, what the boot line says, and which origin a page's own address
 * is written on before and after a request has arrived on the site address.
 */
import { afterEach, describe, expect, it } from "vitest";
import { namePagesAt, pageAddressNote, pageAddressOrigin, pageOrigin } from "./pageAddress";

afterEach(() => namePagesAt(null));

const taken = (value: string | undefined) => pageAddressOrigin(value === undefined ? {} : { FRONTEND_URL: value });

describe("the village's site address, as an https origin", () => {
  it("takes an https origin, with or without one trailing slash", () => {
    expect(taken("https://village.example")).toBe("https://village.example");
    expect(taken("https://village.example/")).toBe("https://village.example");
    expect(taken("  https://village.example  ")).toBe("https://village.example");
    expect(taken("https://village.example:8443")).toBe("https://village.example:8443");
    expect(taken("https://Village.Example")).toBe("https://village.example");
  });

  it("takes nothing else, so every other shape changes nothing", () => {
    const passedOver = [
      undefined,
      "",
      "   ",
      '"https://village.example"',
      "FRONTEND_URL=https://village.example",
      "village.example",
      "http://village.example",
      "ftp://village.example",
      "https://",
      "https://village.example/app",
      "https://village.example/?x=1",
      "https://village.example/#top",
      "https://user:pass@village.example",
      "https://a.example, https://b.example",
    ];
    for (const value of passedOver) expect(taken(value), String(value)).toBeNull();
  });

  it("says at boot which address is taken, says when a value is passed over, and says nothing when none is set", () => {
    expect(pageAddressNote({ FRONTEND_URL: "https://village.example" })).toContain("https://village.example");
    expect(pageAddressNote({ FRONTEND_URL: "village.example/app" })).toContain("FRONTEND_URL was passed over");
    expect(pageAddressNote({})).toBeNull();
  });
});

describe("the one address pages are named at", () => {
  it("keeps the address asked while the village has set none (control)", () => {
    expect(pageOrigin("https://provider.example")).toBe("https://provider.example");
    expect(pageOrigin("")).toBe("");
  });

  it("names nothing new until a request has arrived on the site address", () => {
    namePagesAt("https://village.example");
    expect(pageOrigin("https://provider.example")).toBe("https://provider.example");
    expect(pageOrigin("https://provider.example")).toBe("https://provider.example");
    expect(pageOrigin("")).toBe("");
  });

  it("names the site address on every address once a request has arrived there", () => {
    namePagesAt("https://village.example");
    expect(pageOrigin("https://village.example")).toBe("https://village.example");
    expect(pageOrigin("https://provider.example")).toBe("https://village.example");
    expect(pageOrigin("")).toBe("https://village.example");
  });

  it("counts a request that arrived as http, and reads the host without regard to case", () => {
    namePagesAt("https://village.example");
    expect(pageOrigin("http://VILLAGE.example")).toBe("https://village.example");
    expect(pageOrigin("https://provider.example")).toBe("https://village.example");
  });

  it("counts a request that writes out the port its scheme already means, or its scheme in capitals", () => {
    for (const address of ["https://village.example:443", "http://village.example:80", "HTTPS://Village.Example"]) {
      namePagesAt("https://village.example");
      expect(pageOrigin(address), address).toBe("https://village.example");
      expect(pageOrigin("https://provider.example"), address).toBe("https://village.example");
    }
  });

  it("does not count a request on another port of the same name", () => {
    namePagesAt("https://village.example");
    expect(pageOrigin("https://village.example:8443")).toBe("https://village.example:8443");
    expect(pageOrigin("http://village.example:443")).toBe("http://village.example:443");
    expect(pageOrigin("https://provider.example")).toBe("https://provider.example");
  });

  it("counts a request only when its own address is a scheme and the site address's host, with nothing more in it", () => {
    namePagesAt("https://village.example");
    const more = [
      // The site address first, and the request's own host after it.
      "https://village.example://provider.example",
      "https://village.example/x://provider.example",
      "https://village.example/x?://provider.example",
      "https://village.example/?://provider.example",
      "https://village.example/#://provider.example",
      "https://village.example#://provider.example",
      "https://village.example\\://provider.example",
      "https://village.example:443/://provider.example",
      "https:village.example/://provider.example",
      "http://village.example/x?://provider.example",
      // A host with more written around the site address's own.
      "https://somebody@village.example",
      "https://@village.example",
      "https://village.example/",
      "https://village.example/x",
      "https://village.example?",
      "https://village.example?x",
      "https://village.example#",
      "https://village.example#x",
      "https://village.example\\",
      "https://village.example:",
      "https://village.example:0443",
      "https://vill%61ge.example",
      "https://vill\tage.example",
      "https://village.example\n",
      // A scheme that is neither http nor https.
      "ftp://village.example",
      "ws://village.example",
      "https:village.example",
      "://village.example",
      "village.example",
    ];
    for (const address of more) expect(pageOrigin(address), JSON.stringify(address)).toBe(address);
    // None of them was an arrival, so the next request still keeps its own address.
    expect(pageOrigin("https://provider.example")).toBe("https://provider.example");
    // The control: the site address itself is one.
    expect(pageOrigin("https://village.example")).toBe("https://village.example");
    expect(pageOrigin("https://provider.example")).toBe("https://village.example");
  });

  it("starts over when the address is set again", () => {
    namePagesAt("https://village.example");
    pageOrigin("https://village.example");
    expect(pageOrigin("https://provider.example")).toBe("https://village.example");
    namePagesAt("https://village.example");
    expect(pageOrigin("https://provider.example")).toBe("https://provider.example");
  });

  it("says once for each other address that a request there was answered with the site address, three at most", () => {
    const lines: string[] = [];
    namePagesAt("https://village.example", (line) => lines.push(line));
    pageOrigin("https://village.example");
    expect(lines).toEqual([]);
    for (const host of ["one.example", "one.example", "two.example", "three.example", "four.example"]) pageOrigin(`https://${host}`);
    expect(lines).toHaveLength(3);
    for (const [i, host] of ["one.example", "two.example", "three.example"].entries()) {
      expect(lines[i]).toContain(host);
      expect(lines[i]).toContain("https://village.example");
    }
    expect(lines.join("\n")).not.toContain("four.example");
  });

  it("answers a request whose own address does not read as one, and says nothing about it", () => {
    const lines: string[] = [];
    namePagesAt("https://village.example", (line) => lines.push(line));
    pageOrigin("https://village.example");
    for (const address of ["", "not an address", "https://two words.example", "https://one.example%0Atwo.example", "https://one.example/x?://two.example", "https://somebody@one.example"]) {
      expect(pageOrigin(address), address).toBe("https://village.example");
    }
    expect(lines).toEqual([]);
  });

  it("writes no line for an address that holds a line break, and one line for the address beside it", () => {
    const lines: string[] = [];
    namePagesAt("https://village.example", (line) => lines.push(line));
    pageOrigin("https://village.example");
    for (const address of ["https://one.example\ntwo.example", "https://one.example\r\ntwo.example", "https://one.example\n", "https\n://one.example"]) {
      expect(pageOrigin(address), JSON.stringify(address)).toBe("https://village.example");
    }
    expect(lines).toEqual([]);
    expect(pageOrigin("https://one.example")).toBe("https://village.example");
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/[\r\n]/);
    expect(lines[0]).toContain("a request on one.example was answered with https://village.example");
  });

  it("a log that throws costs no answer", () => {
    namePagesAt("https://village.example", () => {
      throw new Error("the log is full");
    });
    pageOrigin("https://village.example");
    expect(pageOrigin("https://provider.example")).toBe("https://village.example");
  });
});
