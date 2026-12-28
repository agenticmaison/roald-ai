import "./styles.css";
import { DesignSystemProvider } from "@repo/design-system";
import { fonts } from "@repo/design-system/lib/fonts";
import { THEME_INIT_SCRIPT } from "@repo/design-system/lib/theme";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import { Navbar } from "@/components/navbar";
import { env } from "@/env";

interface RootLayoutProperties {
  readonly children: ReactNode;
}

// Not ready for the public yet: keep search engines out (robots.ts too).
export const metadata: Metadata = { robots: { index: false, follow: false } };

const RootLayout = async ({ children }: RootLayoutProperties) => {
  const locale = await getLocale();
  // The public site's copy (`web`) stays out of the app's client bundle.
  const { web: _web, ...messages } = await getMessages();

  return (
    <html className={fonts} lang={locale} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static inline script prevents dark-mode flash */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider messages={messages}>
          <DesignSystemProvider>
            <Navbar siteUrl={env.NEXT_PUBLIC_WEB_URL} />
            {children}
          </DesignSystemProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
};

export default RootLayout;
