import { getWorkspace } from "@/lib/workspace";
import { Sidebar } from "@/components/sidebar";
import { getSalesAccess } from "@/lib/sales/access";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { workspace, user, supabase } = await getWorkspace();

  const [{ data: memberships }, salesAccess] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("role, workspaces(id, name, slug, avatar_url)")
      .eq("user_id", user.id),
    getSalesAccess(supabase, workspace.id, user.id),
  ]);

  const workspaces = (memberships ?? [])
    .map((m) => ({
      ...(m.workspaces as {
        id: string;
        name: string;
        slug: string;
        avatar_url: string | null;
      }),
      role: m.role,
    }))
    .filter((w) => w.id);

  return (
    <div className="flex h-screen">
      <Sidebar
        workspace={{ id: workspace.id, name: workspace.name, avatar_url: workspace.avatar_url }}
        user={{ id: user.id, email: user.email }}
        workspaces={workspaces}
        showSales={salesAccess !== "none"}
      />
      <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
