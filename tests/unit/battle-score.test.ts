import { describe, expect, it } from "vitest";

import { bracketSeedOrder, matchupScores } from "@/lib/battle-score";

describe("matchupScores", () => {
  it("counts picks for each side", () => {
    expect(
      matchupScores({ winCount: 4, lossCount: 0 }, { winCount: 2, lossCount: 0 }),
    ).toEqual({ a: 4, b: 2 });
  });

  it("treats an old L on one side as a pick for the other", () => {
    expect(
      matchupScores({ winCount: 1, lossCount: 3 }, { winCount: 1, lossCount: 0 }),
    ).toEqual({ a: 1, b: 4 });
  });
});

describe("bracketSeedOrder", () => {
  it("keeps the top two seeds apart until the final", () => {
    expect(bracketSeedOrder(2)).toEqual([1, 2]);
    expect(bracketSeedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(bracketSeedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    const sixteen = bracketSeedOrder(16);
    expect(sixteen).toHaveLength(16);
    expect(sixteen.indexOf(1) < 8).toBe(true);
    expect(sixteen.indexOf(2) >= 8).toBe(true);
    expect(new Set(sixteen).size).toBe(16);
  });

  it("pairs seeds that add up to size + 1 in round 1", () => {
    const order = bracketSeedOrder(8);
    for (let i = 0; i < order.length; i += 2) {
      expect(order[i] + order[i + 1]).toBe(9);
    }
  });

  it("rejects sizes that are not a power of two", () => {
    expect(() => bracketSeedOrder(6)).toThrow();
  });
});
