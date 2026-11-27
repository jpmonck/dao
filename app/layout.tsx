import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from 'next/font/google';
import "./globals.css";
import { LanguageProvider } from "@/lib/i18n/language-context";

const geistSans = Geist({ subsets: ["latin"] });
const geistMono = Geist_Mono({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Dao - Master Beijing Mandarin",
  description:
    "Learn authentic Mandarin Chinese with AI-powered conversations, real-time pronunciation feedback, and adaptive lessons. Master Beijing accent like a native speaker.",
    generator: 'v0.app'
};

export const viewport: Viewport = {
  themeColor: "#2563eb",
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
    <html lang="en">
      <body className={`${geistSans.className} antialiased`}>
        <LanguageProvider>
          {children}
        </LanguageProvider>
      </body>
    </html>
  );
}
