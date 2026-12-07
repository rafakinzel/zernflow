import { notFound } from "next/navigation";
import { SalesPage } from "@/components/sales/sales-page";

export default async function VendasAbaPage({
  params,
}: {
  params: Promise<{ aba: string }>;
}) {
  const { aba } = await params;
  // The first tab lives at /dashboard/vendas; an empty segment never reaches
  // here, so anything else must be one of the named tabs.
  if (!aba) notFound();
  return <SalesPage slug={aba} />;
}
