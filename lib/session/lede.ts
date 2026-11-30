/**
 * The sentence under "Today's session".
 *
 * It is a function rather than a ternary in the component so the claim can be
 * tested against a refused write. `saved` is null until this visit has written
 * anything; a session restored from storage was, by definition, kept.
 */
export function sessionLede(input: {
  finished: boolean;
  hasSession: boolean;
  saved: boolean | null;
}): string {
  if (input.finished) {
    return input.saved === false
      ? "This browser refused to keep the session — storage is full or blocked. It stays on this screen, but a reload will not restore it."
      : "The session is recorded in this browser. Nothing was sent anywhere.";
  }
  if (input.hasSession) {
    return input.saved === false
      ? "This browser refused to keep the session. It continues while this tab stays open, but a reload will not resume it."
      : "Close the tab and come back; it resumes where you left it.";
  }
  return "Retrieval first, then something new, then you say it aloud, then the day's practice. About twelve minutes at the short end.";
}
