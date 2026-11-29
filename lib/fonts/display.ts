import localFont from "next/font/local";

/**
 * The one display face: Instrument Serif regular, latin subset, vendored.
 *
 * 21 KB, self-hosted from app/fonts/ so the build never reaches the network
 * (lib/build/hermetic-fonts.test.ts forbids next/font/google). It is imported
 * only by routes that actually set display type, so its @font-face and file
 * stay off every other route.
 *
 * No CJK webfont is shipped: a Noto Sans SC subset is megabytes and the single
 * largest memory decision on a unit page. Hanzi render in the system CJK face.
 */
export const displaySerif = localFont({
  src: "../../app/fonts/instrument-serif-latin-400.woff2",
  weight: "400",
  style: "normal",
  display: "swap",
  variable: "--font-display-web",
  fallback: ["ui-serif", "Georgia", "serif"],
  preload: false,
});
