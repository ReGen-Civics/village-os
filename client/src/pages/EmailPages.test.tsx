// @vitest-environment jsdom
/**
 * The pages an email links to. The contract held here is the one link
 * scanners make necessary: arriving on a page calls only GETs, and the only
 * thing that changes anything is a person pressing something. And a switch
 * follows the server's answer: a refused change leaves it where the village
 * holds it and says why.
 *
 * `Layout` is mocked to a passthrough: the site shell is not what is under
 * test here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";

const village = vi.hoisted(() => ({ contactEmail: "hello@village.example.test" }));
vi.mock("@/lib/gameApi", () => ({
  useVillageLinks: () => ({
    siteUrl: "",
    eventsUrl: "",
    contactEmail: village.contactEmail,
    mailTo: (subject: string) => (village.contactEmail ? `mailto:${village.contactEmail}?subject=${encodeURIComponent(subject)}` : ""),
  }),
}));

vi.mock("@/components/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { EmailAction, EmailPreferences, EmailUnsubscribe } from "./EmailPages";

type Call = { url: string; method: string; body: any };

const view = (over: Record<string, unknown> = {}) => ({
  village: "Test Village",
  addressHint: "r•••@example.test",
  member: false,
  kinds: [
    { kind: "events", on: true, basis: "implied", source: "a yes to a gathering", changeable: true, note: null },
    { kind: "paths", on: false, basis: null, source: null, changeable: true, note: null },
    { kind: "letters", on: false, basis: null, source: null, changeable: true, note: "We send you an email to confirm first." },
  ],
  pausedUntil: null,
  stopped: false,
  blocked: null,
  ...over,
});

let calls: Call[];

function stubFetch(answer: (call: Call) => { status: number; body: unknown }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: any, init?: any) => {
      const call = { url: String(url), method: String(init?.method ?? "GET"), body: init?.body ? JSON.parse(init.body) : null };
      calls.push(call);
      const a = answer(call);
      return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => a.body };
    }),
  );
}

const at = (path: string) => window.history.replaceState({}, "", path);
const writes = () => calls.filter((c) => c.method !== "GET");

describe("the pages an email links to", () => {
  beforeEach(() => {
    calls = [];
  });
  // Unmount first: a describe's own afterEach runs before setup.ts's cleanup.
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    at("/");
  });

  it("opens the preferences page with a read alone, and changes a switch only when it is pressed", async () => {
    at("/email/preferences?t=tok-prefs");
    stubFetch((c) =>
      c.method === "GET"
        ? { status: 200, body: { view: view() } }
        : { status: 200, body: { view: view({ kinds: view().kinds.map((k) => (k.kind === "paths" ? { ...k, on: true } : k)) }), notice: null } },
    );
    render(<EmailPreferences />);
    expect(await screen.findByRole("heading", { name: "Your email from Test Village" })).toBeTruthy();
    expect(screen.getByText("For r•••@example.test")).toBeTruthy();
    expect(calls).toEqual([{ url: "/api/comms/preferences?t=tok-prefs&lang=en", method: "GET", body: null }]);

    const paths = screen.getByRole("button", { name: /Path emails/ });
    expect(paths.getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(paths);
    await waitFor(() => expect(screen.getByRole("button", { name: /Path emails/ }).getAttribute("aria-pressed")).toBe("true"));
    expect(writes()).toEqual([{ url: "/api/comms/preferences?t=tok-prefs&lang=en", method: "POST", body: { kind: "paths", on: true } }]);
  });

  it("leaves a refused switch where the village holds it, and says why", async () => {
    at("/email/preferences?t=tok-refused");
    stubFetch((c) =>
      c.method === "GET" ? { status: 200, body: { view: view() } } : { status: 409, body: { error: "You asked us to stop every email." } },
    );
    render(<EmailPreferences />);
    const letters = await screen.findByRole("button", { name: /Letters/ });
    await userEvent.click(letters);
    expect((await screen.findByRole("alert")).textContent).toBe("You asked us to stop every email. Nothing changed.");
    expect(screen.getByRole("button", { name: /Letters/ }).getAttribute("aria-pressed")).toBe("false");
  });

  it("asks before stopping everything, and offers only a fresh start once stopped", async () => {
    at("/email/preferences?t=tok-stop");
    stubFetch((c) =>
      c.method === "GET"
        ? { status: 200, body: { view: view() } }
        : { status: 200, body: { view: view({ stopped: true }), notice: "Done. The only email that still comes is the kind you ask for." } },
    );
    render(<EmailPreferences />);
    await userEvent.click(await screen.findByRole("button", { name: "Stop everything" }));
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Yes, stop everything" }));
    await screen.findByRole("button", { name: "Start again" });
    expect(writes()).toEqual([{ url: "/api/comms/preferences?t=tok-stop&lang=en", method: "POST", body: { stopEverything: true } }]);
    expect(screen.queryByRole("button", { name: /Path emails/ })).toBeNull();
  });

  it("says what an unsubscribe link stops, and stops it only on the press", async () => {
    at("/email/unsubscribe?t=tok-unsub");
    stubFetch((c) =>
      c.method === "GET"
        ? { status: 200, body: { view: { village: "Test Village", kind: "events", label: "Gathering reminders", done: false, preferencesToken: "tok-p" } } }
        : { status: 200, body: { ok: true, sentence: "Done. You will not get gathering reminders from Test Village." } },
    );
    render(<EmailUnsubscribe />);
    expect(await screen.findByRole("heading", { name: "Stop gathering reminders?" })).toBeTruthy();
    expect(writes()).toEqual([]);
    expect(screen.getByRole("link", { name: "Choose which emails you get" }).getAttribute("href")).toBe("/email/preferences?t=tok-p");
    await userEvent.click(screen.getByRole("button", { name: "Stop gathering reminders" }));
    expect(await screen.findByText("Done. You will not get gathering reminders from Test Village.")).toBeTruthy();
    expect(writes()).toEqual([{ url: "/api/comms/unsubscribe?t=tok-unsub&lang=en", method: "POST", body: null }]);
  });

  it("draws whatever a purpose describes on the action page, and posts the answer chosen", async () => {
    at("/email/a?t=tok-action");
    const described = {
      purpose: "letters_confirm",
      title: "Letters from Test Village",
      paragraphs: ["Press the button and you will get letters from Test Village."],
      choices: [
        { value: "yes", label: "Yes, send me letters", primary: true },
        { value: "no", label: "No thanks" },
      ],
      current: null,
    };
    stubFetch((c) =>
      c.method === "GET"
        ? { status: 200, body: { purpose: "letters_confirm", description: described } }
        : {
            status: 200,
            body: {
              outcome: {
                ok: true,
                title: "Your letters are on",
                paragraphs: ["Thank you."],
                description: { ...described, title: "You get letters", choices: [{ value: "no", label: "Stop my letters" }], current: "yes" },
              },
            },
          },
    );
    render(<EmailAction />);
    expect(await screen.findByRole("heading", { name: "Letters from Test Village" })).toBeTruthy();
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Yes, send me letters" }));
    expect(await screen.findByRole("heading", { name: "Your letters are on" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop my letters" })).toBeTruthy();
    expect(writes()).toEqual([{ url: "/api/comms/action?t=tok-action&lang=en", method: "POST", body: { choice: "yes", text: null } }]);
  });

  it("draws a choice that is a link as a link to a path on the village's own site, and posts nothing", async () => {
    at("/email/a?t=tok-price");
    const described = {
      purpose: "rsvp_next",
      title: "This gathering has a price",
      paragraphs: ["The price is 5 credits."],
      choices: [{ value: "see", label: "See the gathering", primary: true, href: "/events?e=abc.def" }],
      current: null,
    };
    stubFetch(() => ({ status: 200, body: { purpose: "rsvp_next", description: described } }));
    render(<EmailAction />);
    expect(await screen.findByRole("heading", { name: "This gathering has a price" })).toBeTruthy();
    const link = screen.getByRole("link", { name: "See the gathering" });
    expect(link.getAttribute("href")).toBe("/events?e=abc.def");
    expect(screen.queryByRole("button", { name: "See the gathering" })).toBeNull();
    await userEvent.click(link);
    expect(writes()).toEqual([]);
  });

  it("draws no link, and no button, for an address that is not a path on the village's own site", async () => {
    for (const bad of ["//elsewhere", "//elsewhere/events", "https://elsewhere.example/x", "javascript:alert(1)", "/\\evil", "events"]) {
      cleanup();
      at("/email/a?t=tok-bad");
      stubFetch(() => ({ status: 200, body: { purpose: "rsvp_next", description: { purpose: "rsvp_next", title: "Priced", paragraphs: [], choices: [{ value: "see", label: "See the gathering", href: bad }], current: null } } }));
      render(<EmailAction />);
      expect(await screen.findByRole("heading", { name: "Priced" })).toBeTruthy();
      expect(screen.queryByRole("link", { name: "See the gathering" }), bad).toBeNull();
      expect(screen.queryByRole("button", { name: "See the gathering" }), bad).toBeNull();
    }
  });

describe("a link that leads nowhere", () => {
    const dead = (reason: string) => ({ status: 400, body: { error: "That link does not work.", code: "comms.linkDoesNotWorkAny", reason } });

    it.each([
      ["/email/preferences", EmailPreferences],
      ["/email/unsubscribe", EmailUnsubscribe],
      ["/email/a", EmailAction],
    ] as const)("%s says so, says why, and gives two ways on", async (path, Page) => {
      at(`${path}?t=old`);
      stubFetch(() => dead("expired"));
      render(<Page />);
      expect(await screen.findByRole("heading", { name: "This link no longer works" })).toBeTruthy();
      expect(screen.getByText("This link is too old. Links in our emails stop working after a while.")).toBeTruthy();
      expect(screen.getByRole("link", { name: "Choose which emails you get" }).getAttribute("href")).toBe("/profile/settings");
      const write = screen.getByRole("link", { name: "Write to us: hello@village.example.test" });
      expect(write.getAttribute("href")).toBe("mailto:hello@village.example.test?subject=A%20link%20from%20an%20email%20no%20longer%20works");
      expect(writes()).toEqual([]);
    });

    it("says the other reasons in the page's words", async () => {
      for (const [reason, sentence] of [
        ["other", "This link is for something else."],
        ["unreadable", "We could not read this link. It may have been cut short when it was copied."],
      ]) {
        cleanup();
        at("/email/unsubscribe?t=old");
        stubFetch(() => dead(reason));
        render(<EmailUnsubscribe />);
        expect(await screen.findByText(sentence)).toBeTruthy();
      }
    });

    it("draws no address to write to when the village has set none, and still gives the way to the member's own settings", async () => {
      village.contactEmail = "";
      try {
        at("/email/a?t=old");
        stubFetch(() => dead("expired"));
        render(<EmailAction />);
        expect(await screen.findByRole("link", { name: "Choose which emails you get" })).toBeTruthy();
        expect(screen.queryByRole("link", { name: /Write to us/ })).toBeNull();
      } finally {
        village.contactEmail = "hello@village.example.test";
      }
    });

    it("gives the address of a stopped email a way to write to the village", async () => {
      at("/email/a?t=tok-stopped");
      const described = { purpose: "letters_confirm", title: "Letters from Test Village", paragraphs: ["Email to this address stopped. Ask a person at the village to start it again."], choices: [], current: null, data: { contact: true } };
      stubFetch(() => ({ status: 200, body: { purpose: "letters_confirm", description: described } }));
      render(<EmailAction />);
      expect(await screen.findByRole("link", { name: "Write to us: hello@village.example.test" })).toBeTruthy();
    });

    it("sends a no-seat page's reader on to the gathering", async () => {
      at("/email/a?t=tok-noseat");
      const described = { purpose: "cant_make_it", title: "No seat held", paragraphs: ["You're not down as coming to Supper."], choices: [{ value: "see", label: "See the gathering", primary: true, href: "/events?e=abc.def" }], current: null };
      stubFetch(() => ({ status: 200, body: { purpose: "cant_make_it", description: described } }));
      render(<EmailAction />);
      expect((await screen.findByRole("link", { name: "See the gathering" })).getAttribute("href")).toBe("/events?e=abc.def");
    });
  });

  it("says how to get a link when there is none, and calls nothing", async () => {
    at("/email/preferences");
    stubFetch(() => ({ status: 500, body: null }));
    render(<EmailPreferences />);
    expect(screen.getByText(/This page needs the link from an email/)).toBeTruthy();
    expect(calls).toEqual([]);
  });
});
