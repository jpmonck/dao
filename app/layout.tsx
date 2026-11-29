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
    generator: 'v0.app'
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
