// Turns a fetched HTML page into plain text and finds same-site links worth
// reading (about, services, products, contact). No parser dependency: the
// text only feeds a summary, so a rough strip is enough.

const DROP_BLOCKS =
  /<(script|style|noscript|svg|template|iframe|head|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const COMMENTS = /<!--[\s\S]*?-->/g;
const BLOCK_TAGS =
  /<\/?(p|div|section|article|header|footer|nav|li|ul|ol|h[1-6]|br|tr|td|th|table|main|aside|form|label|option|dd|dt|blockquote)\b[^>]*>/gi;
const TAGS = /<[^>]+>/g;
const TITLE = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i;
const META_DESCRIPTION =
  /<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i;
const HREF =
  /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi;
const SPACES = /[ \t\f\v ]+/g;
const BLANK_LINES = /\n\s*\n+/g;

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  copy: "©",
  reg: "®",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

export const decodeEntities = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const value = Number.parseInt(code.slice(2), 16);
      return Number.isFinite(value) && value <= 0x10_ff_ff
        ? String.fromCodePoint(value)
        : whole;
    }
    if (code.startsWith("#")) {
      const value = Number.parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value <= 0x10_ff_ff
        ? String.fromCodePoint(value)
        : whole;
    }
    return NAMED[code.toLowerCase()] ?? whole;
  });

const clean = (text: string): string =>
  decodeEntities(text)
    .replace(SPACES, " ")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(BLANK_LINES, "\n\n")
    .trim();

export interface PageText {
  description: string | null;
  text: string;
  title: string | null;
}

/** The readable text of a page, with its title and meta description. */
export const htmlToText = (html: string, maxChars = 8000): PageText => {
  const title = TITLE.exec(html)?.[1];
  const description = META_DESCRIPTION.exec(html)?.[1];
  const body = html
    .replace(COMMENTS, " ")
    .replace(DROP_BLOCKS, " ")
    .replace(BLOCK_TAGS, "\n")
    .replace(TAGS, " ");
  return {
    title: title ? clean(title) || null : null,
    description: description ? clean(description) || null : null,
    text: clean(body).slice(0, maxChars),
  };
};

// Pages that usually say what a business does, in English and Chinese.
const USEFUL =
  /about|company|who-we-are|service|product|solution|what-we-do|business|contact|team|story|關於|公司|服務|產品|業務|聯絡|聯繫|简介|關于/i;
const SKIP =
  /\.(?:pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|pptx?|mp4|mp3)$|login|signin|sign-in|cart|checkout|privacy|terms|cookie|account|wp-admin|feed/i;

const safeDecode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

const WWW = /^www\./;

const sameSite = (a: string, b: string): boolean =>
  a.replace(WWW, "") === b.replace(WWW, "");

/**
 * Up to `limit` same-site page links from a page, the useful-looking ones
 * first, in page order. Fragments and query strings are dropped.
 */
export const pickLinks = (html: string, base: URL, limit = 5): URL[] => {
  const useful: URL[] = [];
  const other: URL[] = [];
  const seen = new Set<string>([base.origin + base.pathname]);
  for (const match of html.matchAll(HREF)) {
    const href = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:")) {
      continue;
    }
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      !sameSite(url.hostname, base.hostname) ||
      SKIP.test(url.pathname)
    ) {
      continue;
    }
    url.hash = "";
    url.search = "";
    const key = url.origin + url.pathname;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const label = match[4] ?? "";
    (USEFUL.test(safeDecode(url.pathname)) || USEFUL.test(label)
      ? useful
      : other
    ).push(url);
  }
  return [...useful, ...other].slice(0, limit);
};
