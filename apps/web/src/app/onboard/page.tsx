import { openDb } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "./actions.js";
import { UploadForm } from "./upload-form.js";
import { ParseStatus } from "./parse-status.js";

export const dynamic = "force-dynamic";

type SearchParams = { profile?: string; request?: string };

export default async function OnboardPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const userId = await getOrCreateDefaultUserId();
  const params = await searchParams;
  const profileId = params.profile;
  const requestId = params.request;

  if (profileId && requestId) {
    // Verify the profile actually belongs to the default user before exposing
    // its state (defense in depth — single-user v0 still benefits from the
    // explicit guard so multi-user rollout doesn't accidentally leak).
    const row = openDb().$client
      .prepare("SELECT id FROM career_profiles WHERE id = ? AND user_id = ?")
      .get(profileId, userId) as { id: string } | undefined;
    if (!row) {
      return (
        <main style={{ fontFamily: "system-ui", padding: 32 }}>
          <h1>Onboard</h1>
          <p>That upload could not be found — please try again.</p>
          <UploadForm userId={userId} />
        </main>
      );
    }
    return (
      <main style={{ fontFamily: "system-ui", padding: 32 }}>
        <h1>Onboard</h1>
        <ParseStatus profileId={profileId} requestId={requestId} />
      </main>
    );
  }

  return (
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <h1>Onboard</h1>
      <p>Upload your resume to get started.</p>
      <UploadForm userId={userId} />
    </main>
  );
}
