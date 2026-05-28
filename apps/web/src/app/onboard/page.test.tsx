import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { UploadForm, CONSENT_TEXT } from "./upload-form.js";

describe("/onboard upload form", () => {
  it("renders the spec §11.4 consent text", () => {
    render(<UploadForm userId="default-user-v0" />);
    expect(screen.getByTestId("consent-text").textContent).toBe(CONSENT_TEXT);
  });

  it("disables submit until both a file is chosen AND consent is checked", () => {
    render(<UploadForm userId="default-user-v0" />);
    const submit = screen.getByTestId("submit") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    // consent only — still disabled
    fireEvent.click(screen.getByTestId("consent-checkbox"));
    expect(submit.disabled).toBe(true);

    // add a file — now enabled
    const file = new File([Buffer.from("pdf-bytes")], "resume.pdf", { type: "application/pdf" });
    const input = screen.getByTestId("resume-file") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    expect(submit.disabled).toBe(false);

    // un-check consent — disabled again
    fireEvent.click(screen.getByTestId("consent-checkbox"));
    expect(submit.disabled).toBe(true);
  });

  it("rejects files larger than 10 MB with a visible error", () => {
    render(<UploadForm userId="default-user-v0" />);
    const tooBig = new File([new Uint8Array(11 * 1024 * 1024)], "huge.pdf", { type: "application/pdf" });
    const input = screen.getByTestId("resume-file") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [tooBig] } });
    expect(screen.getByTestId("upload-error").textContent).toMatch(/10 MB/);
    fireEvent.click(screen.getByTestId("consent-checkbox"));
    expect((screen.getByTestId("submit") as HTMLButtonElement).disabled).toBe(true);
  });
});
