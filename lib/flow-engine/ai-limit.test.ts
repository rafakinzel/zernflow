import { describe, it, expect } from "vitest";
import { aiReplyLimitReached, AI_REPLIES_PER_DAY, AI_REPLY_MARKER } from "./ai-limit";

// Minimal stand-in for the Supabase query chain; records the filters it was given.
function fakeSupabase(result: { count: number | null; error: unknown }) {
  const filters: Array<[string, string, unknown]> = [];
  const chain = {
    select: () => chain,
    eq: (col: string, val: unknown) => (filters.push(["eq", col, val]), chain),
    gte: (col: string, val: unknown) => (filters.push(["gte", col, val]), Promise.resolve(result)),
  };
  return { client: { from: () => chain } as never, filters };
}

describe("aiReplyLimitReached", () => {
  const now = new Date("2026-12-04T12:00:00Z");

  it("allows replies under the limit", async () => {
    const { client } = fakeSupabase({ count: AI_REPLIES_PER_DAY - 1, error: null });
    expect(await aiReplyLimitReached(client, "c1", now)).toBe(false);
  });

  it("stops at the limit", async () => {
    const { client } = fakeSupabase({ count: AI_REPLIES_PER_DAY, error: null });
    expect(await aiReplyLimitReached(client, "c1", now)).toBe(true);
  });

  it("stops when the count cannot be read", async () => {
    const { client } = fakeSupabase({ count: null, error: { message: "down" } });
    expect(await aiReplyLimitReached(client, "c1", now)).toBe(true);
  });

  it("counts only this conversation's AI replies of the last 24 h", async () => {
    const { client, filters } = fakeSupabase({ count: 0, error: null });
    await aiReplyLimitReached(client, "c1", now);
    expect(filters).toEqual([
      ["eq", "conversation_id", "c1"],
      ["eq", "sent_by_node_id", AI_REPLY_MARKER],
      ["gte", "created_at", "2026-12-03T12:00:00.000Z"],
    ]);
  });
});
