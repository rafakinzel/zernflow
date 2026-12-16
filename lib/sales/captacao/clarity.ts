/**
 * Microsoft Clarity's data export: one call a day (the API allows about 10),
 * the last 24 hours, stored whole in sales_clarity_daily. The token
 * (CLARITY_EXPORT_TOKEN) belongs to the project, so the call names no project.
 */
export const CLARITY_EXPORT_URL =
  "https://www.clarity.ms/export-data/api/v1/project-live-insights?numOfDays=1";

export async function fetchClarityDay(token: string): Promise<unknown> {
  const res = await fetch(CLARITY_EXPORT_URL, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Clarity returned ${res.status}`);
  return res.json();
}

export interface ClaritySummary {
  sessions: number | null;
  scrollDepth: number | null;
  rageClicks: number | null;
  deadClicks: number | null;
  quickBacks: number | null;
}

/**
 * The few numbers the tab shows, read defensively: the export is a list of
 * { metricName, information: [ {...} ] } and a missing metric is null.
 */
export function summarizeClarity(metrics: unknown): ClaritySummary {
  const list = Array.isArray(metrics) ? (metrics as Array<Record<string, unknown>>) : [];
  const read = (metric: string, key: string): number | null => {
    const info = list.find((m) => m.metricName === metric)?.information;
    const first = Array.isArray(info) ? (info[0] as Record<string, unknown> | undefined) : undefined;
    const n = Number(first?.[key]);
    return first && Number.isFinite(n) ? n : null;
  };
  return {
    sessions: read("Traffic", "totalSessionCount"),
    scrollDepth: read("ScrollDepth", "averageScrollDepth"),
    rageClicks: read("RageClickCount", "subTotal"),
    deadClicks: read("DeadClickCount", "subTotal"),
    quickBacks: read("QuickbackClick", "subTotal"),
  };
}
