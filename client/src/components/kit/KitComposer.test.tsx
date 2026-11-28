// @vitest-environment jsdom
/**
 * THE SHARED COMPOSER AND GROWING TEXT BOX (PASS-2, 28 Nov 2026), held to each rule:
 * growth to two thirds of what holds it, scrolling inside past that with the newest line in view, the conversation
 * keeping a third, voice that never sends or submits, no voice on secret or number-only fields, a draft kept per
 * place and person, Send named and waiting while empty, body-size text, and motion only where it is welcome.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";

const engine = vi.hoisted(() => {
  class FakeRecognition {
    static last: FakeRecognition | null = null;
    lang = "";
    continuous = false;
    interimResults = false;
    onresult: ((e: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    constructor() {
      FakeRecognition.last = this;
    }
    start() {}
    stop() {
      this.onend?.();
    }
    abort() {}
  }
  (globalThis as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRecognition;
  return { FakeRecognition };
});

const auth = vi.hoisted(() => ({ user: { id: "u-ana" } as { id: string } | null }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: auth.user }) }));

import { KitChat, KitComposer, KitInput, KitTextBox } from "./index";
import { kitCeiling } from "./growth";
import { voiceAllowed } from "./voiceRule";
import { VOICE_TOLD_KEY } from "./KitVoice";

/** A line is 24px and the padding 20px: the box's scrollHeight follows its lines. */
const LINE = 24;
const PAD = 20;
/** Stubbed heights: a holder or a head says its own with data-h. */
const heights = new Map<string, number>();

function drawn(el: HTMLElement): number {
  for (const [attr, h] of Array.from(heights.entries())) if (el.hasAttribute(attr)) return h;
  const own = el.getAttribute("data-h");
  if (own) return Number(own);
  return parseFloat(el.style.height) || 0;
}

let scrolled = new WeakMap<Element, number>();

beforeEach(() => {
  auth.user = { id: "u-ana" };
  heights.clear();
  scrolled = new WeakMap();
  window.sessionStorage.clear();
  window.localStorage.clear();
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
  Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLTextAreaElement) {
      return this.value.split("\n").length * LINE + PAD;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get(this: HTMLElement) { return drawn(this); } });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get(this: HTMLElement) { return drawn(this); } });
  Object.defineProperty(Element.prototype, "scrollTop", {
    configurable: true,
    get(this: Element) {
      return scrolled.get(this) ?? 0;
    },
    set(this: Element, v: number) {
      scrolled.set(this, v);
    },
  });
});

afterEach(() => {
  cleanup();
  delete (HTMLTextAreaElement.prototype as { scrollHeight?: number }).scrollHeight;
  delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight;
  delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
  delete (Element.prototype as { scrollTop?: number }).scrollTop;
});

const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");

function Held({ holderHeight = 600, onSend = () => {} }: { holderHeight?: number; onSend?: (t: string) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  return (
    <div ref={holder} data-h={String(holderHeight)}>
      <KitComposer place="store" label="Ask Scarlet about the Store" sendLabel="Ask Scarlet" onSend={onSend} holder={holder} />
    </div>
  );
}

const box = () => screen.getByRole("textbox") as HTMLTextAreaElement;

describe("the arithmetic", () => {
  it("is two thirds of the holder, and leaves the conversation a third after the holder's other parts", () => {
    expect(kitCeiling({ holder: 600 })).toBe(400);
    expect(kitCeiling({ holder: 600, chrome: 150, keepConversation: true })).toBe(250);
    expect(kitCeiling({ holder: 30 })).toBe(44);
  });
});

describe("KitComposer, the chat shape", () => {
  it("starts at one line and grows line by line", () => {
    render(<Held />);
    expect(box().rows).toBe(1);
    fireEvent.change(box(), { target: { value: lines(3) } });
    expect(box().style.height).toBe(`${3 * LINE + PAD}px`);
    expect(box().style.overflowY).toBe("hidden");
  });

  it("stops at two thirds of its holder, then scrolls inside with the newest line in view", () => {
    render(<Held holderHeight={600} />);
    const many = lines(40);
    fireEvent.change(box(), { target: { value: many, selectionStart: many.length, selectionEnd: many.length } });
    expect(box().style.height).toBe("400px");
    expect(box().style.overflowY).toBe("auto");
    expect(box().scrollTop).toBe(box().scrollHeight);
  });

  it("measures a smaller holder, a dialog say, the same way", () => {
    render(<Held holderHeight={300} />);
    fireEvent.change(box(), { target: { value: lines(40) } });
    expect(box().style.height).toBe("200px");
  });

  it("stands alone at two thirds of the window", () => {
    render(<KitComposer place="alone" label="Note" sendLabel="Ask Scarlet" onSend={() => {}} />);
    fireEvent.change(box(), { target: { value: lines(60) } });
    expect(box().style.height).toBe("600px");
  });

  it("names its act on Send and waits while the box is empty", () => {
    const onSend = vi.fn();
    render(<Held onSend={onSend} />);
    const send = screen.getByRole("button", { name: "Ask Scarlet" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(box(), { target: { value: "   " } });
    expect(send.disabled).toBe(true);
    fireEvent.change(box(), { target: { value: "What waits in the Store?" } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledWith("What waits in the Store?");
  });

  it("keeps the draft per place and per person, and clears it once sent", async () => {
    const first = render(<Held />);
    fireEvent.change(box(), { target: { value: "half a thought" } });
    first.unmount();
    render(<Held />);
    expect(box().value).toBe("half a thought");
    cleanup();
    auth.user = { id: "u-ben" };
    render(<Held />);
    expect(box().value).toBe("");
    cleanup();
    auth.user = { id: "u-ana" };
    render(<KitComposer place="tower" label="Tower" sendLabel="Ask Scarlet" onSend={() => {}} />);
    expect(box().value).toBe("");
    cleanup();
    render(<Held />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ask Scarlet" }));
    });
    expect(box().value).toBe("");
  });

  it("keeps the words when the send says it did not go", async () => {
    render(<KitComposer place="kept" label="Ask" sendLabel="Ask Scarlet" onSend={() => false} />);
    fireEvent.change(box(), { target: { value: "try again" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ask Scarlet" }));
    });
    expect(box().value).toBe("try again");
  });

  it("writes at body size, never smaller", () => {
    render(<Held />);
    const cls = box().className.split(/\s+/);
    expect(cls).toContain("text-base");
    expect(cls.some((c) => /(^|:)text-(xs|sm)$/.test(c))).toBe(false);
  });

  it("moves only where motion is welcome", () => {
    render(<Held />);
    const moving = Array.from(document.querySelectorAll("[class]"))
      .flatMap((el) => el.getAttribute("class")!.split(/\s+/))
      .filter((c) => /(^|:)(transition|animate|duration)/.test(c));
    expect(moving.length).toBeGreaterThan(0);
    for (const c of moving) expect(c).toMatch(/motion-safe:/);
  });
});

describe("KitChat: the conversation keeps a third", () => {
  it("caps the composer so the conversation keeps a third after the greeting", () => {
    heights.set("data-kit-chat", 600);
    heights.set("data-kit-chat-head", 150);
    render(
      <KitChat head={<p>Evening, Rosa.</p>} conversationLabel="Your conversation with Scarlet" composer={{ place: "panel", label: "Ask Scarlet", sendLabel: "Ask Scarlet", onSend: () => {} }}>
        <p>Earlier words</p>
      </KitChat>,
    );
    fireEvent.change(box(), { target: { value: lines(40) } });
    // 600 high, 150 greeting: the box may take 600 - 200 - 150 = 250, so the conversation keeps 200, a third.
    expect(box().style.height).toBe("250px");
    expect(600 - 150 - parseFloat(box().style.height)).toBeGreaterThanOrEqual(600 / 3);
  });

  it("follows the newest message", () => {
    const view = (n: number) => (
      <KitChat conversationLabel="Talk" composer={{ place: "f", label: "Ask", sendLabel: "Ask Scarlet", onSend: () => {}, follow: n }}>
        <p>{n}</p>
      </KitChat>
    );
    const { rerender } = render(view(1));
    const log = screen.getByRole("log");
    Object.defineProperty(log, "scrollHeight", { configurable: true, value: 900 });
    rerender(view(2));
    expect(log.scrollTop).toBe(900);
  });
});

describe("voice", () => {
  const speak = (words: string) =>
    act(() => {
      engine.FakeRecognition.last!.onresult!({ resultIndex: 0, results: [Object.assign([{ transcript: words }], { isFinal: true })] });
    });

  it("lands the words in the composer and never sends", () => {
    const onSend = vi.fn();
    render(<Held onSend={onSend} />);
    fireEvent.click(screen.getByRole("button", { name: /Speak instead of typing/ }));
    speak("open the Store");
    expect(box().value).toBe("open the Store");
    expect(onSend).not.toHaveBeenCalled();
    // The words can be edited before anything is sent.
    fireEvent.change(box(), { target: { value: "open the Tower" } });
    expect(box().value).toBe("open the Tower");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("never submits the form a text box sits in", () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    function Form() {
      return (
        <form onSubmit={onSubmit}>
          <KitTextBox label="Why this role" place="apply:why" />
          <button type="submit">Send my application</button>
        </form>
      );
    }
    render(<Form />);
    const mic = screen.getByRole("button", { name: /Speak instead of typing/ }) as HTMLButtonElement;
    expect(mic.type).toBe("button");
    fireEvent.click(mic);
    speak("I grow food");
    expect(box().value).toBe("I grow food");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("says where the sound goes on the first press only, in the full and brief settings", () => {
    const first = render(<KitTextBox label="Notes" place="n1" />);
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Speak instead of typing/ }));
    expect(screen.getByRole("status").textContent).toContain("browser maker's servers");
    expect(window.localStorage.getItem(VOICE_TOLD_KEY)).toBe("1");
    first.unmount();
    render(<KitTextBox label="Notes" place="n1" />);
    fireEvent.click(screen.getByRole("button", { name: /Speak instead of typing/ }));
    expect(screen.queryByRole("status")).toBeNull();
    cleanup();
    window.localStorage.clear();
    render(<KitTextBox label="Notes" place="n2" brief />);
    fireEvent.click(screen.getByRole("button", { name: /Speak instead of typing/ }));
    expect(screen.getByRole("status").textContent).toBe("Your browser's speech service hears this, often on its maker's servers. The village gets only your words.");
  });

  it("draws its own marks inline", () => {
    render(<Held />);
    const mic = screen.getByRole("button", { name: /Speak instead of typing/ });
    expect(mic.querySelector('[data-kit-mark="mic"]')).not.toBeNull();
  });
});

describe("where voice does not go", () => {
  it("is a rule on the field's type, autocomplete, inputMode and name", () => {
    expect(voiceAllowed({})).toBe(true);
    expect(voiceAllowed({ type: "text" })).toBe(true);
    expect(voiceAllowed({ type: "search" })).toBe(true);
    for (const type of ["password", "number", "tel", "email", "date"]) expect(voiceAllowed({ type })).toBe(false);
    for (const autoComplete of ["current-password", "new-password", "one-time-code", "cc-number", "cc-csc", "cc-exp", "transaction-amount"])
      expect(voiceAllowed({ autoComplete })).toBe(false);
    for (const inputMode of ["numeric", "decimal", "tel"]) expect(voiceAllowed({ inputMode })).toBe(false);
    for (const name of ["api-key", "apiKey", "secret", "iban", "routingNumber", "account_number", "bank-account", "card-number"])
      expect(voiceAllowed({ name })).toBe(false);
    expect(voiceAllowed({ name: "card-summary" })).toBe(true);
  });

  it("puts no microphone on a password, code, key, card or number field", () => {
    const cases: Array<Record<string, string>> = [
      { type: "password" },
      { type: "number" },
      { autoComplete: "one-time-code" },
      { autoComplete: "cc-number" },
      { inputMode: "numeric" },
      { name: "stripe-secret" },
    ];
    for (const extra of cases) {
      render(<KitInput label="Field" value="" onChange={() => {}} {...extra} />);
      expect(screen.queryByRole("button", { name: /Speak instead of typing/ }), JSON.stringify(extra)).toBeNull();
      cleanup();
    }
    render(<KitTextBox label="Amount" inputMode="decimal" value="" onChange={() => {}} />);
    expect(screen.queryByRole("button", { name: /Speak instead of typing/ })).toBeNull();
    cleanup();
    render(<KitInput label="Your name" value="" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: /Speak instead of typing/ })).toBeTruthy();
  });
});

describe("KitTextBox, the plain shape", () => {
  it("starts at two lines, has no Send, adds a line on Enter, and grows to two thirds of its holder", () => {
    function InDialog() {
      const holder = useRef<HTMLDivElement>(null);
      return (
        <div ref={holder} data-h="450">
          <KitTextBox label="The note" place="dialog" holder={holder} />
        </div>
      );
    }
    render(<InDialog />);
    expect(box().rows).toBe(2);
    expect(screen.queryByRole("button", { name: /send|ask/i })).toBeNull();
    fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.change(box(), { target: { value: lines(40) } });
    expect(box().style.height).toBe("300px");
    expect(box().style.overflowY).toBe("auto");
  });

  it("keeps the form's own value when the form holds it", () => {
    const onChange = vi.fn();
    render(<KitTextBox label="Summary" value="from the form" onChange={onChange} />);
    expect(box().value).toBe("from the form");
    fireEvent.change(box(), { target: { value: "edited" } });
    expect(onChange).toHaveBeenCalledWith("edited");
  });
});
