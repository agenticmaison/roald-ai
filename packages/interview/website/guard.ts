import { BlockList, isIP } from "node:net";

// The SSRF guard for reading a business website. The server fetches a URL a
// user typed, so it must never reach this machine, the private network or
// cloud metadata. Every address a host resolves to is checked when the
// connection is made (see fetch.ts), redirects included.

const blocked = new BlockList();

// IPv4: "this network", private, carrier-grade NAT, loopback, link-local
// (cloud metadata lives at 169.254.169.254), IETF protocol assignments,
// documentation, benchmarking, multicast and reserved.
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(network, prefix, "ipv4");
}

// IPv6: unspecified, loopback, discard, unique local, link-local, site-local,
// multicast, documentation, ORCHID, and 6to4/Teredo (they tunnel to IPv4).
blocked.addAddress("::", "ipv6");
blocked.addAddress("::1", "ipv6");
for (const [network, prefix] of [
  ["100::", 64],
  ["2001::", 32],
  ["2001:10::", 28],
  ["2001:20::", 28],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(network, prefix, "ipv6");
}

const MAPPED_V4 =
  /^(?:0{0,4}:){0,5}(?:ffff:)?(?:0{1,4}:)?(\d{1,3}(?:\.\d{1,3}){3})$/i;
const NAT64 = /^64:ff9b::(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i;

const MAPPED_V4_HEX = /^(?:0{0,4}:){0,5}ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i;

/** The IPv4 address inside an IPv4-mapped, -compatible or NAT64 IPv6 one. */
const embeddedV4 = (address: string): string | null => {
  const lower = address.toLowerCase();
  const match = MAPPED_V4.exec(lower) ?? NAT64.exec(lower);
  if (match?.[1] && isIP(match[1]) === 4) {
    return match[1];
  }
  // Hex forms such as ::ffff:7f00:1 (= 127.0.0.1).
  const hex = MAPPED_V4_HEX.exec(lower);
  if (hex?.[1] && hex[2]) {
    const high = Number.parseInt(hex[1], 16);
    const low = Number.parseInt(hex[2], 16);
    return [
      Math.floor(high / 256),
      high % 256,
      Math.floor(low / 256),
      low % 256,
    ].join(".");
  }
  return null;
};

/** True when an IP address may be fetched: public unicast only. */
export const isPublicAddress = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) {
    return !blocked.check(address, "ipv4");
  }
  if (family === 6) {
    const v4 = embeddedV4(address);
    if (v4) {
      return !blocked.check(v4, "ipv4");
    }
    if (address.toLowerCase().startsWith("64:ff9b:")) {
      return false;
    }
    return !blocked.check(address, "ipv6");
  }
  return false;
};

export const ALLOWED_PORTS = new Set(["", "80", "443"]);

export interface UrlCheck {
  /** Hosts that may resolve to a private address (development only). */
  devAllowHosts?: ReadonlySet<string>;
}

/**
 * Checks a URL before any connection: http(s) only, no user info, standard
 * ports, and no IP literal that is not public. Returns the reason it is
 * refused, or null. The resolved addresses are checked again at connect.
 */
export const refuseUrl = (url: URL, opts: UrlCheck = {}): string | null => {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "scheme";
  }
  if (url.username || url.password) {
    return "userinfo";
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const devAllowed = opts.devAllowHosts?.has(host) ?? false;
  if (!(devAllowed || ALLOWED_PORTS.has(url.port))) {
    return "port";
  }
  if (isIP(host) !== 0 && !devAllowed && !isPublicAddress(host)) {
    return "private_address";
  }
  if (!devAllowed && (host === "localhost" || host.endsWith(".localhost"))) {
    return "private_address";
  }
  return null;
};

/** Parses WEBSITE_FETCH_DEV_ALLOW_HOSTS ("a.localhost, b.localhost"). */
export const parseDevAllowHosts = (
  value: string | undefined
): ReadonlySet<string> =>
  new Set(
    (value ?? "")
      .split(",")
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean)
  );
