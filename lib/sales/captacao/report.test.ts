import { describe, expect, it } from "vitest";
import { buildCaptureReport, costPerSignup, parseAdName, signupKind, UNCLASSIFIED, type SignupRow } from "./report";

describe("parseAdName", () => {
  it("splits the five parts of a well-formed name", () => {
    expect(parseAdName("cap-l1_aula-gratuita_ai_leg-a_imagem")).toEqual({
      stage: "cap-l1",
      angle: "aula-gratuita",
      photo: "ai",
      caption: "leg-a",
      format: "imagem",
    });
  });

  it("refuses anything that is not exactly five non-empty parts", () => {
    expect(parseAdName("cap-l1_aula_ai_leg-a")).toBeNull();
    expect(parseAdName("cap-l1_aula_ai_leg-a_imagem_extra")).toBeNull();
    expect(parseAdName("cap-l1__ai_leg-a_imagem")).toBeNull();
    expect(parseAdName("Anúncio novo")).toBeNull();
    expect(parseAdName("")).toBeNull();
    expect(parseAdName(null)).toBeNull();
  });

  it("ignores spaces around the parts", () => {
    expect(parseAdName(" cap-l1_aula_ai_leg-a_video ")?.format).toBe("video");
  });
});

describe("costPerSignup", () => {
  it("divides spend by signups, in cents", () => {
    expect(costPerSignup(100, 3)).toBe(33.33);
    expect(costPerSignup(50, 2)).toBe(25);
  });

  it("is empty when there is nothing to divide", () => {
    expect(costPerSignup(40, 0)).toBeNull();
    expect(costPerSignup(0, 5)).toBeNull();
  });
});

const signup = (id: string, content: string | null, extra: Partial<SignupRow> = {}): SignupRow => ({
  ac_contact_id: id,
  subscribed_at: "2026-12-24T01:30:00Z", // 12:30 in Sydney
  utm_source: content ? "meta" : null,
  utm_campaign: content ? "L24 Captação" : null,
  utm_medium: content ? "Instagram_Stories" : null,
  utm_content: content,
  utm_term: content ? "Público A" : null,
  device: "celular",
  ...extra,
});

describe("buildCaptureReport", () => {
  const ad = "cap-l1_aula-gratuita_ai_leg-a_imagem";
  const report = buildCaptureReport(
    [
      signup("1", ad),
      signup("2", ad.toUpperCase()), // same ad, other spelling
      signup("2", ad), // same person, same ad again: counted once
      signup("3", "anuncio-solto"),
      signup("4", null, { subscribed_at: "2026-12-23T01:00:00Z" }),
      signup("5", "story-2026-12-24-convite", { utm_source: "instagram", utm_medium: "stories", utm_term: "organico" }),
      signup("6", "email-01-convite", { utm_source: "email", utm_medium: "email", utm_term: "organico", subscribed_at: "2026-12-23T01:00:00Z" }),
    ],
    [
      { ad_name: ad, adset_name: "Público A", campaign_name: "L24 Captação", spend: "60" },
      { ad_name: "cap-l1_dor_real_leg-b_video", adset_name: "Público A", campaign_name: "L24 Captação", spend: 30 },
    ],
    new Date("2026-12-24T05:00:00Z"),
    "Australia/Sydney"
  );

  it("counts people, not rows", () => {
    expect(report.signups).toBe(6);
    expect(report.withOrigin).toBe(5);
    expect(report.fromAds).toBe(3);
    expect(report.organic).toBe(2);
    expect(report.byAd.find((l) => l.name === ad)).toMatchObject({ signups: 2, spend: 60, cost: 30 });
  });

  it("keeps spend that brought no signup, with no cost", () => {
    expect(report.byAd.find((l) => l.name === "cap-l1_dor_real_leg-b_video")).toMatchObject({ signups: 0, spend: 30, cost: null });
  });

  it("sums by ingredient and sends odd names to não classificado", () => {
    expect(report.byAngle.find((l) => l.name === "aula-gratuita")).toMatchObject({ signups: 2, spend: 60 });
    expect(report.byAngle.find((l) => l.name === UNCLASSIFIED)?.signups).toBe(1);
    // Organic and unlabelled signups never land in the ad tables.
    expect(report.byAngle.reduce((n, l) => n + l.signups, 0)).toBe(3);
    expect(report.byCampaign.map((l) => l.name)).toEqual(["L24 Captação"]);
  });

  it("divides total spend by signups from ads only, so free signups never cheapen an ad", () => {
    expect(report.spend).toBe(90);
    expect(report.cost).toBe(30);
  });

  it("counts today by the Sydney clock", () => {
    expect(report.today).toBe(4);
    expect(report.hourlyToday[12]).toBe(4);
  });

  it("lists organic signups by origin, place and piece", () => {
    expect(report.organicBySource.map((l) => [l.name, l.signups])).toEqual([["email", 1], ["instagram", 1]]);
    expect(report.organicByPlace.find((l) => l.name === "stories")?.signups).toBe(1);
    expect(report.organicByPiece.map((l) => l.name)).toEqual(["email-01-convite", "story-2026-12-24-convite"]);
  });
});

describe("signupKind", () => {
  it("meta is an ad, any other origin is organic, none is none", () => {
    expect(signupKind({ utm_source: "meta" })).toBe("ad");
    expect(signupKind({ utm_source: " Meta " })).toBe("ad");
    expect(signupKind({ utm_source: "instagram" })).toBe("organic");
    expect(signupKind({ utm_source: "" })).toBe("none");
    expect(signupKind({ utm_source: null })).toBe("none");
  });
});
