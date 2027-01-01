// @vitest-environment jsdom
/**
 * After an account is deleted, what the server says stays (an address kept, a service that has not
 * confirmed) is read on the page that deleted it, under the real sign-in state.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/modules/ModuleProvider", () => ({ useModuleOn: () => false }));
vi.mock("@/i18n/LanguagePicker", () => ({ LanguagePicker: () => null }));
vi.mock("@/components/AccountEmailsPanel", () => ({ default: () => null }));
vi.mock("@/components/TimeZoneField", () => ({ default: () => null }));
vi.mock("@/components/BookingLinkField", () => ({ default: () => null }));
vi.mock("@/components/profile/AlignedSection", () => ({ default: () => null }));
vi.mock("@/components/profile/PrivacyPanel", () => ({ default: () => null }));
vi.mock("@/components/guide/GuideChoiceCard", () => ({ default: () => null }));
vi.mock("@/components/guide/GuideDataSection", () => ({ default: () => null }));
vi.mock("@/components/EmailFromVillage", () => ({ default: () => null }));
vi.mock("@/components/auth/ConfirmWithGoogle", () => ({
  useIdentityConfirm: () => ({ confirmed: false, returnError: "", reset: () => {} }),
  IdentityConfirmField: () => null,
  identityBody: () => ({}),
  identityReady: () => true,
}));

import ProfileSettings from "./ProfileSettings";
import { AuthProvider } from "@/contexts/AuthContext";
import { TOKEN_KEY } from "@/lib/gameApi";
import { readDraft, writeDraft } from "@/components/chat/draftStore";

const KEPT = "Your account is deleted. One address was never confirmed, so it was left alone.";

beforeEach(() => {
  window.localStorage.setItem(TOKEN_KEY, "t");
  window.history.replaceState(null, "", "/profile/settings#notifications");
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/profile") return Response.json({ id: "u1", name: "Ana", email: "ana@example.test", contactable: true });
    if (url === "/api/profile/prefs") return Response.json({ notify: { emailsOff: true } });
    if (url === "/api/profile/delete-account") return Response.json({ success: true, message: KEPT, external: { addressKept: true } });
    return Response.json({}, { status: 404 });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("the words after an account is deleted", () => {
  it("stay on the page to be read, with the session already gone", async () => {
    writeDraft("u1:c1", "half a message");
    render(<AuthProvider><ProfileSettings /></AuthProvider>);
    fireEvent.click(await screen.findByText("Delete my account"));
    fireEvent.click(screen.getByRole("button", { name: "Delete forever" }));
    await waitFor(() => expect(window.localStorage.getItem(TOKEN_KEY)).toBeNull());
    expect(await screen.findByText(KEPT)).toBeTruthy();
    expect(screen.getByRole("link", { name: "I have read this" }).getAttribute("href")).toBe("/");
    expect(window.location.pathname).toBe("/profile/settings");
    expect(readDraft("u1:c1")).toBe("");
  });
});
