import { describe, expect, it, vi } from "vitest";
import { recordFromNotice, readNotice, reconcileSignups, signupFingerprint, signupFromContact, type Signup } from "./signups";
import { ActiveCampaignError, type ACContactDetail } from "@/lib/activecampaign";
import { secretsMatch } from "@/lib/cron-auth";

const onList = (id: string, over: Partial<ACContactDetail> = {}): ACContactDetail => ({
  id,
  email: `Pessoa${id}@Exemplo.com`,
  lists: [{ list: "26", status: "1", sdate: "2026-12-24T10:00:00-06:00" }],
  fields: { "1": "meta", "2": "L24", "3": "Instagram_Stories", "4": "cap-l1_a_b_c_imagem", "5": "Público A", "8": "celular" },
  ...over,
});

function deps(contacts: Record<string, ACContactDetail>) {
  const saved: Signup[] = [];
  return {
    saved,
    findContactId: vi.fn(async (email: string) =>
      Object.values(contacts).find((c) => c.email.toLowerCase() === email.toLowerCase())?.id ?? null
    ),
    fetchContact: vi.fn(async (id: string) => contacts[id] ?? null),
    save: vi.fn(async (s: Signup) => void saved.push(s)),
  };
}

describe("a fake notice", () => {
  it("is refused at the door without the secret", () => {
    expect(secretsMatch("chute", "o-segredo")).toBe(false);
    expect(secretsMatch("", "o-segredo")).toBe(false);
    expect(secretsMatch("o-segredo", undefined)).toBe(false);
    expect(secretsMatch("o-segredo", "o-segredo")).toBe(true);
  });

  it("writes nothing for a contact the API does not know", async () => {
    const d = deps({});
    expect(await recordFromNotice({ contactId: "999", email: null }, d)).toBe("ignored");
    expect(d.save).not.toHaveBeenCalled();
  });

  it("writes nothing when the API says the contact is not on list 26", async () => {
    const d = deps({
      "5": onList("5", { lists: [{ list: "12", status: "1", sdate: null }] }),
      "6": onList("6", { lists: [{ list: "26", status: "2", sdate: null }] }),
    });
    expect(await recordFromNotice({ contactId: "5", email: null }, d)).toBe("ignored");
    expect(await recordFromNotice({ contactId: "6", email: null }, d)).toBe("ignored");
    expect(d.save).not.toHaveBeenCalled();
  });

  it("writes the API's values, never the notice's", async () => {
    const d = deps({ "7": onList("7") });
    const req = new Request("https://x", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "type=subscribe&list=26&contact[id]=7&contact[email]=intruso@mal.com&contact[fields][4]=anuncio-falso",
    });
    const notice = await readNotice(req);
    expect(await recordFromNotice(notice, d)).toBe("recorded");
    expect(d.saved[0]).toMatchObject({ ac_contact_id: "7", email: "pessoa7@exemplo.com", utm_content: "cap-l1_a_b_c_imagem" });
  });

  it("does not put an odd contact id into the API path", async () => {
    const req = new Request("https://x", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "contact[id]=../../users/me",
    });
    expect((await readNotice(req)).contactId).toBeNull();
  });
});

describe("signupFromContact", () => {
  it("reads the subscription date and the fields", () => {
    const s = signupFromContact(onList("1"))!;
    expect(s.subscribed_at).toBe("2026-12-24T16:00:00.000Z");
    expect(s.device).toBe("celular");
  });

  it("gives the same fingerprint to the same signup and another to a new origin", () => {
    const a = signupFromContact(onList("1"))!;
    const b = signupFromContact(onList("1", { fields: { ...onList("1").fields, "4": "outro" } }))!;
    expect(signupFingerprint(a)).toBe(signupFingerprint({ ...a, device: "computador" }));
    expect(signupFingerprint(a)).not.toBe(signupFingerprint(b));
  });
});

describe("reconcileSignups", () => {
  it("records only the missing ones and stops at a rate limit, leaving the rest", async () => {
    const saved: string[] = [];
    let calls = 0;
    const result = await reconcileSignups({
      listIds: async () => ["1", "2", "3", "4"],
      knownIds: async () => new Set(["1"]),
      fetchContact: async (id) => {
        if (++calls === 2) throw new ActiveCampaignError("slow down", 429);
        return onList(id);
      },
      save: async (s) => void saved.push(s.ac_contact_id),
      deadline: Date.now() + 10_000,
    });
    expect(saved).toEqual(["2"]);
    expect(result).toMatchObject({ onList: 4, missing: 3, recorded: 1, left: 2, stoppedBy: "rate_limit" });
  });
});
