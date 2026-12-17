import { describe, expect, it } from "vitest";
import { decodeEntities, htmlToText, pickLinks } from "./html";

describe("htmlToText", () => {
  it("drops scripts and styles and keeps readable text", () => {
    const page = htmlToText(
      "<title>T</title><style>p{}</style><p>One&nbsp;two</p><div>三</div><!-- secret -->"
    );
    expect(page.title).toBe("T");
    expect(page.text).toBe("One two\n\n三");
  });

  it("decodes entities", () => {
    expect(decodeEntities("&lt;a&gt; &#39;x&#x27; &amp;")).toBe("<a> 'x' &");
  });
});

describe("pickLinks", () => {
  it("prefers useful same-site pages and skips the rest", () => {
    const base = new URL("https://www.acme.com.hk/");
    const html = `<a href="/blog/1">Blog</a><a href="/about-us">About</a>
      <a href="https://acme.com.hk/服務">服務</a><a href="https://other.com/about">x</a>
      <a href="/cart">Cart</a><a href="#top">Top</a><a href="/about-us#team">Team</a>`;
    const links = pickLinks(html, base).map((u) =>
      decodeURIComponent(u.pathname)
    );
    expect(links).toEqual(["/about-us", "/服務", "/blog/1"]);
  });
});
