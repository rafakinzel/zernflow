import { describe, expect, it } from "vitest";
import { SALES_TABS, findSalesTab, salesTabHref } from "./tabs";

describe("sales tabs", () => {
  it("keeps the tabs in the approved order", () => {
    expect(SALES_TABS.map((t) => t.name)).toEqual([
      "Resumo",
      "Captação L24",
      "Links com etiquetas",
      "Vendas",
      "Clientes",
      "Anúncios",
      "Site",
      "E-mail",
      "WhatsApp",
    ]);
  });

  it("puts the first tab at the area's own address", () => {
    expect(salesTabHref(SALES_TABS[0])).toBe("/dashboard/vendas");
    expect(salesTabHref(SALES_TABS[1])).toBe("/dashboard/vendas/captacao");
  });

  it("finds only listed tabs", () => {
    expect(findSalesTab(undefined)?.name).toBe("Resumo");
    expect(findSalesTab("site")?.name).toBe("Site");
    expect(findSalesTab("admin")).toBeNull();
    expect(findSalesTab("../settings")).toBeNull();
  });

  it("gives every tab a distinct address", () => {
    const hrefs = SALES_TABS.map(salesTabHref);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});
