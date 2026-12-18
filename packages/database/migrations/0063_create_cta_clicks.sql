-- Clicks on the public site's "Sign up / Log in" button: one counter per
-- Hong Kong day, button and language. Counts only, nothing about the visitor.
CREATE TABLE cta_clicks (
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Hong_Kong')::date,
  cta text NOT NULL CHECK (cta IN ('navbar_sign_up')),
  locale text NOT NULL CHECK (locale IN ('en', 'zh-Hant')),
  -- Every click.
  clicks integer NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  -- Clicks that were the first from their browser: roughly, people.
  first_clicks integer NOT NULL DEFAULT 0
    CHECK (first_clicks BETWEEN 0 AND clicks),
  PRIMARY KEY (day, cta, locale)
);
