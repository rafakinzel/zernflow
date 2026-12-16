import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import {
  ActiveCampaignError,
  findContactIdByEmail,
  getContactDetail,
  listSubscribedContactIds,
  type ACContactDetail,
  type ActiveCampaignCredentials,
} from "@/lib/activecampaign";
import { CAPTURE_FIELDS, CAPTURE_LIST_ID } from "./config";

type Service = SupabaseClient<Database>;

export interface Signup {
  ac_contact_id: string;
  email: string;
  subscribed_at: string;
  utm_source: string | null;
  utm_campaign: string | null;
  utm_medium: string | null;
  utm_content: string | null;
  utm_term: string | null;
  device: string | null;
}

/**
 * The signup a contact represents, read only from what the ActiveCampaign API
 * said about them, or null when they are not subscribed to the launch list.
 */
export function signupFromContact(c: ACContactDetail, now = new Date()): Signup | null {
  const sub = c.lists.find((l) => l.list === CAPTURE_LIST_ID && l.status === "1");
  if (!sub) return null;
  const f = (id: string) => c.fields[id]?.trim() || null;
  const date = sub.sdate ? new Date(sub.sdate) : now;
  return {
    ac_contact_id: c.id,
    email: c.email.trim().toLowerCase(),
    subscribed_at: (isNaN(date.getTime()) ? now : date).toISOString(),
    utm_source: f(CAPTURE_FIELDS.utm_source),
    utm_campaign: f(CAPTURE_FIELDS.utm_campaign),
    utm_medium: f(CAPTURE_FIELDS.utm_medium),
    utm_content: f(CAPTURE_FIELDS.utm_content),
    utm_term: f(CAPTURE_FIELDS.utm_term),
    device: f(CAPTURE_FIELDS.device),
  };
}

/** Same contact, same five labels: same signup, written once. */
export function signupFingerprint(s: Signup): string {
  return createHash("sha256")
    .update(
      [CAPTURE_LIST_ID, s.ac_contact_id, s.utm_source, s.utm_campaign, s.utm_medium, s.utm_content, s.utm_term]
        .map((v) => v ?? "")
        .join("\u0000")
    )
    .digest("hex");
}

export interface SignupDeps {
  findContactId(email: string): Promise<string | null>;
  fetchContact(contactId: string): Promise<ACContactDetail | null>;
  save(signup: Signup): Promise<void>;
}

export interface Notice {
  contactId: string | null;
  email: string | null;
}

/**
 * Reads the parts of an ActiveCampaign notice we use: only who it is about.
 * Notices come form-encoded (`contact[id]`, `contact[email]`); JSON is
 * accepted too. Nothing else in the body is trusted.
 */
export async function readNotice(request: Request): Promise<Notice> {
  const type = request.headers.get("content-type") ?? "";
  let get: (k: string) => unknown;
  try {
    if (type.includes("application/json")) {
      const body = (await request.json()) as Record<string, unknown>;
      const contact = (body.contact ?? {}) as Record<string, unknown>;
      get = (k) => body[`contact[${k}]`] ?? contact[k];
    } else {
      const form = new URLSearchParams(await request.text());
      get = (k) => form.get(`contact[${k}]`);
    }
  } catch {
    return { contactId: null, email: null };
  }
  const id = String(get("id") ?? "").trim();
  const email = String(get("email") ?? "").trim();
  return {
    contactId: /^\d+$/.test(id) ? id : null,
    email: email.includes("@") ? email : null,
  };
}

/**
 * The notice is not signed, so it only says whom to look up. The signup is
 * written only if the API confirms that contact is subscribed to the launch
 * list, and with the API's values, never the notice's.
 */
export async function recordFromNotice(
  notice: Notice,
  deps: SignupDeps
): Promise<"recorded" | "ignored"> {
  const id = notice.contactId ?? (notice.email ? await deps.findContactId(notice.email) : null);
  if (!id) return "ignored";
  const contact = await deps.fetchContact(id);
  const signup = contact ? signupFromContact(contact) : null;
  if (!signup) return "ignored";
  await deps.save(signup);
  return "recorded";
}

export interface ReconcileResult {
  onList: number;
  missing: number;
  recorded: number;
  left: number;
  stoppedBy?: "rate_limit" | "time";
}

/**
 * The safety net behind the notice, and the one-off import: every contact on
 * the list with no stored signup is looked up and recorded, until the time
 * budget runs out. A rate limit stops the run; nothing is marked as done, so
 * the next run picks up the same contacts.
 */
export async function reconcileSignups(deps: {
  listIds(): Promise<string[]>;
  knownIds(): Promise<Set<string>>;
  fetchContact(contactId: string): Promise<ACContactDetail | null>;
  save(signup: Signup): Promise<void>;
  deadline: number;
  pauseMs?: number;
}): Promise<ReconcileResult> {
  const [ids, known] = await Promise.all([deps.listIds(), deps.knownIds()]);
  const missing = ids.filter((id) => !known.has(id));
  let recorded = 0;
  let done = 0;
  let stoppedBy: ReconcileResult["stoppedBy"];

  for (const id of missing) {
    if (Date.now() > deps.deadline) {
      stoppedBy = "time";
      break;
    }
    try {
      const contact = await deps.fetchContact(id);
      const signup = contact ? signupFromContact(contact) : null;
      if (signup) {
        await deps.save(signup);
        recorded++;
      }
    } catch (err) {
      if (err instanceof ActiveCampaignError && err.status === 429) {
        stoppedBy = "rate_limit";
        break;
      }
      throw err;
    }
    done++;
    // ActiveCampaign allows about 5 calls a second per account, shared with the flows.
    if (deps.pauseMs) await new Promise((r) => setTimeout(r, deps.pauseMs));
  }

  return { onList: ids.length, missing: missing.length, recorded, left: missing.length - done, stoppedBy };
}

// ── Wiring to the real services ─────────────────────────────────────────────

export function saveSignup(service: Service, workspaceId: string, recordedBy: "aviso" | "conferencia") {
  return async (s: Signup) => {
    const { error } = await service.from("sales_signups").upsert(
      {
        workspace_id: workspaceId,
        list_id: CAPTURE_LIST_ID,
        ...s,
        fingerprint: signupFingerprint(s),
        recorded_by: recordedBy,
      },
      { onConflict: "workspace_id,fingerprint", ignoreDuplicates: true }
    );
    if (error) throw new Error(`sales_signups: ${error.message}`);
  };
}

export async function knownContactIds(service: Service, workspaceId: string): Promise<Set<string>> {
  const ids = new Set<string>();
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await service
      .from("sales_signups")
      .select("ac_contact_id")
      .eq("workspace_id", workspaceId)
      .eq("list_id", CAPTURE_LIST_ID)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`sales_signups: ${error.message}`);
    for (const r of data ?? []) ids.add(r.ac_contact_id);
    if (!data || data.length < PAGE) return ids;
  }
}

export function acDeps(credentials: ActiveCampaignCredentials) {
  return {
    findContactId: (email: string) => findContactIdByEmail(credentials, email),
    fetchContact: (id: string) => getContactDetail(credentials, id),
    listIds: () => listSubscribedContactIds(credentials, CAPTURE_LIST_ID),
  };
}
