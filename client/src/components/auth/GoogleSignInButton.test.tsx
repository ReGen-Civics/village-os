// @vitest-environment jsdom
/** An invitation goes along when a Google trip that failed is tried again from the sign-in page, and only then. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("./signInMethods", () => ({ fetchSignInMethods: async () => ({ password: true, google: true, inviteOnly: true }) }));
import GoogleSignInButton from "./GoogleSignInButton";

/** The button drawn at this address, and the invitation its link carries. */
const at = async (address: string, props: { invite?: string; portal?: boolean } = {}) => {
  cleanup();
  window.history.replaceState(null, "", address);
  render(<GoogleSignInButton next="/profile" {...props} />);
  const link = await screen.findByRole("link", { name: "Continue with Google" });
  return { link, invite: new URL(link.getAttribute("href")!, "http://x.test").searchParams.get("invite") };
};
/** jsdom does not navigate, so the press is stopped at the document. */
const stop = (e: Event) => e.preventDefault();
beforeEach(() => {
  window.sessionStorage.clear();
  document.addEventListener("click", stop);
});
afterEach(() => {
  cleanup();
  document.removeEventListener("click", stop);
});

const BACK = "/login?oauth=error&reason=cancelled";

describe("the invitation a Google trip left with", () => {
  it("is taken along again from the sign-in page a cancelled trip comes back to, however often", async () => {
    fireEvent.click((await at("/register?invite=tok-1", { invite: "tok-1" })).link);
    const again = await at(BACK);
    expect(again.invite).toBe("tok-1");
    fireEvent.click(again.link);
    expect((await at(BACK)).invite).toBe("tok-1");
  });

  it("is not read by an ordinary sign-in or at the entrance, and a trip with none forgets it", async () => {
    fireEvent.click((await at("/register?invite=tok-1", { invite: "tok-1" })).link);
    expect((await at(BACK, { portal: true })).invite).toBeNull();
    const plain = await at("/login");
    expect(plain.invite).toBeNull();
    fireEvent.click(plain.link);
    expect((await at(BACK)).invite).toBeNull();
  });
});
