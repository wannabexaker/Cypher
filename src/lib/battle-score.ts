type SideCounts = { winCount: number; lossCount: number };

// Battle votes are picks: a WIN vote on a track is a pick for it. Votes cast
// before picks existed were W/L per track; an L on one side counts as a pick
// for the other, so old and new votes add up the same way.
export function matchupScores(sideA: SideCounts, sideB: SideCounts) {
  return {
    a: sideA.winCount + sideB.lossCount,
    b: sideB.winCount + sideA.lossCount,
  };
}

// Standard single-elimination order of seeds by bracket position, so the top
// two seeds can only meet in the final: 4 -> [1,4,2,3], 8 -> [1,8,4,5,2,7,3,6].
// Adjacent positions play each other in round 1, and winners of adjacent
// matchups meet in the next round.
export function bracketSeedOrder(size: number): number[] {
  if (size < 2 || (size & (size - 1)) !== 0) {
    throw new Error("Bracket size must be a power of two.");
  }
  let order = [1, 2];
  while (order.length < size) {
    const total = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, total - seed]);
  }
  return order;
}
