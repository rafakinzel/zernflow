/**
 * The numbers on the "Captação L24" tab, computed from the stored rows.
 * Pure: no database, no clock except the `now` passed in.
 */

export interface SignupRow {
  ac_contact_id: string;
  subscribed_at: string;
  utm_source: string | null;
  utm_campaign: string | null;
  utm_medium: string | null;
  utm_content: string | null;
  utm_term: string | null;
  device: string | null;
}

export interface SpendRow {
  ad_name: string | null;
  adset_name: string | null;
  campaign_name: string | null;
  spend: number | string;
}

export interface AdNameParts {
  stage: string;
  angle: string;
  photo: string;
  caption: string;
  format: string;
}

export const NO_ORIGIN = "(sem origem)";
export const UNCLASSIFIED = "não classificado";

/**
 * An ad's name has five parts joined by `_`:
 * etapa-leva_ângulo_foto_legenda_formato (e.g. cap-l1_aula-gratuita_ai_leg-a_imagem).
 * Anything else is null, and lands in "não classificado".
 */
export function parseAdName(name: string | null | undefined): AdNameParts | null {
  const parts = (name ?? "").trim().split("_").map((p) => p.trim());
  if (parts.length !== 5 || parts.some((p) => !p)) return null;
  const [stage, angle, photo, caption, format] = parts;
  return { stage, angle, photo, caption, format };
}

/** Spend divided by signups; null when either side has nothing to divide. */
export function costPerSignup(spend: number, signups: number): number | null {
  if (!(signups > 0) || !(spend > 0)) return null;
  return Math.round((spend / signups) * 100) / 100;
}

export interface GroupLine {
  name: string;
  signups: number;
  spend: number;
  cost: number | null;
}

export interface CaptureReport {
  signups: number;
  withOrigin: number;
  today: number;
  hourlyToday: number[];
  spend: number;
  cost: number | null;
  byCampaign: GroupLine[];
  byAdset: GroupLine[];
  byAd: GroupLine[];
  byAngle: GroupLine[];
  byPhoto: GroupLine[];
  byCaption: GroupLine[];
  byFormat: GroupLine[];
  byPlacement: GroupLine[];
  byDevice: GroupLine[];
}

/** Names from the page and from Meta are matched ignoring case and edge spaces. */
const keyOf = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

class Groups {
  private map = new Map<string, { name: string; people: Set<string>; spend: number }>();

  private at(name: string) {
    const key = keyOf(name);
    let g = this.map.get(key);
    if (!g) {
      g = { name: name.trim(), people: new Set(), spend: 0 };
      this.map.set(key, g);
    }
    return g;
  }

  person(name: string, contactId: string) {
    this.at(name).people.add(contactId);
  }

  money(name: string, spend: number) {
    // Meta's spelling wins for display: it is the name Rafa sees in Ads Manager.
    const g = this.at(name);
    g.name = name.trim();
    g.spend += spend;
  }

  lines(): GroupLine[] {
    return [...this.map.values()]
      .map((g) => ({
        name: g.name,
        signups: g.people.size,
        spend: Math.round(g.spend * 100) / 100,
        cost: costPerSignup(g.spend, g.people.size),
      }))
      .sort((a, b) => b.signups - a.signups || b.spend - a.spend || a.name.localeCompare(b.name));
  }
}

function dayAndHour(iso: string, timeZone: string): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

const INGREDIENTS = ["angle", "photo", "caption", "format"] as const;

export function buildCaptureReport(
  signups: SignupRow[],
  spend: SpendRow[],
  now: Date,
  timeZone: string
): CaptureReport {
  const g = {
    campaign: new Groups(),
    adset: new Groups(),
    ad: new Groups(),
    angle: new Groups(),
    photo: new Groups(),
    caption: new Groups(),
    format: new Groups(),
    placement: new Groups(),
    device: new Groups(),
  };

  const people = new Set<string>();
  const withOrigin = new Set<string>();
  const todayPeople = new Set<string>();
  const hourly = Array.from({ length: 24 }, () => new Set<string>());
  const today = dayAndHour(now.toISOString(), timeZone).day;

  for (const s of signups) {
    const who = s.ac_contact_id;
    people.add(who);
    if (keyOf(s.utm_source)) withOrigin.add(who);

    const when = dayAndHour(s.subscribed_at, timeZone);
    if (when.day === today) {
      todayPeople.add(who);
      hourly[when.hour]?.add(who);
    }

    const label = (v: string | null) => (keyOf(v) ? (v as string) : NO_ORIGIN);
    g.campaign.person(label(s.utm_campaign), who);
    g.adset.person(label(s.utm_term), who);
    g.ad.person(label(s.utm_content), who);
    g.placement.person(label(s.utm_medium), who);
    g.device.person(keyOf(s.device) ? (s.device as string) : "(não informado)", who);

    const parts = parseAdName(s.utm_content);
    for (const k of INGREDIENTS) {
      g[k].person(parts ? parts[k] : keyOf(s.utm_content) ? UNCLASSIFIED : NO_ORIGIN, who);
    }
  }

  let total = 0;
  for (const r of spend) {
    const money = Number(r.spend) || 0;
    if (money <= 0) continue;
    total += money;
    g.campaign.money(r.campaign_name || UNCLASSIFIED, money);
    g.adset.money(r.adset_name || UNCLASSIFIED, money);
    g.ad.money(r.ad_name || UNCLASSIFIED, money);
    const parts = parseAdName(r.ad_name);
    for (const k of INGREDIENTS) g[k].money(parts ? parts[k] : UNCLASSIFIED, money);
  }
  total = Math.round(total * 100) / 100;

  return {
    signups: people.size,
    withOrigin: withOrigin.size,
    today: todayPeople.size,
    hourlyToday: hourly.map((h) => h.size),
    spend: total,
    // Spend only buys signups that came with a label, so organic ones are left out.
    cost: costPerSignup(total, withOrigin.size),
    byCampaign: g.campaign.lines(),
    byAdset: g.adset.lines(),
    byAd: g.ad.lines(),
    byAngle: g.angle.lines(),
    byPhoto: g.photo.lines(),
    byCaption: g.caption.lines(),
    byFormat: g.format.lines(),
    byPlacement: g.placement.lines(),
    byDevice: g.device.lines(),
  };
}
