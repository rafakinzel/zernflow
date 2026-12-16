import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspace } from "@/lib/workspace";
import { getSalesAccess } from "@/lib/sales/access";
import { findSalesTab } from "@/lib/sales/tabs";
import { SalesTabs } from "@/components/sales/sales-tabs";
import { CaptacaoReport } from "@/components/sales/captacao-report";
import { TaggedLinkBuilder } from "@/components/sales/tagged-link-builder";

/**
 * Every page of the sales area goes through here, so the access check runs
 * in the page itself (a layout check runs alongside the page in the App
 * Router, not before it). Someone not on the list gets a plain 404: the area
 * does not announce that it exists.
 */
export async function SalesPage({ slug }: { slug?: string }) {
  const tab = findSalesTab(slug);
  if (!tab) notFound();

  const { workspace, user, supabase } = await getWorkspace();
  const access = await getSalesAccess(supabase, workspace.id, user.id);
  if (access === "none") notFound();

  return (
    <div className="flex h-full flex-col">
      <SalesTabs />

      <div className="flex-1 overflow-auto">
        <div className={`mx-auto px-6 py-8 ${tab.slug === "captacao" ? "max-w-5xl" : "max-w-3xl"}`}>
          <h1 className="text-xl font-semibold tracking-tight">{tab.name}</h1>

          {access === "needs_code" ? (
            <div className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
              <p className="font-medium">
                Vendas só abre com o código do celular.
              </p>
              <p className="mt-1">
                Ative o aplicativo autenticador em{" "}
                <Link href="/dashboard/settings" className="underline">
                  Settings
                </Link>
                , na parte Security, e entre de novo com o código.
              </p>
            </div>
          ) : tab.slug === "links" ? (
            <TaggedLinkBuilder />
          ) : tab.slug === "captacao" ? (
            <CaptacaoReport supabase={supabase} workspaceId={workspace.id} />
          ) : (
            <div className="mt-6 space-y-4 rounded-lg border border-dashed border-border p-6 text-sm">
              <p className="font-medium text-muted-foreground">
                Ainda não ligada. Entra no passo {tab.step} da construção.
              </p>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  O que vai mostrar
                </p>
                <p className="mt-1">{tab.shows}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  De onde vêm os dados
                </p>
                <p className="mt-1">{tab.source}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
