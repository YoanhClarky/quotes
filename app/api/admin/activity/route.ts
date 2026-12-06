import { apiError, apiJson } from "@/lib/api/response";
import { adminEnabled, currentAdmin } from "@/lib/admin/auth";
import { getPool } from "@/lib/db/pool";
import { activityReady, unseenCount } from "@/lib/visual/activity";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** How many visuals saved or downloaded the signed-in administrator has not seen yet: what the badge in the back office's menu shows. */
export async function GET() {
  if (!adminEnabled()) return apiError(404, "not_found", "No such endpoint.");
  const admin = await currentAdmin();
  if (admin === null) return apiError(401, "unauthenticated", "Sign in first.");
  const db = getPool();
  return apiJson({ unseen: (await activityReady(db)) ? await unseenCount(db, admin.email) : 0 });
}
