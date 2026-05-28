"use client";

import { useState, useTransition, type ChangeEvent } from "react";
import { uploadResume } from "./actions.js";

export const CONSENT_TEXT =
  "Your resume text will be sent to the AI provider to extract structure. Review and edit before saving.";

export function UploadForm({ userId }: { userId: string }) {
  const [hasFile, setHasFile] = useState(false);
  const [consented, setConsented] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const canSubmit = hasFile && consented && !pending;

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) {
      setHasFile(false);
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      setError("File is larger than 10 MB.");
      setHasFile(false);
      return;
    }
    setError(null);
    setHasFile(true);
  }

  async function onSubmit(formData: FormData) {
    formData.set("user_id", userId);
    startTransition(async () => {
      try {
        await uploadResume(formData);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed.");
      }
    });
  }

  return (
    <form action={onSubmit} style={{ display: "grid", gap: 16, maxWidth: 560 }}>
      <label>
        <span>Resume PDF (≤ 10 MB)</span>
        <input
          type="file"
          name="resume"
          accept="application/pdf"
          onChange={onFileChange}
          data-testid="resume-file"
          required
        />
      </label>

      <p data-testid="consent-text" style={{ fontSize: 14, color: "#555" }}>
        {CONSENT_TEXT}
      </p>

      <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input
          type="checkbox"
          checked={consented}
          onChange={(e) => setConsented(e.target.checked)}
          data-testid="consent-checkbox"
        />
        <span>I understand</span>
      </label>

      {error && (
        <p data-testid="upload-error" role="alert" style={{ color: "crimson" }}>
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        data-testid="submit"
        style={{ padding: "8px 16px" }}
      >
        {pending ? "Uploading…" : "Upload resume"}
      </button>
    </form>
  );
}
