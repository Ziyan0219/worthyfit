import { openDb } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "./actions.js";
import { UploadForm } from "./upload-form.js";
import { ParseStatus } from "./parse-status.js";
import { AssetsReview, type ProfileAssetRow } from "./assets-review.js";

export const dynamic = "force-dynamic";

type SearchParams = { profile?: string; request?: string };

function readJobsForRequest(requestId: string) {
  return openDb().$client
    .prepare(
      `SELECT kind, status FROM jobs WHERE request_id = ? ORDER BY created_at ASC`,
    )
    .all(requestId) as Array<{ kind: string; status: string }>;
}

function readProfileAssets(profileId: string): ProfileAssetRow[] {
  return openDb().$client
    .prepare(
      `SELECT id, kind, title, body, user_confirmed_at
         FROM profile_assets
        WHERE profile_id = ?
        ORDER BY created_at ASC`,
    )
    .all(profileId) as ProfileAssetRow[];
}

export default async function OnboardPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const userId = await getOrCreateDefaultUserId();
  const params = await searchParams;
  const profileId = params.profile;
  const requestId = params.request;

  if (!profileId || !requestId) {
    return (
      <main style={{ fontFamily: "system-ui", padding: 32 }}>
        <h1>Onboard</h1>
        <p>Upload your resume to get started.</p>
        <UploadForm userId={userId} />
      </main>
    );
  }

  const profileExists = openDb().$client
    .prepare("SELECT id FROM career_profiles WHERE id = ? AND user_id = ?")
    .get(profileId, userId) as { id: string } | undefined;
  if (!profileExists) {
    return (
      <main style={{ fontFamily: "system-ui", padding: 32 }}>
        <h1>Onboard</h1>
        <p>That upload could not be found — please try again.</p>
        <UploadForm userId={userId} />
      </main>
    );
  }

  const jobs = readJobsForRequest(requestId);
  const parseJob = jobs.find((j) => j.kind === "resume.parse");
  const normalizeJob = jobs.find((j) => j.kind === "resume.normalize");
  const parseDone = parseJob?.status === "completed";
  const normalizeDone = normalizeJob?.status === "completed";

  // Both jobs must finish (resume.parse chains resume.normalize on success;
  // profile_assets only exist after resume.normalize). If anything's still
  // pending/running OR resume.normalize hasn't even been enqueued yet
  // (parse still pending), show the polling view.
  if (!parseDone || !normalizeDone) {
    return (
      <main style={{ fontFamily: "system-ui", padding: 32 }}>
        <h1>Onboard</h1>
        <ParseStatus profileId={profileId} requestId={requestId} />
      </main>
    );
  }

  const assets = readProfileAssets(profileId);
  return (
    <main style={{ fontFamily: "system-ui", padding: 32 }}>
      <h1>Onboard</h1>
      <AssetsReview assets={assets} />
    </main>
  );
}
