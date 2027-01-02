// @vitest-environment jsdom
/**
 * "Upload a picture" beside a picture box in Admin, Pages: the address the
 * upload door returns lands in the box, only a picture counts, and a failed
 * upload says so and leaves the box alone. The Pages editor shows the button
 * on the Whole site share picture, where the founder needs it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PictureUpload, { PictureUploadPassword } from "./PictureUpload";
import PagesEditor from "./PagesEditor";

type Call = { path: string; method: string; auth: string | null; file: File | null };

function stubUpload(answer: { status: number; body: unknown }, calls: Call[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: any, init?: any) => {
      const path = String(url);
      if (path.endsWith("/admin/brand/image")) {
        const body = init?.body as FormData;
        calls.push({ path, method: init?.method, auth: new Headers(init?.headers).get("authorization"), file: body.get("file") as File | null });
        return new Response(JSON.stringify(answer.body), { status: answer.status });
      }
      if (path.endsWith("/api/admin/content")) return new Response("{}", { status: 200 });
      return new Response("{}", { status: 404 });
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

const photo = () => new File([new Uint8Array([0xff, 0xd8, 0xff])], "roles-card.jpg", { type: "image/jpeg" });

function draw(onUploaded: (a: string) => void) {
  render(
    <PictureUploadPassword.Provider value="pw">
      <PictureUpload onUploaded={onUploaded} />
    </PictureUploadPassword.Provider>,
  );
  return screen.getByLabelText("Upload a picture") as HTMLInputElement;
}

describe("Upload a picture", () => {
  it("posts the file to the brand upload door, signed in, and puts the address it returns in the box", async () => {
    const calls: Call[] = [];
    stubUpload({ status: 200, body: { url: "/api/uploads/brand-1a2b.webp", kind: "image" } }, calls);
    const onUploaded = vi.fn();
    const input = draw(onUploaded);
    expect(input.accept).toBe("image/jpeg,image/png,image/webp,image/avif");
    fireEvent.change(input, { target: { files: [photo()] } });
    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith("/api/uploads/brand-1a2b.webp"));
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].auth).toBeTruthy();
    expect(calls[0].file?.name).toBe("roles-card.jpg");
    expect(await screen.findByRole("status")).toHaveTextContent("Uploaded. Press Save to use it.");
  });

  it("refuses a document the same door accepted, so only a picture reaches a picture box", async () => {
    stubUpload({ status: 200, body: { url: "/api/uploads/brand-guide-9z.pdf", kind: "document" } }, []);
    const onUploaded = vi.fn();
    fireEvent.change(draw(onUploaded), { target: { files: [photo()] } });
    expect(await screen.findByRole("status")).toHaveTextContent("That file is not a picture.");
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it("says why when the server refuses, and leaves the box alone", async () => {
    stubUpload({ status: 503, body: { error: "Image processing is unavailable on this server, so the image was not saved." } }, []);
    const onUploaded = vi.fn();
    fireEvent.change(draw(onUploaded), { target: { files: [photo()] } });
    expect(await screen.findByRole("status")).toHaveTextContent("Image processing is unavailable");
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it("draws nothing where no admin password is given", () => {
    const { container } = render(<PictureUpload onUploaded={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is beside the Whole site share picture in the Pages editor, and fills that box", async () => {
    stubUpload({ status: 200, body: { url: "/api/uploads/share-7c.webp", kind: "image" } }, []);
    render(<PagesEditor password="pw" />);
    fireEvent.change(await screen.findByLabelText("Page"), { target: { value: "site" } });
    const box = (await screen.findAllByLabelText(/^Picture address/))[0] as HTMLInputElement;
    const buttons = await screen.findAllByLabelText("Upload a picture");
    fireEvent.change(buttons[0], { target: { files: [photo()] } });
    await waitFor(() => expect(box.value).toBe("/api/uploads/share-7c.webp"));
  });
});
