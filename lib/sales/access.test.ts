import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { getSalesAccess } from "./access";

function fakeClient(opts: {
  listed?: boolean;
  listError?: boolean;
  rpc?: boolean | null;
  rpcError?: boolean;
}) {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({
      data: opts.listed ? { user_id: "u1" } : null,
      error: opts.listError ? { message: "boom" } : null,
    }),
  };
  return {
    from: () => query,
    rpc: async () => ({
      data: opts.rpc ?? null,
      error: opts.rpcError ? { message: "boom" } : null,
    }),
  } as unknown as SupabaseClient<Database>;
}

describe("getSalesAccess", () => {
  it("is none for someone not on the list", async () => {
    expect(await getSalesAccess(fakeClient({ listed: false }), "w", "u")).toBe("none");
  });

  it("is none when the list cannot be read", async () => {
    expect(
      await getSalesAccess(fakeClient({ listed: true, listError: true, rpc: true }), "w", "u")
    ).toBe("none");
  });

  it("asks for the code when listed but the database says no", async () => {
    expect(await getSalesAccess(fakeClient({ listed: true, rpc: false }), "w", "u")).toBe(
      "needs_code"
    );
  });

  it("is none when the check itself fails", async () => {
    expect(
      await getSalesAccess(fakeClient({ listed: true, rpcError: true }), "w", "u")
    ).toBe("none");
  });

  it("is allowed only when the database says yes", async () => {
    expect(await getSalesAccess(fakeClient({ listed: true, rpc: true }), "w", "u")).toBe(
      "allowed"
    );
  });
});
