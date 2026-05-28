import { redirect } from "next/navigation";
import { openDb } from "@worthyfit/db";
import { getOrCreateDefaultUserId } from "./onboard/actions.js";

export const dynamic = "force-dynamic";

export default async function Home() {
  const userId = await getOrCreateDefaultUserId();
  // "Has a career profile" = any non-pending row, i.e. resume.parse has bumped
  // the version past 0. Treating the v0 row (version 0, parser_model='pending')
  // as "no profile" so a half-finished upload still routes to /onboard.
  const row = openDb().$client
    .prepare(
      `SELECT id FROM career_profiles
        WHERE user_id = ? AND profile_version > 0
        LIMIT 1`,
    )
    .get(userId) as { id: string } | undefined;
  redirect(row ? "/feed" : "/onboard");
}
