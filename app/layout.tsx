import type { Metadata, Viewport } from "next";
import { Pixelify_Sans, Press_Start_2P, Silkscreen, VT323 } from "next/font/google";
import { WeatherProvider } from "@/components/weather-provider";
import { SmoothScroll } from "@/components/smooth-scroll";
import { PixelIntro } from "@/components/pixel-intro";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

// Served from this site, so the page never waits for Google Fonts.
const pressStart = Press_Start_2P({ weight: "400", subsets: ["latin"], variable: "--font-press-start" });
const silkscreen = Silkscreen({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-silkscreen" });
const pixelify = Pixelify_Sans({ subsets: ["latin"], variable: "--font-pixelify" });
const vt323 = VT323({ weight: "400", subsets: ["latin"], variable: "--font-vt323" });
const fonts = [pressStart, silkscreen, pixelify, vt323].map((font) => font.variable).join(" ");

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: "ME",
  description: "Systems-focused engineer building precise software and playful worlds.",
  openGraph: {
    type: "website",
    siteName: "ME",
    title: "ME",
    description: "Systems-focused engineer building precise software and playful worlds.",
  },
  twitter: { card: "summary" },
};

export const viewport: Viewport = {
  themeColor: "#090c10",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={fonts}>
      <body>
        <WeatherProvider>
          <PixelIntro />
          <SmoothScroll>{children}</SmoothScroll>
        </WeatherProvider>
      </body>
    </html>
  );
}
