import { requireAdmin } from "@/app/admin-auth";
import { AdminDashboard } from "./admin-dashboard";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireAdmin("/admin");
  return <AdminDashboard adminEmail="邮箱已验证" hasAllowlist signOutPath="/api/admin/login" />;
}
