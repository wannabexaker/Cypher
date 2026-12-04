/**
 * Who may act in a room without an account. One place for the rule so the
 * join, vote and submission routes and the pages agree.
 *
 * `requireSignIn` is the host's "Only signed-in users" switch: it overrides
 * every guest flag. Guests who joined before it was turned on keep their
 * membership and their earlier votes, but cannot join, vote or submit again.
 */
export type GuestAccessFlags = {
  requireSignIn: boolean;
  allowGuestVotes: boolean;
  allowGuestUploads: boolean;
  requireLoginToVote?: boolean;
};

export function guestCanVote(channel: GuestAccessFlags) {
  return (
    !channel.requireSignIn &&
    channel.allowGuestVotes &&
    channel.requireLoginToVote !== true
  );
}

export function guestCanSubmit(channel: GuestAccessFlags) {
  return !channel.requireSignIn && channel.allowGuestUploads;
}

export function guestCanJoin(channel: GuestAccessFlags) {
  return (
    !channel.requireSignIn &&
    (channel.allowGuestVotes || channel.allowGuestUploads)
  );
}

export function signInUrlFor(code: string) {
  return `/login?next=${encodeURIComponent(`/c/${code}`)}`;
}
