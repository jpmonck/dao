import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import "./globals.css";
import { LanguageProvider } from "@/lib/i18n/language-context";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ThemeInitScript } from "@/components/theme/theme-init-script";

export const metadata: Metadata = {
  title: "Dao - Master Beijing Mandarin",
  description:
    "Learn authentic Mandarin Chinese with AI-powered conversations, real-time pronunciation feedback, and adaptive lessons. Master Beijing accent like a native speaker.",
  generator: 'v0.app',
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
