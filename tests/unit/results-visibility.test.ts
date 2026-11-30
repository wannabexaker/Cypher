import { ContestStatus, ResultsVisibility } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  canSeeContestResults,
  canSeeRoomStandings,
} from "@/lib/results-visibility";

const now = Date.parse("2026-12-01T20:00:00Z");
const base = {
  contestStatus: ContestStatus.VOTING_OPEN,
  votingClosesAt: null,
  isModerator: false,
  now,
};

describe("canSeeContestResults", () => {
  it("shows LIVE results to everyone", () => {
    expect(canSeeContestResults({ ...base, visibility: ResultsVisibility.LIVE })).toBe(true);
  });

  it("keeps AFTER_CLOSE results hidden while voting is open", () => {
    expect(
      canSeeContestResults({ ...base, visibility: ResultsVisibility.AFTER_CLOSE }),
    ).toBe(false);
    expect(
      canSeeContestResults({
        ...base,
        visibility: ResultsVisibility.AFTER_CLOSE,
        votingClosesAt: new Date(now + 60_000),
      }),
    ).toBe(false);
  });

  it("reveals AFTER_CLOSE results when the timer ran out or the contest is final", () => {
    expect(
      canSeeContestResults({
        ...base,
        visibility: ResultsVisibility.AFTER_CLOSE,
        votingClosesAt: new Date(now - 1),
      }),
    ).toBe(true);
    expect(
      canSeeContestResults({
        ...base,
        visibility: ResultsVisibility.AFTER_CLOSE,
        contestStatus: ContestStatus.COMPLETED,
      }),
    ).toBe(true);
  });

  it("never shows HIDDEN results to the crowd, even when final", () => {
    expect(
      canSeeContestResults({
        ...base,
        visibility: ResultsVisibility.HIDDEN,
        contestStatus: ContestStatus.COMPLETED,
      }),
    ).toBe(false);
  });

  it("always shows results to the people running the room", () => {
    expect(
      canSeeContestResults({
        ...base,
        visibility: ResultsVisibility.HIDDEN,
        isModerator: true,
      }),
    ).toBe(true);
  });
});

describe("canSeeRoomStandings", () => {
  it("hides standings only in HIDDEN rooms, and never from moderators", () => {
    expect(canSeeRoomStandings(ResultsVisibility.AFTER_CLOSE, false)).toBe(true);
    expect(canSeeRoomStandings(ResultsVisibility.HIDDEN, false)).toBe(false);
    expect(canSeeRoomStandings(ResultsVisibility.HIDDEN, true)).toBe(true);
  });
});
