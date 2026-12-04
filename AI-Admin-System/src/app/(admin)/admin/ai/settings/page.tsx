import { AiSettingManager } from "@/components/ai/AiSettingManager";
import { hasPermission, requirePermission } from "@/lib/auth/permission";

export default async function AiSettingsPage() {
  const user = await requirePermission("ai:setting:list");

  return <AiSettingManager canUpdate={hasPermission(user, "ai:setting:update")} />;
}
