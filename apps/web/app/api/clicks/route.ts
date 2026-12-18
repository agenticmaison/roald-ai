import { query } from "@repo/database";
import { parseSignUpClick } from "@/lib/click";

// Counts a click on "Sign up / Log in" (a beacon from sign-up-button.tsx).
// Public, so it only ever adds to a daily counter: no cookie, no address,
// nothing about the visitor, and no rows to flood.
export const dynamic = "force-dynamic";

const MAX_BODY = 200;

const done = (status: number) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export const POST = async (request: Request): Promise<Response> => {
  // Keeps other sites' pages out. A hand-made request can still fake it, so
  // read the counts as estimates.
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return done(403);
  }
  // Beacons always state their length; no length (a streamed body) is refused.
  const length = Number(request.headers.get("content-length") ?? Number.NaN);
  if (!(length <= MAX_BODY)) {
    return done(413);
  }
  const click = parseSignUpClick(await request.text());
  if (!click) {
    return done(400);
  }
  try {
    await query(
      `INSERT INTO cta_clicks AS c (cta, locale, clicks, first_clicks)
       VALUES ('navbar_sign_up', $1, 1, $2)
       ON CONFLICT (day, cta, locale) DO UPDATE
         SET clicks = c.clicks + 1,
             first_clicks = c.first_clicks + excluded.first_clicks`,
      [click.locale, click.first ? 1 : 0]
    );
    return done(204);
  } catch (error) {
    // One JSON line (engineering conventions).
    console.error(
      JSON.stringify({
        event: "sign_up_click_failed",
        error: error instanceof Error ? error.name : "unknown",
        code: (error as { code?: string } | null)?.code,
      })
    );
    return done(500);
  }
};
