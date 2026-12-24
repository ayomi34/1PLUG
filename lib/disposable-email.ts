// Disposable / temporary email detection for signup.
// Client-side check in AuthForm for instant feedback; the same domains and
// patterns are enforced server-side by the Postgres before-user-created
// hook (public.before_user_created_hook), so direct API signups with temp
// emails are rejected too.

export const DISPOSABLE_DOMAINS: string[] = [
  "mailinator.com",
  "mailinator.net",
  "mailinator.org",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamail.org",
  "guerrillamail.biz",
  "guerrillamail.de",
  "guerrillamail.info",
  "guerrillamail.top",
  "sharklasers.com",
  "grr.la",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
  "temp-mail.org",
  "temp-mail.io",
  "temp-mail.net",
  "temp-mail.com",
  "10minutemail.com",
  "10minutemail.net",
  "10minuteemail.com",
  "minuteinbox.com",
  "throwaway.email",
  "trashmail.com",
  "trashmail.net",
  "trashmail.de",
  "trash-mail.com",
  "trash-mail.net",
  "dispostable.com",
  "maildrop.cc",
  "spam4.me",
  "getnada.com",
  "mintemail.com",
  "mohmal.com",
  "burnermail.io",
  "pokemail.net",
  "mailnesia.com",
  "tempemail.net",
  "tempemail.com",
  "tempinbox.com",
  "emailondeck.com",
  "mailsac.com",
  "anonbox.net",
  "deadaddress.com",
  "fakemail.net",
  "fakemailgenerator.com",
  "guerrillamailblock.com",
  "getairmail.com",
  "mailcatch.com",
  "mailforspam.com",
  "discard.email",
  "discardmail.com",
  "spamify.com",
  "mailtemp.net",
  "temporaryemail.com",
  "disposablemail.com",
];

const BLOCKED_TOKENS = [
  "temp",
  "temporary",
  "disposable",
  "throwaway",
  "mailinator",
  "guerrilla",
  "trashmail",
  "burnermail",
  "fakemail",
  "fakeinbox",
  "deadaddress",
  "mintemail",
  "mohmal",
  "yopmail",
  "sharklasers",
];

const BLOCKED_SUBSTRINGS = /(10minute|mailinator|tempmail|temp-mail|tempemail|trashmail|throwaway|burnermail|fakemail|guerrillamail|maildrop|dispostable)/;

export function isDisposableEmail(raw: string): boolean {
  const email = (raw || "").trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 0) return false;
  const domain = email.slice(at + 1).replace(/\.$/, "");
  if (!domain) return false;
  if (DISPOSABLE_DOMAINS.includes(domain)) return true;
  if (DISPOSABLE_DOMAINS.some((d) => domain.endsWith("." + d))) return true;
  if (BLOCKED_SUBSTRINGS.test(domain)) return true;
  const tokens = domain.split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.some((t) => BLOCKED_TOKENS.includes(t))) return true;
  return false;
}
