/**
 * THE SCHEME OF A REQUEST'S OWN ADDRESS (server/lib/requestScheme.ts): "http" or "https" for every value the
 * forwarded protocol header can hold, and for a request that carries none.
 */
import { describe, expect, it } from "vitest";
import { ODD_PROTOCOLS, ORDINARY_PROTOCOLS, forwardedHeaders } from "../testkit/forwardedProtocols";
import { requestScheme } from "./requestScheme";

describe("the scheme of a request's own address", () => {
  it.each([...ORDINARY_PROTOCOLS, ...ODD_PROTOCOLS])("X-Forwarded-Proto %j on a plain connection reads as %s", (header, scheme) => {
    expect(requestScheme({ headers: forwardedHeaders(header), protocol: "http" })).toBe(scheme);
  });

  const table: Array<[what: string, header: unknown, protocol: string | undefined, scheme: "http" | "https"]> = [
    ["no header on a secure connection", undefined, "https", "https"],
    ["no header and no connection to ask", undefined, undefined, "https"],
    ["a null header on a plain connection", null, "http", "http"],
    ["the header over the connection, http", "http", "https", "http"],
    ["the header over the connection, https", "https", "http", "https"],
    ["spaces around the word", "  https  ", "http", "https"],
    ["spaces and tabs around http", "\t http \t", "https", "http"],
    ["odd case with spaces, in a list", " HTTP , https", "https", "http"],
    ["only spaces", "   ", "http", "https"],
    ["only a comma", ",", "http", "https"],
    ["a word that begins with http", "httpx", "http", "https"],
    ["a line break after the word", "http\r\nx: y", "http", "https"],
    ["an array of one", ["http"], "https", "http"],
    ["an array, first value first", ["http", "https"], "https", "http"],
    ["an array of something else", ["other.example", "http"], "http", "https"],
    ["an empty array", [], "http", "https"],
    ["a number", 1, "http", "https"],
    ["an object", {}, "http", "https"],
    ["a connection that names something else", undefined, "ws", "https"],
  ];
  it.each(table)("%s", (_what, header, protocol, scheme) => {
    expect(requestScheme({ headers: { "x-forwarded-proto": header }, protocol })).toBe(scheme);
  });

  it("answers for a request with no headers at all", () => {
    expect(requestScheme({ protocol: "http" })).toBe("http");
    expect(requestScheme({})).toBe("https");
  });

  it("reads no other forwarded header", () => {
    expect(requestScheme({ headers: { "x-forwarded-host": "other.example", forwarded: "proto=https", "x-forwarded-ssl": "on" }, protocol: "http" })).toBe("http");
  });
});
