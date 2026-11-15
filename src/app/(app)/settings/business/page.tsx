import { BusinessForm } from "@/features/settings/components/business-form";
import { getBusinessSettings } from "@/features/settings/service";
import { requirePermission } from "@/lib/auth";

export default async function BusinessSettingsPage() {
  const ctx = await requirePermission("settings.manage");
  const settings = await getBusinessSettings(ctx);
  return <BusinessForm settings={settings} />;
}
