import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { META_AD_ACCOUNT, META_GRAPH } from "./config";

/**
 * Meta Ads, read only: spend per ad per day from the Insights API. Only GET
 * calls exist here; the token (META_ADS_READ_TOKEN) should carry ads_read
 * alone, so even a mistake could not change a campaign.
 */

interface InsightRow {
  ad_id?: string;
  ad_name?: string;
  adset_name?: string;
  campaign_name?: string;
  spend?: string;
  impressions?: string;
  inline_link_clicks?: string;
  account_currency?: string;
  date_start?: string;
}

export class MetaError extends Error {}

export async function fetchAdSpend(token: string, since: string, until: string) {
  const params = new URLSearchParams({
    level: "ad",
    fields: "ad_id,ad_name,adset_name,campaign_name,spend,impressions,inline_link_clicks,account_currency",
    time_increment: "1",
    time_range: JSON.stringify({ since, until }),
    limit: "500",
  });
  let url: string | undefined = `${META_GRAPH}/${META_AD_ACCOUNT}/insights?${params}`;
  const rows: InsightRow[] = [];

  for (let page = 0; url && page < 50; page++) {
    // The token goes in a header, so it is in no URL, log or paging link.
    const res: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const body = (await res.json().catch(() => ({}))) as {
      data?: InsightRow[];
      paging?: { next?: string };
      error?: { message?: string; code?: number };
    };
    if (!res.ok || body.error) {
      throw new MetaError(`Meta returned ${res.status}: ${body.error?.message ?? "no message"}`);
    }
    rows.push(...(body.data ?? []));
    const next = body.paging?.next;
    url = next && new URL(next).origin === new URL(META_GRAPH).origin ? next : undefined;
  }

  return rows
    .filter((r) => r.ad_id && r.date_start)
    .map((r) => ({
      day: r.date_start as string,
      ad_id: r.ad_id as string,
      ad_name: r.ad_name ?? null,
      adset_name: r.adset_name ?? null,
      campaign_name: r.campaign_name ?? null,
      spend: Number(r.spend ?? 0) || 0,
      impressions: Number(r.impressions ?? 0) || 0,
      link_clicks: Number(r.inline_link_clicks ?? 0) || 0,
      currency: r.account_currency ?? null,
    }));
}

export async function saveAdSpend(
  service: SupabaseClient<Database>,
  workspaceId: string,
  rows: Awaited<ReturnType<typeof fetchAdSpend>>
) {
  if (!rows.length) return;
  const now = new Date().toISOString();
  const { error } = await service
    .from("sales_ad_spend")
    .upsert(rows.map((r) => ({ ...r, workspace_id: workspaceId, updated_at: now })), {
      onConflict: "workspace_id,ad_id,day",
    });
  if (error) throw new Error(`sales_ad_spend: ${error.message}`);
}
