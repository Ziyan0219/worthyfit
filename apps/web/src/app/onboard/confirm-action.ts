"use server";

import { openDb } from "@worthyfit/db";
import { revalidatePath } from "next/cache";

export type AssetEdit = {
  asset_id: string;
  title?: string;
  body?: string;
};

/**
 * Persists an edit + flips user_confirmed_at to NOW(). Atomic so a failure
 * after the UPDATE cannot leave a half-edited row marked confirmed.
 */
export async function confirmAsset(edit: AssetEdit): Promise<void> {
  const db = openDb();
  const now = new Date().toISOString();
  const tx = db.$client.transaction(() => {
    if (edit.title !== undefined || edit.body !== undefined) {
      db.$client
        .prepare(
          `UPDATE profile_assets
              SET title = COALESCE(@title, title),
                  body  = COALESCE(@body, body)
            WHERE id = @id`,
        )
        .run({ id: edit.asset_id, title: edit.title ?? null, body: edit.body ?? null });
    }
    db.$client
      .prepare("UPDATE profile_assets SET user_confirmed_at = ? WHERE id = ?")
      .run(now, edit.asset_id);
  });
  tx();
  revalidatePath("/onboard");
}
