// A small business website for the end-to-end test, served on this machine
// as http://acme-trading.localhost:<port>. The website reader's SSRF guard
// refuses loopback, so the test run allowlists this host with
// WEBSITE_FETCH_DEV_ALLOW_HOSTS (development only; refused in production).

import { createServer } from "node:http";

const PORT = Number(process.env.E2E_SITE_PORT ?? 4020);

const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><title>${title}</title>
<meta name="description" content="Acme Trading supplies commercial kitchen equipment to restaurants in Hong Kong.">
</head><body><nav><a href="/">Home</a> <a href="/about">About us</a> <a href="/products">Products</a> <a href="/contact">Contact</a></nav>
${body}</body></html>`;

const PAGES: Record<string, string> = {
  "/": page(
    "Acme Trading",
    "<h1>Acme Trading</h1><p>Acme Trading supplies commercial kitchen equipment to restaurants in Hong Kong. Order by WhatsApp and we deliver within two days.</p>"
  ),
  "/about": page(
    "About Acme Trading",
    "<p>Founded in 2004 in Kwun Tong. A family business serving cha chaan tengs and hotel kitchens.</p>"
  ),
  "/products": page(
    "Products",
    "<ul><li>Woks and burners</li><li>Steamers</li><li>Stainless steel benches</li></ul>"
  ),
  "/contact": page(
    "Contact",
    "<p>WhatsApp 5555 0000. Showroom open Monday to Saturday.</p>"
  ),
};

createServer((request, response) => {
  const html = PAGES[request.url ?? "/"];
  response.writeHead(html ? 200 : 404, {
    "content-type": "text/html; charset=utf-8",
  });
  response.end(html ?? "Not found");
}).listen(PORT, "127.0.0.1", () => {
  process.stdout.write(`site listening on ${PORT}\n`);
});
