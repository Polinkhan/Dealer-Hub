import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Topbar } from "@/components/layout/topbar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getFormat } from "@/lib/format-server";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [business, fmt, cookieStore] = await Promise.all([
    db.business.findUniqueOrThrow({ where: { id: user.businessId }, select: { name: true, nameBn: true } }),
    getFormat(),
    cookies(),
  ]);
  const sidebarOpen = cookieStore.get("sidebar_state")?.value !== "false";

  return (
    <SidebarProvider defaultOpen={sidebarOpen}>
      <AppSidebar role={user.role} businessName={fmt.name(business)} />
      <SidebarInset className="min-w-0">
        <Topbar name={user.name} role={user.role} />
        <div className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
