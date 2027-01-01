import "./styles.css";
import { fonts } from "@repo/design-system/lib/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { isLocale, loadMessages, locales } from "@repo/internationalization";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { MOTION_INIT_SCRIPT } from "@/lib/house/init-script";

interface RootLayoutProperties {
  readonly children: ReactNode;
  readonly params: Promise<{ locale: string }>;
}

// Not ready for the public yet: keep search engines out (robots.ts too).
export const metadata: Metadata = { robots: { index: false, follow: false } };

export const generateStaticParams = () => locales.map((locale) => ({ locale }));

const RootLayout = async ({ children, params }: RootLayoutProperties) => {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  setRequestLocale(locale);
  // Only what the page's own controls say: the rest stays on the server.
  const { common, web } = await loadMessages(locale);
  const messages = { common, web: { nav: web.nav, signUp: web.signUp } };

  return (
    // The script below changes the class before React starts.
    <html className={cn(fonts, "dark")} lang={locale} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static inline script, so nothing is drawn twice */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_INIT_SCRIPT }} />
      </head>
      <body>
        <NextIntlClientProvider messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
};

export default RootLayout;
