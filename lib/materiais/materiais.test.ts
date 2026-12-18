import { afterEach, describe, expect, it, vi } from "vitest";
import { inscreverNaLista, salvarNoActiveCampaign } from "./contato-ac";
import { criarCodigo, lerCodigo, personalizarBotoes, personalizarLink } from "./codigo";
import { validarCadastro } from "./validar";
import { destinoDeMateriais, ehHostDeMateriais } from "./host";

const KEY = "k".repeat(40);
const ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";

describe("material code", () => {
  it("round-trips a contact id", () => {
    const c = criarCodigo(ID, KEY)!;
    expect(c).toMatch(/^[0-9a-f]{32}\.[A-Za-z0-9_-]{22}$/);
    expect(c).not.toContain("-");
    expect(lerCodigo(c, KEY)).toBe(ID);
  });

  it("refuses a forged or altered code", () => {
    const c = criarCodigo(ID, KEY)!;
    const otherId = "00000000" + c.slice(8);
    expect(lerCodigo(otherId, KEY)).toBeNull();
    expect(lerCodigo(c, "x".repeat(40))).toBeNull();
    expect(lerCodigo(c.slice(0, -1) + (c.endsWith("A") ? "B" : "A"), KEY)).toBeNull();
    expect(lerCodigo("lixo", KEY)).toBeNull();
    expect(lerCodigo(null, KEY)).toBeNull();
  });

  it("does nothing without a secret", () => {
    expect(criarCodigo(ID, null)).toBeNull();
    expect(lerCodigo("a".repeat(32) + "." + "b".repeat(22), null)).toBeNull();
  });
});

describe("personalised links", () => {
  it("leaves every link without the placeholder exactly as drawn", () => {
    const url = "https://thiagoborrelli.com/material/x.pdf?utm=1";
    expect(personalizarLink(url, ID)).toBe(url);
    const msg = { text: "oi", buttons: [{ type: "url", title: "PDF", url }] };
    expect(personalizarBotoes(msg, ID)).toBe(msg);
  });

  it("fills the placeholder with the code when the secret is set", () => {
    process.env.MATERIAIS_SECRET = KEY;
    const out = personalizarLink("https://materiais.thiagoborrelli.com/teste?c={{codigo_lead}}", ID);
    expect(out).toBe(`https://materiais.thiagoborrelli.com/teste?c=${criarCodigo(ID, KEY)}`);
    delete process.env.MATERIAIS_SECRET;
  });

  it("drops the empty parameter when there is no code", () => {
    expect(personalizarLink("https://m.example.com/teste?c={{codigo_lead}}", ID)).toBe("https://m.example.com/teste");
    expect(personalizarLink("https://m.example.com/teste?a=1&c={{codigo_lead}}", null)).toBe("https://m.example.com/teste?a=1");
  });

  it("only touches the buttons that ask for it", () => {
    process.env.MATERIAIS_SECRET = KEY;
    const msg = {
      text: "oi",
      buttons: [
        { type: "url", title: "Material", url: "https://m.example.com/teste?c={{codigo_lead}}" },
        { type: "url", title: "Site", url: "https://thiagoborrelli.com" },
        { type: "postback", title: "Sim", payload: "SIM" },
      ],
    };
    const out = personalizarBotoes(msg, ID);
    expect(out.buttons[0].url).toContain(criarCodigo(ID, KEY)!);
    expect(out.buttons[1]).toEqual(msg.buttons[1]);
    expect(out.buttons[2]).toEqual(msg.buttons[2]);
    expect(msg.buttons[0].url).toContain("{{codigo_lead}}");
    delete process.env.MATERIAIS_SECRET;
  });
});

describe("sign-up check", () => {
  it("accepts a name and an e-mail", () => {
    expect(validarCadastro({ nome: "  Ana  Paula ", email: "Ana@Exemplo.com ", t: 9000 })).toEqual({
      ok: true,
      nome: "Ana Paula",
      email: "ana@exemplo.com",
    });
  });

  it("treats only the hidden field as a robot, never a quick autofill", () => {
    expect(validarCadastro({ nome: "Ana", email: "a@b.com", campo_b7: "x", t: 9000 })).toEqual({ ok: false, robo: true });
    expect(validarCadastro({ nome: "Ana", email: "a@b.com", t: 500 }).ok).toBe(true);
  });

  it("refuses a bad e-mail or a link as a name", () => {
    expect(validarCadastro({ nome: "Ana", email: "ana@", t: 9000 }).ok).toBe(false);
    expect(validarCadastro({ nome: "http://spam.com", email: "a@b.com", t: 9000 }).ok).toBe(false);
    expect(validarCadastro({ nome: "A", email: "a@b.com", t: 9000 }).ok).toBe(false);
  });
});

describe("materiais host", () => {
  it("is recognised by its name", () => {
    expect(ehHostDeMateriais("materiais.thiagoborrelli.com")).toBe(true);
    expect(ehHostDeMateriais("materiais.localhost:3000")).toBe(true);
    expect(ehHostDeMateriais("bot.thiagoborrelli.com")).toBe(false);
    expect(ehHostDeMateriais(null)).toBe(false);
  });

  it("serves only material pages and their sign-up", () => {
    expect(destinoDeMateriais("/teste")).toEqual({ tipo: "reescrever", caminho: "/materiais/teste" });
    expect(destinoDeMateriais("/api/materiais/cadastro")).toEqual({ tipo: "seguir" });
    expect(destinoDeMateriais("/")).toEqual({ tipo: "nao_existe" });
    expect(destinoDeMateriais("/dashboard")).toEqual({ tipo: "reescrever", caminho: "/materiais/dashboard" });
    expect(destinoDeMateriais("/dashboard/flows")).toEqual({ tipo: "nao_existe" });
    expect(destinoDeMateriais("/api/v1/flows")).toEqual({ tipo: "nao_existe" });
  });
});

describe("saving to ActiveCampaign", () => {
  const cred = { baseUrl: "https://x.api-us1.com", apiKey: "k" };
  const pedido = { nome: "Ana", email: "ana@exemplo.com", instagram: "@ana", campoInstagram: "21" };
  afterEach(() => vi.unstubAllGlobals());

  function fakeAC(existing: { id: string; nome?: string; instagram?: string } | null) {
    const writes: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (init?.method === "POST") {
        writes.push(JSON.parse(String(init.body)));
        return Response.json({ contact: { id: existing?.id ?? "9" } });
      }
      if (u.includes("contacts?email=")) return Response.json({ contacts: existing ? [{ id: existing.id }] : [] });
      return Response.json({
        contact: { id: existing!.id, email: pedido.email, firstName: existing!.nome ?? "" },
        fieldValues: existing!.instagram ? [{ field: "21", value: existing!.instagram }] : [],
      });
    });
    return writes;
  }

  it("creates a new person with name and @", async () => {
    const writes = fakeAC(null);
    expect(await salvarNoActiveCampaign(cred, pedido)).toBe("9");
    expect(writes).toEqual([
      { contact: { email: "ana@exemplo.com", firstName: "Ana", fieldValues: [{ field: "21", value: "@ana" }] } },
    ]);
  });

  it("never changes the name or @ somebody already has", async () => {
    const writes = fakeAC({ id: "7", nome: "Maria", instagram: "@outra" });
    expect(await salvarNoActiveCampaign(cred, pedido)).toBe("7");
    expect(writes).toEqual([]);
  });

  it("fills in an empty name", async () => {
    const writes = fakeAC({ id: "7", instagram: "@ana" });
    expect(await salvarNoActiveCampaign(cred, { ...pedido, instagram: null })).toBe("7");
    expect(writes).toEqual([{ contact: { email: "ana@exemplo.com", firstName: "Ana" } }]);
  });

  it("fills in an empty @ without touching the name", async () => {
    const writes = fakeAC({ id: "7", nome: "Maria" });
    expect(await salvarNoActiveCampaign(cred, pedido)).toBe("7");
    expect(writes).toEqual([{ contact: { email: "ana@exemplo.com", fieldValues: [{ field: "21", value: "@ana" }] } }]);
  });
});

describe("joining the materials list", () => {
  const cred = { baseUrl: "https://x.api-us1.com", apiKey: "k" };
  afterEach(() => vi.unstubAllGlobals());

  function fakeAC(contactLists: Array<{ list: string; status: string }>) {
    const writes: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        writes.push(JSON.parse(String(init.body)));
        return Response.json({});
      }
      return Response.json({ contact: { id: "7", email: "ana@exemplo.com" }, contactLists, fieldValues: [] });
    });
    return writes;
  }

  it("adds somebody who was never on the list", async () => {
    const writes = fakeAC([{ list: "3", status: "1" }]);
    expect(await inscreverNaLista(cred, "7", "4")).toBe(true);
    expect(writes).toEqual([{ contactList: { list: 4, contact: 7, status: 1 } }]);
  });

  it("adds somebody who left another list", async () => {
    const writes = fakeAC([{ list: "3", status: "2" }]);
    expect(await inscreverNaLista(cred, "7", "27")).toBe(true);
    expect(writes).toEqual([{ contactList: { list: 27, contact: 7, status: 1 } }]);
  });

  it("refuses a name with a link in it", () => {
    expect(validarCadastro({ nome: "tinyurl.com/x", email: "a@b.com" }).ok).toBe(false);
    expect(validarCadastro({ nome: "J.Silva", email: "a@b.com" }).ok).toBe(true);
  });

  it("never brings back somebody who unsubscribed", async () => {
    const writes = fakeAC([{ list: "4", status: "2" }]);
    expect(await inscreverNaLista(cred, "7", "4")).toBe(false);
    expect(writes).toEqual([]);
  });
});
