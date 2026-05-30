import { z } from "zod";

const SensitiveString = z.object({
  value: z.string(),
  sensitive: z.boolean(),
});
export type SensitiveString = z.infer<typeof SensitiveString>;

export const ProfileIdentity = z.object({
  full_name: z.string().min(1),
  email: SensitiveString,
  phone: SensitiveString,
  address: SensitiveString,
  links: z.array(SensitiveString),
});
export type ProfileIdentity = z.infer<typeof ProfileIdentity>;

export const CareerAssetProfile = z.object({
  identity: ProfileIdentity,
  summary: z.string(),
  projects: z.array(
    z.object({
      title: z.string(),
      body: z.string(),
      tags: z.array(z.string()),
    }),
  ),
  experiences: z.array(
    z.object({
      employer: z.string(),
      title: z.string(),
      start: z.string(),
      end: z.string().nullable().optional(),
      body: z.string(),
    }),
  ),
  proof_points: z.array(z.string()),
  skills: z.array(z.string()),
  preferences: z.object({
    remote_only: z.boolean(),
    locations: z.array(z.string()),
  }),
  constraints: z.object({
    visa_required: z.boolean(),
  }),
});
export type CareerAssetProfile = z.infer<typeof CareerAssetProfile>;

export type RedactedIdentity = {
  full_name: string;
  email: string;
  phone: string;
  address: string;
  links: string[];
};

export type RedactedProfile = Omit<CareerAssetProfile, "identity"> & {
  identity: RedactedIdentity;
};

export function redactProfile(p: CareerAssetProfile): RedactedProfile {
  const id = p.identity;
  const redactScalar = (s: SensitiveString): string =>
    s.sensitive ? "[redacted]" : s.value;
  return {
    ...p,
    identity: {
      full_name: id.full_name,
      email: redactScalar(id.email),
      phone: redactScalar(id.phone),
      address: redactScalar(id.address),
      links: id.links.map((l) => (l.sensitive ? "[redacted]" : l.value)),
    },
  };
}

export type LeakResult =
  | { leaked: false }
  | { leaked: true; field: "email" | "phone" | "address" };

export function isSensitiveLeak(promptBody: string, id: ProfileIdentity): LeakResult {
  const checks: Array<{ field: "email" | "phone" | "address"; raw: string }> = [
    { field: "email", raw: id.email.value },
    { field: "phone", raw: id.phone.value },
    { field: "address", raw: id.address.value },
  ];
  for (const c of checks) {
    if (id[c.field].sensitive && c.raw.length > 0 && promptBody.includes(c.raw)) {
      return { leaked: true, field: c.field };
    }
  }
  return { leaked: false };
}
