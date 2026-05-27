import { isSensitiveLeak, type ProfileIdentity } from "@worthyfit/shared";

export type PiiGuardOptions = {
  bypass_for_resume_parse: boolean;
  purpose: string;
};

export type PiiGuardResult =
  | { ok: true }
  | { ok: false; field: "email" | "phone" | "address" };

export function piiGuard(
  prompt: string,
  identity: ProfileIdentity,
  opts: PiiGuardOptions,
): PiiGuardResult {
  // Bypass is honored ONLY for purpose='resume.parse'. Any other purpose
  // setting bypass=true is ignored — this is enforced here, not by callers.
  const bypass = opts.bypass_for_resume_parse && opts.purpose === "resume.parse";
  if (bypass) return { ok: true };
  const leak = isSensitiveLeak(prompt, identity);
  if (leak.leaked) return { ok: false, field: leak.field };
  return { ok: true };
}
