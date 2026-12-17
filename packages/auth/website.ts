// Pure helpers for the business website. No I/O, so they are unit-tested.

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const TOP_LEVEL = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const WHITESPACE = /\s/;
const TRAILING_DOT = /\.$/;

/**
 * Returns the normalised host of a website as a person types it: lower case,
 * no scheme, no "www.", no port, path or query. Returns null unless the input
 * is an http(s) address on a public-looking domain name (at least two labels
 * and an alphabetic top-level domain; no IP addresses, no user info).
 *
 * "HTTPS://WWW.Example.com.hk/about" -> "example.com.hk"
 */
export const normaliseWebsite = (input: string): string | null => {
  const trimmed = input.trim();
  if (!trimmed || WHITESPACE.test(trimmed) || trimmed.length > 2048) {
    return null;
  }
  const withScheme = SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }
  if (url.username || url.password) {
    return null;
  }

  // URL already lower-cases the host and turns non-ASCII names into punycode.
  let host = url.hostname.replace(TRAILING_DOT, "");
  if (host.startsWith("[") || IPV4.test(host)) {
    return null;
  }
  const labels = host.split(".");
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) {
    return null;
  }
  if (!TOP_LEVEL.test(labels.at(-1) ?? "")) {
    return null;
  }
  if (labels[0] === "www" && labels.length > 2) {
    host = labels.slice(1).join(".");
  }
  return host;
};
