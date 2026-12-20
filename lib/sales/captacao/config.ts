/**
 * The L24 capture (plan of 16/12/2026, `Central de Vendas/portal/plano.md`).
 * shortcut: fixed to one launch; when a second launch needs its own tab, move
 * these into a table keyed by launch.
 */

import { CURRENT_LAUNCH_LIST_ID } from "@/lib/current-launch";

/** ActiveCampaign list "[L24] RD - Jan 2027", form 9. */
export const CAPTURE_LIST_ID = CURRENT_LAUNCH_LIST_ID;

/** Contact fields the Imersão page fills (ActiveCampaign field ids). */
export const CAPTURE_FIELDS = {
  utm_source: "1",
  utm_campaign: "2",
  utm_medium: "3",
  utm_content: "4",
  utm_term: "5",
  device: "8",
} as const;

/** Ads run 24/12/2026 to 12/01/2027. Spend before this is not read by default. */
export const CAPTURE_START = "2026-12-24";

export const META_AD_ACCOUNT = "act_2696467773950909";
export const META_GRAPH = "https://graph.facebook.com/v27.0";

export const CLARITY_PROJECT = "zqrjhdjtll";
export const CLARITY_RECORDINGS_URL = `https://clarity.microsoft.com/projects/view/${CLARITY_PROJECT}/impressions`;

/** Days and hours on the screen are counted in this time zone. */
export const CAPTURE_TIME_ZONE = "Australia/Sydney";
