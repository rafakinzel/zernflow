import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Rafa, 07/12/2026: customer and payment data never reaches the Central de
 * Conteúdo, whose page is open to outside guests. The Central talks to us
 * through its own door (app/api/v1/central, lib/central-agent) with the
 * service key, which skips the database's sales lock. So that door must not
 * touch anything of the sales area.
 */
const ROOT = resolve(__dirname, "../..");
const DOORS = ["app/api/v1/central", "lib/central-agent"];
const SALES_MARKERS = [/sales_/, /can_view_sales/, /lib\/sales\//, /stripe/i, /hotmart/i];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}

describe("the Central door", () => {
  it("never touches the sales area", () => {
    const offenders = DOORS.flatMap((d) => files(join(ROOT, d)))
      .filter((f) => /\.tsx?$/.test(f))
      .filter((f) => SALES_MARKERS.some((m) => m.test(readFileSync(f, "utf8"))));
    expect(offenders).toEqual([]);
  });
});
