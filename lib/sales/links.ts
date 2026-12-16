/**
 * Links with UTM labels for everything outside the ads (bio, stories, posts,
 * direct, e-mail, WhatsApp, YouTube). The standard is
 * `Central de Vendas/links-com-etiquetas.md` (Rafa, 16/12/2026): lower case,
 * hyphens, no accents; utm_term is always "organico"; "meta" is only for ads,
 * so it is not offered here.
 */

export const LINK_PAGES = [{ label: "Imersão (thiagoborrelli.com/imersao)", url: "https://thiagoborrelli.com/imersao/" }] as const;

export const LINK_LAUNCHES = [{ label: "L24, captação da Imersão", campaign: "l24-captacao-imersao" }] as const;

export const LINK_SOURCES = ["instagram", "email", "whatsapp", "youtube", "site"] as const;

/** `prefix` starts utm_content; `dated` puts the day right after it. */
export const LINK_MEDIUMS = [
  { value: "bio", prefix: "bio", dated: false },
  { value: "stories", prefix: "story", dated: true },
  { value: "post", prefix: "post", dated: true },
  { value: "reels", prefix: "reels", dated: true },
  { value: "direct", prefix: "direct", dated: false },
  { value: "email", prefix: "email", dated: false },
  { value: "grupo", prefix: "grupo", dated: true },
  { value: "video", prefix: "video", dated: false },
] as const;

export type LinkSource = (typeof LINK_SOURCES)[number];
export type LinkMedium = (typeof LINK_MEDIUMS)[number]["value"];

/** "Convite pra Aula!" → "convite-pra-aula". */
export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** utm_content: e.g. story-2026-12-26-convite, email-01-convite, bio. */
export function pieceLabel(medium: LinkMedium, piece: string, day: string): string {
  const m = LINK_MEDIUMS.find((x) => x.value === medium)!;
  return [m.prefix, m.dated ? day : "", slugify(piece)].filter(Boolean).join("-");
}

export function buildTaggedLink(input: {
  pageUrl: string;
  source: LinkSource;
  medium: LinkMedium;
  campaign: string;
  piece: string;
  /** YYYY-MM-DD, used by the dated places. */
  day: string;
}): string {
  const url = new URL(input.pageUrl);
  url.searchParams.set("utm_source", input.source);
  url.searchParams.set("utm_medium", input.medium);
  url.searchParams.set("utm_campaign", slugify(input.campaign));
  url.searchParams.set("utm_content", pieceLabel(input.medium, input.piece, input.day));
  url.searchParams.set("utm_term", "organico");
  return url.toString();
}

/** Short links live at bot.thiagoborrelli.com/l/<code> (migration 00037). */
export const SHORT_LINK_BASE = "https://bot.thiagoborrelli.com/l/";

/** Only links to one of our pages may be shortened, so /l/ never sends anyone elsewhere. */
export function isShortenable(url: string): boolean {
  return LINK_PAGES.some((p) => url.startsWith(p.url));
}

const CODE_CHARS = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 6 characters without look-alikes (0/O, 1/l/I): about 30 billion codes. */
export function newShortCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}
