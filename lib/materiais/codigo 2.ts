import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The code a material link carries, so the page knows which Instagram contact
 * tapped the button without anybody's name, @ or e-mail in the address.
 *
 * It is the contact's id (a uuid, meaningless outside this database) with an
 * HMAC over it: the page trusts the id only if the signature matches, so
 * nobody can type in somebody else's id. The secret is MATERIAIS_SECRET.
 *
 * Shape: 32 hex characters of the uuid, a dot, 22 characters of signature.
 */

const PLACEHOLDER = "{{codigo_lead}}";
const SIG_LENGTH = 22;

function secret(): string | null {
  const value = process.env.MATERIAIS_SECRET;
  return value && value.length >= 32 ? value : null;
}

function sign(hexId: string, key: string): string {
  return createHmac("sha256", key)
    .update(`materiais:v1:${hexId}`)
    .digest("base64url")
    .slice(0, SIG_LENGTH);
}

export function criarCodigo(contactId: string, key = secret()): string | null {
  if (!key) return null;
  const hex = contactId.replace(/-/g, "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  return `${hex}.${sign(hex, key)}`;
}

/** The contact id the code names, or null when it is malformed or forged. */
export function lerCodigo(codigo: string | null | undefined, key = secret()): string | null {
  if (!key || !codigo) return null;
  const match = /^([0-9a-f]{32})\.([A-Za-z0-9_-]{22})$/.exec(codigo);
  if (!match) return null;
  const [, hex, given] = match;
  const expected = Buffer.from(sign(hex, key));
  const got = Buffer.from(given);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Fills the code into a link that asks for it. Only a link with
 * {{codigo_lead}} changes, so every other button in every other flow goes out
 * exactly as drawn. Without a secret or a valid contact, the parameter is
 * dropped and the link still opens the page (just without the @).
 */
export function personalizarLink(url: string, contactId: string | null | undefined): string {
  if (!url.includes(PLACEHOLDER)) return url;
  const codigo = contactId ? criarCodigo(contactId) : null;
  if (codigo) return url.split(PLACEHOLDER).join(codigo);
  return url
    .split(PLACEHOLDER)
    .join("")
    .replace(/([?&])[A-Za-z_]+=(&|$)/g, (_m, sep: string, next: string) => (next === "&" ? sep : ""))
    .replace(/[?&]$/, "");
}

/** The same, for every link button of a message. */
export function personalizarBotoes<T extends { buttons?: Array<{ type?: string; url?: string }> }>(
  message: T,
  contactId: string | null | undefined
): T {
  if (!message.buttons?.some((b) => b.url?.includes(PLACEHOLDER))) return message;
  return {
    ...message,
    buttons: message.buttons.map((b) =>
      b.url ? { ...b, url: personalizarLink(b.url, contactId) } : b
    ),
  };
}
