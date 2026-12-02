import type { SupabaseClient } from "@supabase/supabase-js";
import type { GuideOverview } from "@/lib/guide/types";
import type { Activity, ActivitySecrets } from "@/lib/membership/activities";
import { ActivityDataError } from "./ActivityContent";
import { ActivityEditor } from "./ActivityForms";

export async function AdminActivityEditor({ db, activity, secrets }: {
  db: SupabaseClient; activity?: Activity; secrets?: ActivitySecrets;
}) {
  const { data, error } = await db.rpc("admin_guide_overview");
  if (error || !data) return <ActivityDataError />;
  const guides = (data as GuideOverview).people
    .filter(person => person.status === "active" && person.nickname)
    .map(({ id, nickname }) => ({ id, nickname }));
  return <ActivityEditor guides={guides} activity={activity} secrets={secrets} />;
}
