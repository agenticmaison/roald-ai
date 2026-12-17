import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import zlib from "node:zlib";
import { isPublicAddress, refuseUrl } from "./guard";
import { htmlToText, pickLinks } from "./html";

// Reads a business website server-side: the homepage plus up to five
// same-site pages that look like about, services, products or contact.
// Guarded against SSRF: http(s) only, ports 80/443, and every address a host
// resolves to must be public. The check runs inside the socket's DNS lookup,
// so the address that is checked is the one connected to (no rebinding
// window). Redirects are followed by hand and checked the same way.

export class FetchRefusedError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(`Refused to fetch: ${reason}`);
    this.name = "FetchRefusedError";
    this.reason = reason;
  }
}

export interface FetchOptions {
  /** Hosts allowed to resolve to private addresses. Development only. */
  devAllowHosts?: ReadonlySet<string>;
  /** Maximum decoded bytes per page. */
  maxBytes?: number;
  maxRedirects?: number;
  signal?: AbortSignal;
  /** Per-request timeout. */
  timeoutMs?: number;
}

export interface FetchedPage {
  html: string;
  url: URL;
}

const USER_AGENT =
  "Mozilla/5.0 (compatible; RoaldBot/1.0; reads a business website before an interview)";

/** A DNS lookup that refuses any non-public address. */
export const guardedLookup =
  (devAllowHosts: ReadonlySet<string> = new Set()): LookupFunction =>
  (hostname, options, callback) => {
    const host = hostname.toLowerCase();
    if (devAllowHosts.has(host) && host.endsWith(".localhost")) {
      // *.localhost always means this machine (RFC 6761).
      if (options.all) {
        callback(null, [{ address: "127.0.0.1", family: 4 }]);
      } else {
        callback(null, "127.0.0.1", 4);
      }
      return;
    }
    dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) {
        callback(error, "", 0);
        return;
      }
      const list = addresses as LookupAddress[];
      const refused =
        list.length === 0 ||
        (!devAllowHosts.has(host) &&
          list.some((entry) => !isPublicAddress(entry.address)));
      if (refused) {
        const failure = Object.assign(
          new Error(`Refused address for ${hostname}`),
          { code: "ERR_PRIVATE_ADDRESS" }
        );
        callback(failure, "", 0);
        return;
      }
      if (options.all) {
        callback(null, list);
      } else {
        const first = list[0] as LookupAddress;
        callback(null, first.address, first.family);
      }
    });
  };

interface RawResponse {
  body: Buffer;
  contentType: string;
  location: string | null;
  status: number;
}

/** Decodes the body; `limit` stops a compression bomb (throws RangeError). */
const decompress = (
  body: Buffer,
  encoding: string | undefined,
  limit: number
): Buffer => {
  const options = { maxOutputLength: limit };
  switch ((encoding ?? "").toLowerCase()) {
    case "gzip":
    case "x-gzip":
      return zlib.gunzipSync(body, options);
    case "deflate":
      return zlib.inflateSync(body, options);
    case "br":
      return zlib.brotliDecompressSync(body, options);
    default:
      return body;
  }
};

const requestOnce = (
  url: URL,
  opts: Required<Pick<FetchOptions, "maxBytes" | "timeoutMs">> & FetchOptions
): Promise<RawResponse> =>
  new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.request(
      url,
      {
        method: "GET",
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
          "Accept-Encoding": "gzip, deflate, br",
          "Accept-Language": "en,zh-HK;q=0.8,zh;q=0.7",
        },
        lookup: guardedLookup(opts.devAllowHosts),
        timeout: opts.timeoutMs,
        signal: opts.signal,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          // Compressed bytes are capped too; decoded size is checked below.
          if (size > opts.maxBytes) {
            request.destroy(new FetchRefusedError("too_large"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          try {
            const body = decompress(
              Buffer.concat(chunks),
              response.headers["content-encoding"],
              opts.maxBytes * 4
            ).subarray(0, opts.maxBytes);
            resolve({
              status: response.statusCode ?? 0,
              contentType: String(response.headers["content-type"] ?? ""),
              location: response.headers.location ?? null,
              body,
            });
          } catch (error) {
            reject(error);
          }
        });
        response.on("error", reject);
      }
    );
    request.on("timeout", () => {
      request.destroy(new FetchRefusedError("timeout"));
    });
    request.on("error", reject);
    request.end();
  });

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const HTML_TYPE = /text\/html|application\/xhtml\+xml/i;
const CHARSET = /charset=["']?([\w-]+)/i;

const decodeBody = (body: Buffer, contentType: string): string => {
  const charset = CHARSET.exec(contentType)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
};

/** Fetches one HTML page, following up to `maxRedirects` checked redirects. */
export const fetchPage = async (
  start: URL,
  options: FetchOptions = {}
): Promise<FetchedPage> => {
  const opts = {
    maxBytes: 1_000_000,
    timeoutMs: 10_000,
    maxRedirects: 3,
    ...options,
  };
  let url = start;
  for (let hop = 0; ; hop++) {
    const refused = refuseUrl(url, { devAllowHosts: opts.devAllowHosts });
    if (refused) {
      throw new FetchRefusedError(refused);
    }
    const response = await requestOnce(url, opts);
    if (response.status >= 300 && response.status < 400 && response.location) {
      if (hop >= opts.maxRedirects) {
        throw new FetchRefusedError("too_many_redirects");
      }
      url = new URL(response.location, url);
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw new FetchRefusedError(`http_${response.status}`);
    }
    if (response.contentType && !HTML_TYPE.test(response.contentType)) {
      throw new FetchRefusedError("not_html");
    }
    return { url, html: decodeBody(response.body, response.contentType) };
  }
};

export interface WebsiteText {
  /** Pages read, homepage first. */
  pages: { url: string; title: string | null; text: string }[];
}

/** The website as a URL to start from: the typed address, https by default. */
export const websiteUrl = (website: string): URL => {
  const trimmed = website.trim();
  return new URL(HAS_SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`);
};

/**
 * Reads the homepage and up to `maxPages - 1` linked pages. Throws if the
 * homepage can't be read; a linked page that fails is skipped.
 */
export const readWebsite = async (
  website: string,
  options: FetchOptions & { maxPages?: number; maxTotalChars?: number } = {}
): Promise<WebsiteText> => {
  const maxPages = options.maxPages ?? 6;
  const maxTotal = options.maxTotalChars ?? 24_000;
  const home = await fetchPage(websiteUrl(website), options);
  const homeText = htmlToText(home.html);
  const pages: WebsiteText["pages"] = [
    {
      url: home.url.toString(),
      title: homeText.title,
      text: [homeText.description, homeText.text].filter(Boolean).join("\n\n"),
    },
  ];
  let total = pages[0]?.text.length ?? 0;
  for (const link of pickLinks(home.html, home.url, maxPages - 1)) {
    if (total >= maxTotal || options.signal?.aborted) {
      break;
    }
    try {
      const page = await fetchPage(link, { ...options, maxRedirects: 1 });
      const text = htmlToText(page.html, 6000);
      const slice = text.text.slice(0, maxTotal - total);
      pages.push({ url: page.url.toString(), title: text.title, text: slice });
      total += slice.length;
    } catch {
      // A linked page that can't be read is skipped.
    }
  }
  return { pages };
};
