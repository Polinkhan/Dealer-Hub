import { UsersTable } from "@/features/settings/components/users-table";
import { listUsers } from "@/features/settings/service";
import { requirePermission } from "@/lib/auth";

export default async function UsersPage() {
  const ctx = await requirePermission("user.manage");
  return <UsersTable users={await listUsers(ctx)} />;
}
