import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import "./globals.css";
import { LanguageProvider } from "@/lib/i18n/language-context";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ThemeInitScript } from "@/components/theme/theme-init-script";
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
  siteUrl,
} from "@/lib/site/meta";

/**
 * Page titles are written bare ("HSK spine", "The four tones") and the template
 * appends the brand. Every page used to carry its own "· Dao", which meant the
 * separator was a thing each author remembered, and half of them used "|"
 * instead.
 */
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: SITE_TITLE,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
  },
  twitter: {
    card: "summary",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  // A search result is a door into a free curriculum, so the whole app is
  // indexable. The three routes that show one person's private state opt out in
  // the pages themselves, and `app/robots.ts` repeats it for crawlers.
  robots: { index: true, follow: true },
  // Without this the browser falls back to /favicon.ico, which does not exist,
  // so every page load logged a 404 and the tab had no mark.
  icons: {
    icon: [
      { url: "/icon-light-32x32.png", media: "(prefers-color-scheme: light)", type: "image/png", sizes: "32x32" },
      { url: "/icon-dark-32x32.png", media: "(prefers-color-scheme: dark)", type: "image/png", sizes: "32x32" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-icon.png",
  },
};

export const viewport: Viewport = {
  // Ink and Paper: jade chrome in both modes; the old blue here was a literal.
  themeColor: "#1D4E43",
  width: "device-width",
  initialScale: 1,
  userScalable: true,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={GeistSans.variable}
      data-mode="light"
      suppressHydrationWarning
    >
      <head>
        {/* Resolves the stored choice / OS preference before first paint. */}
        <ThemeInitScript />
      </head>
      <body className="antialiased">
        <ThemeProvider>
          <LanguageProvider>
            {children}
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
