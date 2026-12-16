import { describe, expect, it } from "vitest";
import { buildTaggedLink, isShortenable, newShortCode, pieceLabel, slugify, LINK_SOURCES } from "./links";

describe("slugify", () => {
  it("lower case, hyphens, no accents or spaces", () => {
    expect(slugify("  Convite pra Aula!  ")).toBe("convite-pra-aula");
    expect(slugify("Lembrete — Última chamada")).toBe("lembrete-ultima-chamada");
    expect(slugify("ação_ÇÃO 2")).toBe("acao-cao-2");
    expect(slugify("!!!")).toBe("");
  });
});

describe("pieceLabel", () => {
  it("puts the day after the place for dated places", () => {
    expect(pieceLabel("stories", "Convite", "2026-12-26")).toBe("story-2026-12-26-convite");
    expect(pieceLabel("grupo", "lembrete", "2026-12-30")).toBe("grupo-2026-12-30-lembrete");
  });

  it("leaves the day out where the standard has none", () => {
    expect(pieceLabel("bio", "", "2026-12-26")).toBe("bio");
    expect(pieceLabel("email", "01 Convite", "2026-12-26")).toBe("email-01-convite");
    expect(pieceLabel("direct", "Palavra", "2026-12-26")).toBe("direct-palavra");
  });
});

describe("buildTaggedLink", () => {
  it("builds the bio link exactly as the standard lists it", () => {
    expect(
      buildTaggedLink({
        pageUrl: "https://thiagoborrelli.com/imersao/",
        source: "instagram",
        medium: "bio",
        campaign: "l24-captacao-imersao",
        piece: "",
        day: "2026-12-26",
      })
    ).toBe(
      "https://thiagoborrelli.com/imersao/?utm_source=instagram&utm_medium=bio&utm_campaign=l24-captacao-imersao&utm_content=bio&utm_term=organico"
    );
  });

  it("normalizes what is typed", () => {
    const link = new URL(
      buildTaggedLink({
        pageUrl: "https://thiagoborrelli.com/imersao/",
        source: "whatsapp",
        medium: "grupo",
        campaign: "l24-captacao-imersao",
        piece: "Lembrete da Aula & Bônus",
        day: "2026-12-30",
      })
    );
    expect(link.searchParams.get("utm_content")).toBe("grupo-2026-12-30-lembrete-da-aula-bonus");
    expect(link.searchParams.get("utm_term")).toBe("organico");
  });

  it("never offers meta, which belongs to the ads", () => {
    expect(LINK_SOURCES).not.toContain("meta");
  });
});

describe("short links", () => {
  it("only our own pages can be shortened, so /l/ never sends anyone elsewhere", () => {
    const link = buildTaggedLink({ pageUrl: "https://thiagoborrelli.com/imersao/", source: "instagram", medium: "bio", campaign: "l24-captacao-imersao", piece: "", day: "2026-12-26" });
    expect(isShortenable(link)).toBe(true);
    expect(isShortenable("https://evil.com/?u=https://thiagoborrelli.com/imersao/")).toBe(false);
    expect(isShortenable("https://thiagoborrelli.com.evil.com/imersao/")).toBe(false);
    expect(isShortenable("javascript:alert(1)")).toBe(false);
  });

  it("codes are 6 characters the redirect and the database accept", () => {
    for (let i = 0; i < 200; i++) expect(newShortCode()).toMatch(/^[A-Za-z0-9]{6}$/);
  });
});
