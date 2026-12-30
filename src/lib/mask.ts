/** Hides most of an email: "karen@example.com" becomes "k***@example.com". */
export function maskEmail(email: string): string {
  // The last @, because the part before it may itself contain an @.
  const at = email.lastIndexOf("@");
  const domain = email.slice(at + 1);

  // The parts we show may hold only normal characters. Anything else could be private
  // text, or a line break that fakes a log line.
  const isUsable =
    at > 0 && /^[\w+-]/.test(email) && /^[\p{L}\p{N}.-]+$/u.test(domain);
  return isUsable ? `${email[0]}***@${domain}` : "***";
}
