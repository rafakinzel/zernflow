import { describe, expect, it } from "vitest";
import { summarizeClarity } from "./clarity";

describe("summarizeClarity", () => {
  it("reads the numbers it knows and leaves the rest empty", () => {
    expect(
      summarizeClarity([
        { metricName: "Traffic", information: [{ totalSessionCount: "120" }] },
        { metricName: "ScrollDepth", information: [{ averageScrollDepth: 54.2 }] },
      ])
    ).toEqual({ sessions: 120, scrollDepth: 54.2, rageClicks: null, deadClicks: null, quickBacks: null });
    expect(summarizeClarity({ error: "x" }).sessions).toBeNull();
  });
});
