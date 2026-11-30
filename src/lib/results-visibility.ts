import { ContestStatus, ResultsVisibility } from "@prisma/client";

export type ResultsVisibilityInput = {
  // The room's setting is the single source of truth (the host picks it in
  // the room form). Contest rows carry a copy that is never written.
  visibility: ResultsVisibility;
  contestStatus: ContestStatus;
  votingClosesAt: Date | null;
  // Host, platform admin or room moderator: they run the room.
  isModerator: boolean;
  now?: number;
};

// Whether a viewer may see a contest's counts, order, podium and champion.
// LIVE: always. AFTER_CLOSE: once the contest's timer ran out or it was
// finalized. HIDDEN: never for the crowd, only for the people running the room.
export function canSeeContestResults({
  visibility,
  contestStatus,
  votingClosesAt,
  isModerator,
  now = Date.now(),
}: ResultsVisibilityInput): boolean {
  if (isModerator) return true;
  if (visibility === ResultsVisibility.LIVE) return true;
  if (visibility === ResultsVisibility.AFTER_CLOSE) {
    return (
      contestStatus === ContestStatus.COMPLETED ||
      Boolean(votingClosesAt && votingClosesAt.getTime() <= now)
    );
  }
  return false;
}

// Per-mode standings on the room page sum completed contests only, so they
// are closed by definition: shown unless the room keeps results hidden.
export function canSeeRoomStandings(
  visibility: ResultsVisibility,
  isModerator: boolean,
): boolean {
  return isModerator || visibility !== ResultsVisibility.HIDDEN;
}

export function hiddenResultsLabel(visibility: ResultsVisibility): string {
  return visibility === ResultsVisibility.HIDDEN
    ? "Results stay private to the host."
    : "Results reveal when voting closes.";
}
